const searchCache = new Map();
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;

function extractFileInfo(messages) {
    const files = [];
    for (const message of messages) {
        if (message?.role === "user") {
            if (Array.isArray(message.files)) {
                message.files.forEach(file => {
                    files.push({
                        name: file.name || "unknown",
                        type: file.type || "unknown",
                        size: file.size || 0,
                        content: file.content || "",
                        isImage: file.isImage || false
                    });
                });
            } else if (message.fileName) {
                files.push({
                    name: message.fileName,
                    type: message.fileType || "unknown",
                    size: message.fileSize || 0,
                    content: message.content || "",
                    isImage: message.fileType?.startsWith('image/') || false
                });
            }
        }
    }
    return files;
}

function buildMessageContentWithImages(originalContent, files) {
    if (!files || files.length === 0) {
        return originalContent;
    }

    const imageFiles = files.filter(file => file.isImage && file.content);

    if (imageFiles.length === 0) {
        return originalContent;
    }

    const contentArray = [];

    if (originalContent && originalContent.trim()) {
        contentArray.push({ type: "text", text: originalContent });
    } else {
        contentArray.push({ type: "text", text: "请分析这张图片。" });
    }

    imageFiles.forEach(file => {
        contentArray.push({
            type: "image_url",
            image_url: { url: file.content }
        });
    });

    return contentArray;
}

function isFileRelatedQuery(query) {
    const filePatterns = [
        /文件/, /图片/, /照片/, /文档/, /PDF/, /Excel/, /表格/, /图片识别/, /文字识别/, /提取文字/, /分析图片/
    ];
    return filePatterns.some(pattern => pattern.test(query));
}

function getFileTypeDescription(fileType, lang = 'zh') {
    const descriptions = {
        image: {
            zh: '图片',
            en: 'Image'
        },
        pdf: {
            zh: 'PDF文档',
            en: 'PDF Document'
        },
        text: {
            zh: '文本文件',
            en: 'Text File'
        },
        document: {
            zh: '文档',
            en: 'Document'
        },
        spreadsheet: {
            zh: '表格文件',
            en: 'Spreadsheet'
        }
    };

    for (const [type, desc] of Object.entries(descriptions)) {
        if (fileType.includes(type)) {
            return desc[lang] || desc.zh;
        }
    }

    return lang === 'zh' ? '文件' : 'File';
}

function buildFileInfoPrompt(files, lang = 'zh') {
    if (!files || files.length === 0) return '';

    const imageFiles = files.filter(f => f.isImage && f.content);
    const nonImageFiles = files.filter(f => !f.isImage || !f.content);

    let prompt = '';

    if (imageFiles.length > 0) {
        prompt += lang === 'zh'
            ? `\n\n📸 用户上传了 ${imageFiles.length} 张图片，你可以看到图片内容并进行分析。`
            : `\n\n📸 User uploaded ${imageFiles.length} image(s), you can see and analyze the image content.`;
    }

    if (nonImageFiles.length > 0) {
        prompt += lang === 'zh' ? '\n\n其他文件：\n' : '\n\nOther files:\n';
        nonImageFiles.forEach((file, index) => {
            const fileType = getFileTypeDescription(file.type || 'unknown', lang);
            const fileSize = (file.size / 1024).toFixed(2);
            prompt += lang === 'zh'
                ? `- ${index + 1}. ${file.name} (${fileType}, ${fileSize}KB)\n`
                : `- ${index + 1}. ${file.name} (${fileType}, ${fileSize}KB)\n`;
        });
    }

    return prompt;
}

function mergeSearchResults(results1, results2) {
    if (!Array.isArray(results1)) return results2 || [];
    if (!Array.isArray(results2)) return results1;

    const seen = new Set();
    const merged = [];

    [...results1, ...results2].forEach(result => {
        const url = result?.url;
        if (url && !seen.has(url)) {
            seen.add(url);
            merged.push(result);
        }
    });

    return merged.sort((a, b) => (b.qualityScore || 0) - (a.qualityScore || 0));
}

async function enhancedSearch(query, options = {}) {
    const { enableCache = true, maxResults = 10 } = options;
    const cacheKey = query.toLowerCase().trim();

    if (enableCache) {
        const cached = searchCache.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < SEARCH_CACHE_TTL_MS) {
            return cached.results;
        }
    }

    try {
        const { performWebSearch, enrichSearchResults, dedupeResults } = require('../tools/search-tools');
        
        let results = await performWebSearch(query);
        results = dedupeResults(results);
        results = await enrichSearchResults(results);

        if (enableCache) {
            searchCache.set(cacheKey, { timestamp: Date.now(), results });
        }

        return results.slice(0, maxResults);
    } catch (error) {
        console.error('Enhanced search failed:', error);
        return [];
    }
}

function createRAGContext(query, results, files = [], lang = 'zh') {
    let context = '';

    if (files.length > 0) {
        const fileInfoPrompt = buildFileInfoPrompt(files, lang);
        context += fileInfoPrompt;
    }

    if (results && results.length > 0) {
        context += lang === 'zh'
            ? '\n\n以下是搜索结果：\n'
            : '\n\nHere are the search results:\n';

        results.forEach((result, index) => {
            context += `[${index + 1}] ${result.title}\n`;
            context += `URL: ${result.url}\n`;
            context += `内容: ${result.content?.slice(0, 300) || ''}\n\n`;
        });
    }

    return context;
}

class RAGPipeline {
    constructor(options = {}) {
        this.retrievalTopK = options.retrievalTopK || 5;
        this.rerankEnabled = options.rerankEnabled || false;
        this.hybridSearch = options.hybridSearch || false;
    }

    async retrieve(query, knowledgeBase = null) {
        if (!knowledgeBase) {
            return { documents: [], scores: [] };
        }

        return {
            documents: knowledgeBase.slice(0, this.retrievalTopK),
            scores: knowledgeBase.slice(0, this.retrievalTopK).map(() => 1.0)
        };
    }

    async generate(query, retrievedDocs, context = '') {
        return {
            query,
            retrievedDocs,
            context,
            ready: true
        };
    }

    async process(messages, searchResults, query) {
        const files = extractFileInfo(messages);
        const context = createRAGContext(query, searchResults, files);

        return {
            files,
            context,
            hasImages: files.some(f => f.isImage),
            hasDocuments: files.some(f => !f.isImage)
        };
    }
}

module.exports = {
    extractFileInfo,
    buildMessageContentWithImages,
    isFileRelatedQuery,
    getFileTypeDescription,
    buildFileInfoPrompt,
    mergeSearchResults,
    enhancedSearch,
    createRAGContext,
    RAGPipeline
};