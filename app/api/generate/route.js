import OpenAI from "openai";
import { detectImage } from "../../../lib/aliyun-vision";
import { validateQueryRequest, getModelConfig, getSearchConfig } from "../../../lib/schemas";
import { MemoryManager, TokenCounter } from "../../../lib/memory/manager";

const SEARCH_TIMEOUT_MS = 8000;
const PAGE_FETCH_TIMEOUT_MS = 12000;
const MAX_HISTORY_MESSAGES = 12;
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
const searchCache = new Map();

function detectTaskMode(query) {
    if (isCodeHeavyQuery(query)) return "code";
    if (isWritingTask(query)) return "writing";
    return "chat";
}

function getTodayString() {
    return new Date().toISOString().slice(0, 10);
}

function getLastUserMessage(messages) {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
        if (messages[i]?.role === "user" && typeof messages[i]?.content === "string") {
            return messages[i].content.trim();
        }
    }
    return "";
}

function extractFileInfo(messages) {
    const files = [];
    for (const message of messages) {
        if (message?.role === "user") {
            // 新格式：message.files 数组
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
            }
            // 旧格式：单独的 fileName 属性
            else if (message.fileName) {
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

// 构建包含图片的消息内容
function buildMessageContentWithImages(originalContent, files) {
    if (!files || files.length === 0) {
        return originalContent;
    }

    const imageFiles = files.filter(file => file.isImage && file.content);
    
    if (imageFiles.length === 0) {
        return originalContent;
    }

    // 构建多模态消息内容
    const contentArray = [];
    
    // 添加文本内容
    if (originalContent && originalContent.trim()) {
        contentArray.push({
            type: "text",
            text: originalContent
        });
    } else {
        contentArray.push({
            type: "text",
            text: "请分析这张图片。"
        });
    }
    
    // 添加图片
    imageFiles.forEach(file => {
        contentArray.push({
            type: "image_url",
            image_url: {
                url: file.content // 这里已经是 base64 格式的 data URL
            }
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

function trimMessages(messages, maxCount = MAX_HISTORY_MESSAGES) {
    if (!Array.isArray(messages)) return [];
    return messages.slice(-maxCount);
}

function normalizeQuery(query) {
    return String(query || "").trim().toLowerCase();
}

function isCodeHeavyQuery(query) {
    const patterns = [
        /```/,
        /\bjavascript\b/i,
        /\btypescript\b/i,
        /\bpython\b/i,
        /\bjava\b/i,
        /\bc\+\+\b/i,
        /\breact\b/i,
        /\bnext\.js\b/i,
        /\bsql\b/i,
        /\bcode\b/i,
        /报错/,
        /错误/,
        /debug/i,
        /bug/i,
        /fix/i,
        /函数/,
        /组件/,
        /接口/,
    ];

    return patterns.some((pattern) => pattern.test(query));
}

function isWritingTask(query) {
    const patterns = [
        /写一篇/,
        /写一个/,
        /写一段/,
        /润色/,
        /翻译/,
        /总结/,
        /改写/,
        /自我介绍/,
        /作文/,
        /邮件/,
        /\bwrite\b/i,
        /\brewrite\b/i,
        /\btranslate\b/i,
        /\bsummarize\b/i,
        /\bemail\b/i,
        /\bessay\b/i,
    ];

    return patterns.some((pattern) => pattern.test(query));
}

function isTimeSensitiveQuery(query) {
    const patterns = [
        /最新/,
        /今天/,
        /今日/,
        /昨天/,
        /最近/,
        /目前/,
        /现在/,
        /刚刚/,
        /新闻/,
        /价格/,
        /汇率/,
        /股价/,
        /政策/,
        /版本/,
        /发布日期/,
        /上线/,
        /比赛/,
        /天气/,
        /票房/,
        /市值/,
        /利率/,
        /财报/,
        /票价/,
        /开票/,
        /门票/,
        /赛程/,
        /2025/,
        /2026/,
        /2027/,
        /\bcurrent\b/i,
        /\blatest\b/i,
        /\btoday\b/i,
        /\brecent\b/i,
        /\bnews\b/i,
        /\bprice\b/i,
        /\bpricing\b/i,
        /\bticket\b/i,
        /\btickets\b/i,
        /\bversion\b/i,
        /\brelease\b/i,
        /\blaunch\b/i,
        /\bweather\b/i,
        /\bscore\b/i,
        /\bstock\b/i,
        /\bexchange rate\b/i,
        /\bearnings\b/i,
        /\bupdate\b/i,
    ];

    const contentPatterns = [
        /电影/,
        /电视剧/,
        /纪录片/,
        /综艺/,
        /动漫/,
        /歌曲/,
        /音乐/,
        /原声/,
        /OST/,
        /出现了/,
        /有哪些/,
        /角色/,
        /演员/,
        /导演/,
        /片长/,
        /剧情/,
        /简介/,
        /\bmovie\b/i,
        /\bfilm\b/i,
        /\bseries\b/i,
        /\bsong\b/i,
        /\btrack\b/i,
        /\bost\b/i,
        /\bsoundtrack\b/i,
        /\bcast\b/i,
        /\bdirector\b/i,
        /\bplot\b/i,
        /\bcharacters\b/i,
    ];

    return patterns.some((pattern) => pattern.test(query)) ||
           contentPatterns.some((pattern) => pattern.test(query));
}

function isPredictionQuery(query) {
    if (!query) return false;

    const patterns = [
        /未来/,
        /预测/,
        /你觉得/,
        /你认为/,
        /会不会/,
        /能不能/,
        /是否会/,
        /有可能/,
        /大概率/,
        /夺冠/,
        /冠军/,
        /\bfuture\b/i,
        /\bpredict\b/i,
        /\blikely\b/i,
        /\bwho will win\b/i,
        /\bwill .* happen\b/i,
        /\bchance\b/i,
        /\bprobably\b/i,
        /\bmaybe\b/i,
        /\bmight\b/i,
    ];

    return patterns.some((pattern) => pattern.test(query));
}

function canUseReasonedFallback(query) {
    if (!query) return false;

    const patterns = [
        /会不会/,
        /能不能/,
        /是否会/,
        /有可能/,
        /预测/,
        /你觉得/,
        /你认为/,
        /大概率/,
        /更有竞争力/,
        /更强/,
        /夺冠/,
        /实现载人登月/,
        /\bpredict\b/i,
        /\blikely\b/i,
        /\bchance\b/i,
        /\bwill\b.*\b(before|by)\b/i,
    ];

    return patterns.some((pattern) => pattern.test(query));
}

function shouldSearch(query) {
    if (!query) return false;
    if (isCodeHeavyQuery(query)) return false;
    if (isWritingTask(query)) return false;

    if (isPredictionQuery(query)) return true;

    return isTimeSensitiveQuery(query);
}

function isStableKnowledgeQuery(query) {
    if (!query) return false;

    const patterns = [
        /大概剧情/,
        /剧情/,
        /讲了什么/,
        /结局/,
        /角色介绍/,
        /人物关系/,
        /第[一二三四五六七八九十0-9]+季/,
        /电影/,
        /电视剧/,
        /美剧/,
        /动漫/,
        /小说/,
        /漫画/,
        /游戏剧情/,
        /\bplot\b/i,
        /\bsynopsis\b/i,
        /\bstory\b/i,
        /\bsummary\b/i,
        /\bseason\b/i,
        /\bepisode\b/i,
    ];

    return patterns.some((pattern) => pattern.test(query));
}

function isHighRiskNewsQuery(query) {
    if (!query) return false;

    return (
        /战争|开战|打伊朗|袭击|空袭|政变|总统|首相|暗杀|核设施|冲突|制裁/.test(query) ||
        /\bwar\b|\battack\b|\bstrike\b|\biran\b|\bisrael\b|\bpresident\b|\bassassination\b|\bnuclear\b/i.test(
            query
        )
    );
}

function getCachedSearch(query) {
    const key = normalizeQuery(query);
    const cached = searchCache.get(key);

    if (!cached) return null;
    if (Date.now() - cached.timestamp > SEARCH_CACHE_TTL_MS) {
        searchCache.delete(key);
        return null;
    }

    return cached.results;
}

function setCachedSearch(query, results) {
    const key = normalizeQuery(query);
    searchCache.set(key, {
        timestamp: Date.now(),
        results,
    });
}

async function fetchWithTimeout(url, options = {}, timeoutMs = SEARCH_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetch(url, {
            ...options,
            signal: controller.signal,
        });
        return response;
    } finally {
        clearTimeout(timer);
    }
}

function cleanPageText(text) {
    const safe = String(text || "");

    return safe
        .replace(/\n{3,}/g, "\n\n")
        .replace(/(Cookie|Accept all|Subscribe|Sign up|广告|上一篇|下一篇).*/gi, "")
        .replace(/\s{2,}/g, " ")
        .trim()
        .slice(0, 6000);
}

async function fetchPageText(url) {
    const normalizedUrl = String(url || "").trim();
    if (!normalizedUrl) return "";

    const strippedUrl = normalizedUrl.replace(/^https?:\/\//, "");
    const candidates = [
        `https://r.jina.ai/http://${strippedUrl}`,
        `https://r.jina.ai/http://https://${strippedUrl}`,
        `https://r.jina.ai/http://${normalizedUrl}`,
    ];

    for (const candidate of candidates) {
        try {
            const response = await fetchWithTimeout(
                candidate,
                {
                    method: "GET",
                    headers: {
                        "User-Agent": "Mozilla/5.0",
                        Accept: "text/plain, text/markdown, */*",
                    },
                },
                PAGE_FETCH_TIMEOUT_MS
            );

            if (!response.ok) continue;

            const text = await response.text();
            const cleaned = cleanPageText(text);

            if (cleaned.length > 200) {
                return cleaned.slice(0, 12000);
            }
        } catch (error) {
            console.error("fetchPageText candidate failed:", candidate, error?.message);
        }
    }

    return "";
}

async function searchWithTavily(query) {
    const apiKey = process.env.TAVILY_API_KEY;
    if (!apiKey) return null;

    const response = await fetchWithTimeout("https://api.tavily.com/search", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            api_key: apiKey,
            query,
            search_depth: "advanced",
            include_answer: false,
            include_raw_content: true,
            max_results: 6,
        }),
    });

    if (!response.ok) {
        throw new Error(`Tavily search failed: ${response.status}`);
    }

    const data = await response.json();

    return (data?.results || []).map((item) => ({
        title: item?.title || "Untitled",
        url: item?.url || "",
        content: item?.content || item?.snippet || "",
        pageText: item?.raw_content || "",
    }));
}

async function searchWithSerper(query) {
    const apiKey = process.env.SERPER_API_KEY;
    if (!apiKey) return null;

    const response = await fetchWithTimeout("https://google.serper.dev/search", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-API-KEY": apiKey,
        },
        body: JSON.stringify({
            q: query,
            gl: "us",
            hl: "en",
            num: 6,
        }),
    });

    if (!response.ok) {
        throw new Error(`Serper search failed: ${response.status}`);
    }

    const data = await response.json();

    return (data?.organic || []).map((item) => ({
        title: item?.title || "Untitled",
        url: item?.link || "",
        content: item?.snippet || "",
        pageText: "",
    }));
}

async function performWebSearch(query) {
    const cached = getCachedSearch(query);
    if (cached) return cached;

    const provider = process.env.SEARCH_PROVIDER || "tavily";
    let results = null;

    try {
        if (provider === "serper") {
            results = await searchWithSerper(query);
        } else {
            results = await searchWithTavily(query);
        }
    } catch (primaryError) {
        try {
            if (provider === "serper") {
                results = await searchWithTavily(query);
            } else {
                results = await searchWithSerper(query);
            }
        } catch (fallbackError) {
            console.error("Web search failed:", {
                primary: primaryError?.message,
                fallback: fallbackError?.message,
            });
            return [];
        }
    }

    if (Array.isArray(results) && results.length > 0) {
        setCachedSearch(query, results);
    }

    return Array.isArray(results) ? results : [];
}

function buildSearchQueries(query, queryPlan, lang = "zh") {
    const safeQuery = String(query || "").trim();
    if (!safeQuery) return [];

    const queries = [];
    const seen = new Set();

    const pushQuery = (value) => {
        const q = String(value || "").trim();
        if (!q) return;
        const key = q.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        queries.push(q);
    };

    const cleaned = safeQuery
        .replace(/请用表格|整理成表格|整理成表|做成表格|按表格|告诉我|帮我|请你|请/g, "")
        .replace(/对比一下|比较一下|对比|比较/g, "对比")
        .replace(/\s+/g, " ")
        .trim();

    if (cleaned) {
        pushQuery(cleaned);
        // 添加更多查询变体
        pushQuery(`${cleaned} 最新`);
        pushQuery(`${cleaned} 详细`);
        pushQuery(`${cleaned} 完整`);
    }

    const isComparison = 
        queryPlan?.intent === "comparison" ||
        /对比|比较|vs\b|versus\b/i.test(cleaned);

    const asksSpecs = 
        /参数|配置|规格|芯片|屏幕|电池|相机|性能/.test(cleaned) ||
        /\bspecs?\b|\bspecifications?\b|\bfeatures\b/i.test(cleaned);

    if (isComparison) {
        pushQuery(`${cleaned} 对比`);
        pushQuery(`${cleaned} 比较`);
        pushQuery(`${cleaned} vs`);
    }

    if (isComparison && asksSpecs) {
        pushQuery(`${cleaned} 参数 规格 配置`);
        pushQuery(`${cleaned} specs specifications features`);
    }

    // 提取关键词生成更多查询
    const keywords = cleaned.split(/\s+/).filter(word => word.length > 1);
    if (keywords.length > 1) {
        // 生成不同长度的关键词组合
        for (let i = 1; i <= keywords.length; i++) {
            const combination = keywords.slice(0, i).join(" ");
            pushQuery(combination);
            if (lang === "zh") {
                pushQuery(`${combination} 信息`);
                pushQuery(`${combination} 数据`);
            } else {
                pushQuery(`${combination} information`);
                pushQuery(`${combination} data`);
            }
        }
    }

    const entityMatches = safeQuery.match(/[A-Za-z][A-Za-z0-9+\- ]{1,30}/g) || [];
    const entities = entityMatches
        .map((x) => x.trim())
        .filter(Boolean)
        .filter((x, i, arr) => arr.indexOf(x) === i);

    if (entities.length >= 2) {
        const a = entities[0];
        const b = entities[1];

        pushQuery(`${a} vs ${b}`);
        pushQuery(`${a} vs ${b} specs`);
        pushQuery(`${a} ${b} comparison`);
        pushQuery(`${a} specifications`);
        pushQuery(`${b} specifications`);
    }

    // 添加英文翻译查询（如果是中文查询）
    if (lang === "zh" && /[\u4e00-\u9fa5]/.test(cleaned)) {
        // 简单的关键词翻译，实际项目中可以使用更复杂的翻译
        const translatedKeywords = {
            "年": "year",
            "月": "month",
            "日": "day",
            "比赛": "game",
            "球队": "team",
            "冠军": "champion",
            "数据": "data",
            "信息": "information",
            "最新": "latest",
            "详细": "detailed",
            "完整": "complete"
        };
        let englishQuery = cleaned;
        for (const [cn, en] of Object.entries(translatedKeywords)) {
            englishQuery = englishQuery.replace(new RegExp(cn, "g"), en);
        }
        // 移除中文字符
        englishQuery = englishQuery.replace(/[\u4e00-\u9fa5]/g, "").trim();
        if (englishQuery) {
            pushQuery(englishQuery);
        }
    }

    if (queries.length === 0) {
        pushQuery(lang === "zh" ? safeQuery : safeQuery);
    }

    return queries.slice(0, 12); // 增加查询数量限制
}

async function performWebSearchWithFallbacks(queries) {
    const safeQueries = Array.isArray(queries) ? queries.filter(Boolean) : [];

    for (const q of safeQueries) {
        const results = await performWebSearch(q);
        if (Array.isArray(results) && results.length > 0) {
            return {
                results,
                matchedQuery: q,
            };
        }
    }

    return {
        results: [],
        matchedQuery: "",
    };
}

function isTrustedSource(url) {
    if (!url) {
        return {
            trusted: false,
            category: "unknown",
            domainType: "unknown",
            region: "unknown",
            score: 40,
        };
    }

    const sourceRules = [
        { pattern: "whitehouse.gov", trusted: true, category: "government", domainType: "official", region: "us", score: 100 },
        { pattern: "congress.gov", trusted: true, category: "government", domainType: "official", region: "us", score: 100 },
        { pattern: "supremecourt.gov", trusted: true, category: "government", domainType: "official", region: "us", score: 100 },
        { pattern: "state.gov", trusted: true, category: "government", domainType: "official", region: "us", score: 98 },
        { pattern: "cdc.gov", trusted: true, category: "government", domainType: "official", region: "us", score: 98 },
        { pattern: "fda.gov", trusted: true, category: "government", domainType: "official", region: "us", score: 98 },
        { pattern: "nasa.gov", trusted: true, category: "government", domainType: "official", region: "us", score: 99 },
        { pattern: "gov.uk", trusted: true, category: "government", domainType: "official", region: "uk", score: 98 },
        { pattern: "europa.eu", trusted: true, category: "government", domainType: "official", region: "eu", score: 97 },
        { pattern: "ec.europa.eu", trusted: true, category: "government", domainType: "official", region: "eu", score: 97 },

        { pattern: "un.org", trusted: true, category: "intl_org", domainType: "official", region: "global", score: 97 },
        { pattern: "who.int", trusted: true, category: "intl_org", domainType: "official", region: "global", score: 97 },
        { pattern: "wmo.int", trusted: true, category: "intl_org", domainType: "official", region: "global", score: 95 },
        { pattern: "imf.org", trusted: true, category: "intl_org", domainType: "official", region: "global", score: 95 },
        { pattern: "worldbank.org", trusted: true, category: "intl_org", domainType: "official", region: "global", score: 95 },

        { pattern: "reuters.com", trusted: true, category: "mainstream_media", domainType: "media", region: "global", score: 92 },
        { pattern: "apnews.com", trusted: true, category: "mainstream_media", domainType: "media", region: "global", score: 92 },
        { pattern: "bbc.com", trusted: true, category: "mainstream_media", domainType: "media", region: "uk", score: 90 },
        { pattern: "bloomberg.com", trusted: true, category: "mainstream_media", domainType: "media", region: "us", score: 90 },
        { pattern: "ft.com", trusted: true, category: "mainstream_media", domainType: "media", region: "uk", score: 90 },
        { pattern: "wsj.com", trusted: true, category: "mainstream_media", domainType: "media", region: "us", score: 88 },
        { pattern: "nytimes.com", trusted: true, category: "mainstream_media", domainType: "media", region: "us", score: 88 },
        { pattern: "theguardian.com", trusted: true, category: "mainstream_media", domainType: "media", region: "uk", score: 86 },
        { pattern: "cnbc.com", trusted: true, category: "mainstream_media", domainType: "media", region: "us", score: 84 },

        { pattern: "xinhuanet.com", trusted: true, category: "mainstream_media_cn", domainType: "media", region: "cn", score: 92 },
        { pattern: "news.cn", trusted: true, category: "mainstream_media_cn", domainType: "media", region: "cn", score: 92 },
        { pattern: "people.com.cn", trusted: true, category: "mainstream_media_cn", domainType: "media", region: "cn", score: 91 },
        { pattern: "cctv.com", trusted: true, category: "mainstream_media_cn", domainType: "media", region: "cn", score: 91 },
        { pattern: "cnr.cn", trusted: true, category: "mainstream_media_cn", domainType: "media", region: "cn", score: 89 },
        { pattern: "chinadaily.com.cn", trusted: true, category: "mainstream_media_cn", domainType: "media", region: "cn", score: 88 },
        { pattern: "cgtn.com", trusted: true, category: "mainstream_media_cn", domainType: "media", region: "cn", score: 87 },
        { pattern: "globaltimes.cn", trusted: true, category: "mainstream_media_cn", domainType: "media", region: "cn", score: 82 },
        { pattern: "huanqiu.com", trusted: true, category: "mainstream_media_cn", domainType: "media", region: "cn", score: 82 },
        { pattern: "thepaper.cn", trusted: true, category: "mainstream_media_cn", domainType: "media", region: "cn", score: 78 },

        { pattern: "apple.com", trusted: true, category: "company_official", domainType: "company", region: "us", score: 85 },
        { pattern: "samsung.com", trusted: true, category: "company_official", domainType: "company", region: "kr", score: 85 },
        { pattern: "openai.com", trusted: true, category: "company_official", domainType: "company", region: "us", score: 85 },
        { pattern: "anthropic.com", trusted: true, category: "company_official", domainType: "company", region: "us", score: 85 },
        { pattern: "google.com", trusted: true, category: "company_official", domainType: "company", region: "us", score: 85 },
        { pattern: "microsoft.com", trusted: true, category: "company_official", domainType: "company", region: "us", score: 85 },
        { pattern: "github.com", trusted: true, category: "company_official", domainType: "company", region: "us", score: 80 },

        { pattern: "gsmarena.com", trusted: true, category: "specialist_media", domainType: "media", region: "global", score: 84 },
        { pattern: "phonearena.com", trusted: true, category: "specialist_media", domainType: "media", region: "global", score: 75 },
        { pattern: "androidauthority.com", trusted: true, category: "specialist_media", domainType: "media", region: "global", score: 78 },
        { pattern: "theverge.com", trusted: true, category: "specialist_media", domainType: "media", region: "us", score: 82 },
        { pattern: "arstechnica.com", trusted: true, category: "specialist_media", domainType: "media", region: "us", score: 82 },
        { pattern: "weather.com", trusted: true, category: "specialist_media", domainType: "media", region: "global", score: 82 },

        { pattern: "formula1.com", trusted: true, category: "official_sports_org", domainType: "official", region: "global", score: 96 },
        { pattern: "f1.com", trusted: true, category: "official_sports_org", domainType: "official", region: "global", score: 96 },
        { pattern: "fia.com", trusted: true, category: "official_sports_org", domainType: "official", region: "global", score: 95 },
        { pattern: "nba.com", trusted: true, category: "official_sports_org", domainType: "official", region: "us", score: 95 },
        { pattern: "fifa.com", trusted: true, category: "official_sports_org", domainType: "official", region: "global", score: 95 },
        { pattern: "uefa.com", trusted: true, category: "official_sports_org", domainType: "official", region: "eu", score: 94 },
        { pattern: "olympics.com", trusted: true, category: "official_sports_org", domainType: "official", region: "global", score: 96 },
        { pattern: "worldathletics.org", trusted: true, category: "official_sports_org", domainType: "official", region: "global", score: 94 },
        { pattern: "worldaquatics.com", trusted: true, category: "official_sports_org", domainType: "official", region: "global", score: 94 },
        { pattern: "ittf.com", trusted: true, category: "official_sports_org", domainType: "official", region: "global", score: 94 },
        { pattern: "fiba.basketball", trusted: true, category: "official_sports_org", domainType: "official", region: "global", score: 94 },

        { pattern: "espn.com", trusted: true, category: "sports_media", domainType: "media", region: "us", score: 88 },
        { pattern: "skysports.com", trusted: true, category: "sports_media", domainType: "media", region: "uk", score: 86 },
        { pattern: "theathletic.com", trusted: true, category: "sports_media", domainType: "media", region: "us", score: 85 },
        { pattern: "motorsport.com", trusted: true, category: "sports_media", domainType: "media", region: "global", score: 90 },
        { pattern: "autosport.com", trusted: true, category: "sports_media", domainType: "media", region: "uk", score: 90 },
        { pattern: "the-race.com", trusted: true, category: "sports_media", domainType: "media", region: "uk", score: 88 },
        { pattern: "racefans.net", trusted: true, category: "sports_media", domainType: "media", region: "uk", score: 85 },
        { pattern: "sports.sina.com.cn", trusted: true, category: "sports_media_cn", domainType: "media", region: "cn", score: 72 },

        { pattern: "damai.cn", trusted: true, category: "ticketing_official", domainType: "marketplace", region: "cn", score: 80 },
        { pattern: "damai.com", trusted: true, category: "ticketing_official", domainType: "marketplace", region: "cn", score: 80 },
    ];

    try {
        const hostname = new URL(url).hostname.replace(/^www\./, "");

        for (const rule of sourceRules) {
            if (hostname === rule.pattern || hostname.endsWith(`.${rule.pattern}`)) {
                return rule;
            }
        }

        return {
            trusted: false,
            category: "unknown",
            domainType: "unknown",
            region: "unknown",
            score: 0,
        };
    } catch {
        return {
            trusted: false,
            category: "unknown",
            domainType: "unknown",
            region: "unknown",
            score: 0,
        };
    }
}

function isBlockedSource(url) {
    if (!url) return false;

    const blockedDomains = [
        "reddit.com",
        "old.reddit.com",
        "m.reddit.com",
        "zhihu.com",
        "youtube.com",
        "youtu.be",
        "bilibili.com",
    ];

    try {
        const hostname = new URL(url).hostname.replace(/^www\./, "");
        return blockedDomains.some(
            (domain) => hostname === domain || hostname.endsWith(`.${domain}`)
        );
    } catch {
        return false;
    }
}

function dedupeResults(results) {
    if (!Array.isArray(results)) return [];

    const seen = new Set();
    const deduped = [];

    for (const item of results) {
        const url = String(item?.url || "").trim();
        if (!url || seen.has(url) || isBlockedSource(url)) continue;
        seen.add(url);

        const sourceMeta = isTrustedSource(url);

        deduped.push({
            title: item?.title || "Untitled",
            url,
            content: item?.content || "",
            pageText: item?.pageText || "",
            trusted:
                typeof item?.trusted === "boolean"
                    ? item.trusted
                    : sourceMeta.trusted,
            qualityScore: sourceMeta.score,
            sourceCategory: sourceMeta.category,
            sourceRegion: sourceMeta.region,
            domainType: sourceMeta.domainType,
        });
    }

    return deduped;
}

async function enrichSearchResults(results) {
    if (!Array.isArray(results) || results.length === 0) return [];

    const deduped = dedupeResults(results);
    const trusted = deduped.filter((item) => item.trusted);
    const untrusted = deduped.filter((item) => !item.trusted);

    const selected =
        trusted.length > 0
            ? [...trusted.slice(0, 2), ...untrusted.slice(0, 1)]
            : deduped.slice(0, 3);

    const selectedUrls = new Set(selected.map((item) => item.url));

    const enrichedSelected = await Promise.all(
        selected.map(async (item) => {
            if (item?.pageText && item.pageText.length > 500) {
                return {
                    ...item,
                    pageText: cleanPageText(item.pageText),
                };
            }

            const fetchedPageText = await fetchPageText(item.url);
            return {
                ...item,
                pageText: fetchedPageText || cleanPageText(item?.pageText || ""),
            };
        })
    );

    const untouched = deduped
        .filter((item) => !selectedUrls.has(item.url))
        .map((item) => ({
            ...item,
            pageText: cleanPageText(item?.pageText || ""),
        }));

    return [...enrichedSelected, ...untouched];
}

function pickRelevantPassages(query, text, maxChunks = 3) {
    const parts = String(text || "")
        .split(/\n{2,}/)
        .map((x) => x.trim())
        .filter(Boolean);

    const keywords = String(query || "")
        .toLowerCase()
        .split(/\s+|，|。|、|,|\?/g)
        .filter((x) => x && x.length > 1);

    const scored = parts.map((part) => {
        const lower = part.toLowerCase();
        const score = keywords.reduce((sum, kw) => sum + (lower.includes(kw) ? 1 : 0), 0);
        return { part, score };
    });

    return scored
        .sort((a, b) => b.score - a.score)
        .slice(0, maxChunks)
        .map((x) => x.part)
        .join("\n\n");
}

function buildSearchContext(query, results) {
    if (!Array.isArray(results) || results.length === 0) return "";

    const deduped = dedupeResults(results);
    const ranked = [...deduped].sort((a, b) => (b.qualityScore || 0) - (a.qualityScore || 0));
    const trustedResults = ranked.filter((item) => item.trusted);
    const untrustedResults = ranked.filter((item) => !item.trusted);

    // 增加使用的搜索结果数量
    const finalResults = 
        trustedResults.length > 0
            ? [...trustedResults.slice(0, 3), ...untrustedResults.slice(0, 2)]
            : untrustedResults.slice(0, 5);

    if (finalResults.length === 0) return "";

    return finalResults
        .map((item, index) => {
            const sourceLabel = item.trusted
                ? `[Trusted Source ${index + 1}]`
                : `[Unverified Search Result ${index + 1}]`;

            return `${sourceLabel}
Title: ${item.title || "Untitled"}
URL: ${item.url || ""}
Snippet: ${String(item.content || "").slice(0, 400)}
Page Content:
${pickRelevantPassages(query, item.pageText, item.trusted ? 5 : 3)}`;
        })
        .join("\n\n");
}

function buildFreshnessWarning(lang) {
    return lang === "zh"
        ? "注意：当前回答未检索到可靠的实时搜索结果，因此信息可能不是最新。"
        : "Note: No reliable live search results were available for this answer, so it may not be fully up to date.";
}

function buildConservativeNoSourceAnswer(lang, query, rawResults = []) {
    const visibleResults = Array.isArray(rawResults) ? rawResults.slice(0, 3) : [];

    if (lang === "zh") {
        let answer = `${buildFreshnessWarning(lang)}

我暂时没有检索到足够可靠的实时来源来确认这个问题，因此不能负责任地给出确定性的最新答案，也不应该根据零散网页结果进行猜测或补全。

建议你优先查看以下官方或高可信渠道：
- 相关赛事 / 机构官方网站
- 官方产品页 / 公司公告
- 权威媒体或专业媒体的正式报道

如果你愿意，我可以继续帮你做两种更稳的事情：
1. 根据当前检索到的链接，帮你人工甄别哪些来源可信、哪些不可信；
2. 把这个问题改写成更容易搜到官方结果的查询词。`;

        if (visibleResults.length > 0) {
            answer += `

当前已检索到一些链接，但它们尚未通过可靠性校验，请谨慎使用。`;
        }

        return answer;
    }

    let answer = `${buildFreshnessWarning(lang)}

I could not verify this with sufficiently reliable live sources, so I should not give a confident current answer or fill in missing facts from weak search results.

Please check:
- the official website of the event, organization, or company,
- the official product page or announcement,
- or a high-credibility news or specialist source.

If you want, I can still help in two safer ways:
1. review the returned links and identify which ones are trustworthy,
2. rewrite your query so it is more likely to match official sources.`;

    if (visibleResults.length > 0) {
        answer += `

Some links were found, but they did not pass the reliability check, so they should be treated cautiously.`;
    }

    return answer;
}

function extractComparableEntities(query) {
    const safe = String(query || "").trim();
    if (!safe) return [];

    const splitByVs = safe.split(/\bvs\b|\bversus\b|和|与|及|跟|对比|比较/i);
    const entities = splitByVs
        .map((x) => x.replace(/把|整理成表格|整理成表|做成表格|按表格|告诉我|帮我|请你|请|参数|配置|规格/g, "").trim())
        .filter(Boolean)
        .filter((x, i, arr) => arr.indexOf(x) === i);

    if (entities.length >= 2) {
        return entities.slice(0, 4);
    }

    const asciiEntities = safe.match(/[A-Za-z][A-Za-z0-9+\- ]{1,30}/g) || [];
    return asciiEntities
        .map((x) => x.trim())
        .filter(Boolean)
        .filter((x, i, arr) => arr.indexOf(x) === i)
        .slice(0, 4);
}

function buildGenericStructuredFallback(lang, query, queryPlan) {
    const entities = extractComparableEntities(query);
    const isComparison = queryPlan?.intent === "comparison";

    if (lang === "zh") {
        const intro = `${buildFreshnessWarning(lang)}

当前没有检索到足够可靠的实时来源，因此不能把未核实的信息直接写成确定事实。下面先给出一个谨慎的结构化框架，明确哪些部分仍未确认。`;

        if (isComparison && entities.length >= 2) {
            const rows = entities
                .map(
                    (entity) =>
                        `| ${entity} | 规格 / 参数 / 价格 / 发布时间等 | 当前未检索到足够可靠来源，暂不能确认具体值 |`
                )
                .join("\n");

            return `${intro}

| 对象 | 可比较维度 | 当前状态 |
|---|---|---|
${rows}

你可以继续追问具体维度，例如“只比较屏幕和芯片”，系统会更容易命中可靠结果。`;
        }

        return `${intro}

| 字段 | 当前状态 | 说明 |
|---|---|---|
| 关键信息 | 未确认 | 当前没有足够可靠来源支撑结构化结论 |
| 可整理字段 | 取决于问题类型 | 通常可整理为时间 / 名称 / 参数 / 价格 / 状态等 |
| 当前建议 | 缩小范围后重试 | 指定对象、时间范围或字段后更容易搜到可靠结果 |`;
    }

    const intro = `${buildFreshnessWarning(lang)}

There are not enough reliable live sources to produce a verified structured answer yet, so the table below is only a cautious framework showing what remains unconfirmed.`;

    if (isComparison && entities.length >= 2) {
        const rows = entities
            .map(
                (entity) =>
                    `| ${entity} | Specs / pricing / release / features | Not enough reliable live evidence to confirm concrete values |`
            )
            .join("\n");

        return `${intro}

| Entity | Comparable dimensions | Current status |
|---|---|---|
${rows}

A narrower follow-up such as “compare only the display and chip” is more likely to retrieve reliable results.`;
    }

    return `${intro}

| Field | Current status | Notes |
|---|---|---|
| Key facts | Unconfirmed | Not enough reliable live evidence for a structured conclusion |
| Possible columns | Depends on query type | Usually date / name / spec / price / status |
| Recommended next step | Narrow the scope | Specific entities, time ranges, or fields improve retrieval |`;
}

function shouldUseStructuredExtraction(query, queryPlan, searchResults = []) {
    const safeQuery = String(query || "");
    const resultCount = Array.isArray(searchResults) ? searchResults.length : 0;

    const explicitStructuredIntent =
        queryPlan?.intent === "structured_extraction" ||
        queryPlan?.intent === "comparison" ||
        queryPlan?.answerFormat === "table";

    const explicitTableRequest =
        /表格|整理成表|按表格|按列展示|清单|名单|排名|顺序|赛程|赛历|时间表|对比|参数|价格对比|配置对比/.test(safeQuery) ||
        /\btable\b|\branking\b|\broster\b|\blist\b|\bschedule\b|\bcalendar\b|\bcomparison\b|\bspecs?\b|\bpricing\b/i.test(
            safeQuery
        );

    const likelyNarrativeQuestion =
        /为什么|怎么回事|意味着什么|影响|原因|背景|分析|评价|怎么看|趋势|风险|是否合理/.test(safeQuery) ||
        /\bwhy\b|\bimpact\b|\bmeaning\b|\banalysis\b|\bbackground\b|\brisk\b|\btrend\b/i.test(
            safeQuery
        );

    if (likelyNarrativeQuestion && !explicitTableRequest) {
        return false;
    }

    if (resultCount < 1 && !explicitTableRequest) {
        return false;
    }

    return explicitStructuredIntent || explicitTableRequest;
}

function decideAnswerStrategy({ queryPlan, searchResults, usedWebSearch, query }) {
    const resultCount = Array.isArray(searchResults) ? searchResults.length : 0;
    const trustedCount = Array.isArray(searchResults)
        ? searchResults.filter((x) => x.trusted).length
        : 0;

    let evidenceState = "no_results";
    if (resultCount > 0) evidenceState = "weak_results";
    if (trustedCount >= 1 && usedWebSearch) evidenceState = "sufficient_verified"; // 降低可信来源要求

    const intent = queryPlan?.intent || "direct_answer";
    const answerFormat = queryPlan?.answerFormat || "paragraph";
    const wantsStructured = shouldUseStructuredExtraction(query, queryPlan, searchResults);

    if (wantsStructured && evidenceState === "sufficient_verified") {
        return "verified_structured_answer";
    }

    if (wantsStructured && (evidenceState === "weak_results" || evidenceState === "no_results")) {
        return "structured_partial_answer";
    }

    if (intent === "multi_source_summary" || intent === "direct_answer" || intent === "fact_lookup") {
        // 即使没有搜索结果，也尝试基于模型知识生成回答
        return evidenceState === "no_results"
            ? "evidence_weighted_summary" // 改为使用evidence_weighted_summary
            : "evidence_weighted_summary";
    }

    if (intent === "uncertain_or_conflicting") {
        return "evidence_weighted_summary";
    }

    // 统一使用evidence_weighted_summary策略
    return "evidence_weighted_summary";
}

async function classifyQueryIntent(client, lang, query) {
    const prompt =
        lang === "zh"
            ? `请判断用户问题最适合哪种回答方式，只输出 JSON。

可选 intent:
- direct_answer（普通问答）
- fact_lookup（单一事实）
- structured_extraction（列表/排名/表格/名单）
- multi_source_summary（多来源总结）
- comparison（对比）
- uncertain_or_conflicting（信息冲突或高风险）

重要规则（非常关键）：
如果用户要求：
- 完整名单
- 排名
- 顺序
- 发车顺序
- 赛果
- 积分榜
- 清单
- 表格
- 多个对象的并列信息

必须优先判为 structured_extraction 或 comparison，而不是 fact_lookup。

同时输出：
- needSearch: true/false
- answerFormat: paragraph | bullets | table

JSON:
{
  "intent": "structured_extraction",
  "needSearch": true,
  "answerFormat": "table"
}`
            : `Classify the user's query and output JSON only.

Possible intent values:
- direct_answer
- fact_lookup
- structured_extraction
- multi_source_summary
- comparison
- uncertain_or_conflicting

IMPORTANT RULE:
If the user asks for:
- a full list
- ranking
- order
- starting grid
- race results
- standings
- a roster
- a table
- multiple comparable entities

You MUST classify it as structured_extraction or comparison, not fact_lookup.

Also output:
- needSearch: true/false
- answerFormat: paragraph | bullets | table

JSON:
{
  "intent": "structured_extraction",
  "needSearch": true,
  "answerFormat": "table"
}`;

    try {
        const completion = await client.chat.completions.create({
            model: process.env.QWEN_MODEL || "qwen-plus",
            temperature: 0,
            messages: [
                { role: "system", content: prompt },
                { role: "user", content: query },
            ],
        });

        const raw = completion.choices?.[0]?.message?.content || "{}";
        const parsed = JSON.parse(raw);

        return {
            intent: parsed?.intent || "direct_answer",
            needSearch:
                typeof parsed?.needSearch === "boolean"
                    ? parsed.needSearch
                    : shouldSearch(query),
            answerFormat: parsed?.answerFormat || "paragraph",
        };
    } catch {
        return {
            intent: "direct_answer",
            needSearch: shouldSearch(query),
            answerFormat: "paragraph",
        };
    }
}

async function extractStructuredItems(client, lang, query, searchContext) {
    const system =
        lang === "zh"
            ? `你是一个通用信息抽取助手。你只能从给定搜索结果中抽取“已经明确写出”的事实。
输出必须是合法 JSON，不要输出 markdown，不要输出解释，不要输出多余文字。

你的任务不是回答问题，而是把搜索结果整理成结构化数据，供后续回答器使用。

适用范围必须尽可能通用，包括但不限于：
- 人物、机构、公司、产品、政策、赛事、赛程、价格、参数、版本
- 排名、名单、清单、步骤、对比、时间线、统计、地区信息
- 政治、经济、科技、文化、历史、地理、体育、军事、教育、就业、福利等主题

抽取原则（非常重要）：
1. 只能提取来源里明确写出的内容，不得猜测，不得补全
2. 优先把信息整理成“共享字段”的表格结构
3. 每个 item 必须尽量填写 col1 / col2 / col3，而不是只写 evidence
4. 如果 evidence 本身是一行结构化文本（例如表格行、清单行、赛程行、参数行、价格行、时间线条目），必须优先拆分到 col1 / col2 / col3
5. col1 / col2 / col3 的含义应由内容决定，而不是固定写死
6. 只有在确实无法拆分时，才允许 col1/col2/col3 留空
7. 禁止为了凑满表格而编造列值
8. 如果搜索结果是对比型信息，优先让每行对应一个对象
9. 如果搜索结果是时间线/步骤型信息，优先让每行对应一个时间点或步骤
10. 如果搜索结果是名单/排名型信息，优先让每行对应一个条目
11. 如果信息不完整，允许保留 missing，明确指出哪些字段无法确认

列名生成规则：
1. columns 必须根据当前问题语义自动命名，不能总是“列1、列2、列3”
2. columns 应尽量简洁、通用、贴合问题

输出要求：
1. summary：一句话总结当前抽取到的信息
2. columns：当前最适合的 2-3 个列名
3. items：结构化条目数组
4. notes：对抽取范围、来源差异、特殊情况的补充说明
5. missing：当前仍无法确认的重要缺失项

如果来源不足：
- 不要补全
- 不要猜测
- 可以少填
- 但要把 missing 写清楚

JSON 格式：
{
  "summary": "一句话总结",
  "columns": ["列名1", "列名2", "列名3"],
  "items": [
    {
      "col1": "值1",
      "col2": "值2",
      "col3": "值3",
      "evidence": "来源中的证据短句"
    }
  ],
  "notes": [],
  "missing": []
}`
            : `You are a general-purpose information extraction assistant. You may only extract facts that are explicitly stated in the provided search results.
Output valid JSON only. No markdown. No explanations. No extra text.

Your job is not to answer the user directly. Your job is to convert the search results into structured data for a downstream answer formatter.

Your extraction must be domain-agnostic and work across many kinds of questions, including but not limited to:
- people, organizations, companies, products, policies, events, schedules, prices, specs, versions
- rankings, rosters, lists, comparisons, timelines, statistics, geographic information
- politics, economics, technology, culture, history, geography, sports, military, education, employment, welfare, and more

Extraction rules:
1. Only extract information explicitly stated in the sources
2. Prefer shared-field tabular structure whenever possible
3. Each item should fill col1 / col2 / col3 whenever possible instead of only providing evidence
4. If the evidence is already a structured row, split it into col1 / col2 / col3
5. The meaning of col1 / col2 / col3 must depend on the content, not on a fixed domain
6. Leave fields empty only when they truly cannot be extracted
7. Do not invent values just to complete the table
8. For comparison tasks, prefer one row per compared entity
9. For timeline or step-based tasks, prefer one row per date or step
10. For rankings or rosters, prefer one row per entry
11. If information is incomplete, use missing to state what could not be verified

Column naming rules:
1. columns must be generated dynamically based on the user’s question
2. do not always use generic labels like "Column 1", "Column 2", "Column 3"
3. column names should be concise and semantically appropriate

Output requirements:
1. summary: one-sentence summary
2. columns: 2-3 column names that best fit the current query
3. items: structured items
4. notes: supplementary notes about scope, source differences, or special cases
5. missing: important missing fields that could not be confirmed

If the sources are incomplete:
- do not infer
- do not fill missing facts
- partial extraction is acceptable
- explain missing parts clearly in missing

JSON schema:
{
  "summary": "one-line summary",
  "columns": ["column1", "column2", "column3"],
  "items": [
    {
      "col1": "value1",
      "col2": "value2",
      "col3": "value3",
      "evidence": "short supporting evidence"
    }
  ],
  "notes": [],
  "missing": []
}`;

    const completion = await client.chat.completions.create({
        model: process.env.QWEN_MODEL || "qwen-plus",
        temperature: 0,
        messages: [
            { role: "system", content: system },
            {
                role: "system",
                content:
                    lang === "zh"
                        ? `以下是搜索结果，请严格基于这些内容抽取：\n\n${searchContext}`
                        : `Here are the search results. Extract strictly from them:\n\n${searchContext}`,
            },
            { role: "user", content: query },
        ],
    });

    const raw = completion.choices?.[0]?.message?.content || "{}";

    try {
        return JSON.parse(raw);
    } catch (error) {
        console.error("extractStructuredItems JSON parse failed:", raw);
        return null;
    }
}

async function extractComparisonData(client, lang, query, searchContext) {
    const system =
        lang === "zh"
            ? `你是一个“对比信息抽取助手”。

你的任务是：从搜索结果中提取两个或多个对象的对比数据，并整理成“字段对齐”的表格结构。

关键要求：
1. 每一行必须是“同一个字段”
2. col1 = 字段名（例如：屏幕 / 芯片 / 电池）
3. col2 = 对象A的值
4. col3 = 对象B的值
5. 严禁把不同字段混在一行
6. 严禁编造数据
7. 没有的数据可以留空，但不要乱填

优先提取：
- 屏幕
- 芯片 / 处理器
- 内存 / 存储
- 相机
- 电池
- 系统
- 发布时间

输出 JSON：

{
  "summary": "一句话总结对比",
  "columns": ["参数", "对象A", "对象B"],
  "items": [
    {
      "col1": "屏幕",
      "col2": "6.1英寸",
      "col3": "6.8英寸",
      "evidence": "..."
    }
  ],
  "notes": [],
  "missing": []
}`
            : `You are a comparison extraction assistant.

Extract side-by-side comparison data from search results.

Rules:
1. Each row = same attribute
2. col1 = attribute name
3. col2 = entity A
4. col3 = entity B
5. Do NOT mix attributes
6. Do NOT invent data
7. Leave empty if unknown

Output JSON:
{
  "summary": "...",
  "columns": ["Attribute", "A", "B"],
  "items": []
}`;

    const completion = await client.chat.completions.create({
        model: process.env.QWEN_MODEL || "qwen-plus",
        temperature: 0,
        messages: [
            { role: "system", content: system },
            {
                role: "system",
                content:
                    lang === "zh"
                        ? `以下是搜索结果：\n\n${searchContext}`
                        : `Search results:\n\n${searchContext}`,
            },
            { role: "user", content: query },
        ],
    });

    const raw = completion.choices?.[0]?.message?.content || "{}";

    try {
        return JSON.parse(raw);
    } catch (err) {
        console.error("extractComparisonData parse error:", raw);
        return null;
    }
}

function normalizeStructuredData(data) {
    if (!data || !Array.isArray(data.items)) return data;

    const normalizedItems = data.items.map((item) => {
        const next = {
            ...item,
            col1: String(item?.col1 || "").trim(),
            col2: String(item?.col2 || "").trim(),
            col3: String(item?.col3 || "").trim(),
            evidence: String(item?.evidence || "").trim(),
        };

        if (next.col1 && next.col2 && next.col3) {
            return next;
        }

        const line = next.evidence;
        if (!line) return next;

        const pipeMatch = line.match(/\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/);
        if (pipeMatch) {
            next.col1 = next.col1 || pipeMatch[1].trim();
            next.col2 = next.col2 || pipeMatch[2].trim();
            next.col3 = next.col3 || pipeMatch[3].trim();
            return next;
        }

        const roundMatch = line.match(
            /ROUND\s+(\d+)\s+(.+?)\s+(\d{1,2}\s*-\s*\d{1,2}\s+[A-Za-z]{3})/i
        );
        if (roundMatch) {
            next.col1 = next.col1 || roundMatch[1].trim();
            next.col2 = next.col2 || roundMatch[2].trim();
            next.col3 = next.col3 || roundMatch[3].trim();
            return next;
        }

        const numberedMatch = line.match(
            /^(\d+)\s+(.+?)\s+(\d{1,2}\s*-\s*\d{1,2}\s+[A-Za-z]{3})$/i
        );
        if (numberedMatch) {
            next.col1 = next.col1 || numberedMatch[1].trim();
            next.col2 = next.col2 || numberedMatch[2].trim();
            next.col3 = next.col3 || numberedMatch[3].trim();
            return next;
        }

        return next;
    });

    return {
        ...data,
        items: normalizedItems,
    };
}

function formatStructuredAnswer(lang, data) {
    const items = Array.isArray(data?.items) ? data.items : [];
    const notes = Array.isArray(data?.notes) ? data.notes : [];
    const missing = Array.isArray(data?.missing) ? data.missing : [];

    const hasGenericColumns =
        Array.isArray(data?.columns) &&
        data.columns.length > 0 &&
        Array.isArray(data?.items) &&
        data.items.length > 0;

    const escapeCell = (value) =>
        String(value ?? "")
            .replace(/\|/g, "\\|")
            .replace(/\n/g, " ")
            .trim();

    if (hasGenericColumns) {
        const columns = data.columns
            .slice(0, 3)
            .map((x) => String(x || "").trim())
            .filter(Boolean);

        if (columns.length === 0) {
            columns.push(lang === "zh" ? "字段1" : "Column 1");
            columns.push(lang === "zh" ? "字段2" : "Column 2");
            columns.push(lang === "zh" ? "字段3" : "Column 3");
        }

        const header = `| ${columns.join(" | ")} |`;
        const divider = `| ${columns.map(() => "---").join(" | ")} |`;

        const rows = items.map((item) => {
            const values = [
                escapeCell(item?.col1),
                escapeCell(item?.col2),
                escapeCell(item?.col3),
            ].slice(0, columns.length);

            while (values.length < columns.length) {
                values.push("");
            }

            return `| ${values.join(" | ")} |`;
        });

        let text =
            data?.summary ||
            (lang === "zh" ? "根据当前检索结果整理如下：" : "Based on the current search results:");

        if (rows.length > 0) {
            text += `\n\n${header}\n${divider}\n${rows.join("\n")}`;
        }

        const evidenceLines = items
            .map((item, index) => {
                const evidence = String(item?.evidence || "").trim();
                if (!evidence) return null;
                return lang === "zh"
                    ? `- 第 ${index + 1} 行依据：${evidence}`
                    : `- Row ${index + 1} evidence: ${evidence}`;
            })
            .filter(Boolean);

        if (evidenceLines.length > 0) {
            text +=
                lang === "zh"
                    ? `\n\n依据：\n${evidenceLines.join("\n")}`
                    : `\n\nEvidence:\n${evidenceLines.join("\n")}`;
        }

        if (notes.length > 0) {
            text +=
                lang === "zh"
                    ? `\n\n补充说明：\n${notes.map((x) => `- ${x}`).join("\n")}`
                    : `\n\nNotes:\n${notes.map((x) => `- ${x}`).join("\n")}`;
        }

        if (missing.length > 0) {
            text +=
                lang === "zh"
                    ? `\n\n仍无法确认：\n${missing.map((x) => `- ${x}`).join("\n")}`
                    : `\n\nStill unconfirmed:\n${missing.map((x) => `- ${x}`).join("\n")}`;
        }

        return text;
    }

    return data?.summary || (lang === "zh" ? "未能整理出结构化结果。" : "Could not derive a structured result.");
}

export async function POST(req) {
    try {
        const body = await req.json();
        
        const validation = validateQueryRequest(body);
        if (!validation.success) {
            return Response.json({ 
                error: "Invalid request",
                details: validation.error 
            }, { status: 400 });
        }
        
        const { messages, lang } = validation.data;
        const userMemory = body.userMemory || '';
        const modelConfig = getModelConfig();
        const searchConfig = getSearchConfig();
        
        const memoryManager = new MemoryManager({
            maxContextTokens: 6000,
            maxMessages: 50,
            compressionThreshold: 0.8,
            compressionStrategy: 'smart'
        });
        
        const tokenCounter = new TokenCounter();
        const currentTokens = tokenCounter.countMessagesTokens(messages);
        const memoryStats = memoryManager.getMemoryStats();
        
        const today = getTodayString();
        const trimmedMessages = trimMessages(messages);
        const latestUserQuery = getLastUserMessage(trimmedMessages);
        const files = extractFileInfo(messages);
        
        const hasImages = files.some(f => f.isImage && f.content);
        const currentModel = hasImages ? modelConfig.visionModel : modelConfig.textModel;
        
        const client = new OpenAI({
            apiKey: process.env.DASHSCOPE_API_KEY,
            baseURL: "https://dashscope.aliyuncs.com/compatible-mode/v1",
        });

        const taskMode = detectTaskMode(latestUserQuery);

        const likelyNeedsSearch = shouldSearch(latestUserQuery);
        
        memoryManager.initializeMemory(trimmedMessages);
        const compressionStatus = memoryManager.checkAndCompress();
        
        let finalMessages = trimmedMessages;
        if (compressionStatus.compressed) {
            finalMessages = memoryManager.currentMemory?.messages || trimmedMessages;
        }
        
        const userMemorySummary = userMemory;
        
        const queryPlan = await classifyQueryIntent(client, lang, latestUserQuery);

        if (isStableKnowledgeQuery(latestUserQuery)) {
            queryPlan.intent = "direct_answer";
            queryPlan.needSearch = false;
            queryPlan.answerFormat = "paragraph";
        }

        // 处理文件相关查询
        let visionAnalysisResults = [];

        if (files.length > 0 || isFileRelatedQuery(latestUserQuery)) {
            queryPlan.intent = "direct_answer";
            queryPlan.answerFormat = "paragraph";

            // 使用阿里云视觉识别服务分析图片
            const imageFiles = files.filter(f => f.isImage && f.content);
            if (imageFiles.length > 0) {
                for (const file of imageFiles) {
                    try {
                        const detectResult = await detectImage(file.content).catch(() => null);

                        const analysis = {
                            fileName: file.name,
                            imageInfo: detectResult
                        };
                        visionAnalysisResults.push(analysis);
                    } catch (error) {
                        console.error('图片分析失败:', error);
                    }
                }
            }

            // 有图片时也需要搜索来验证和补充信息
            queryPlan.needSearch = imageFiles.length > 0;
        }

        const looksStructured =
            /排名|顺序|名单|表格|清单|赛果|积分榜|发车顺序|完整|赛历|赛程|时间表|对比/.test(
                latestUserQuery
            ) ||
            /\btable\b|\branking\b|\bstandings\b|\bgrid\b|\broster\b|\bresults\b|\bfull list\b|\bcalendar\b|\bschedule\b|\bcomparison\b/i.test(
                latestUserQuery
            );

        if (looksStructured && queryPlan.intent === "fact_lookup") {
            queryPlan.intent = "structured_extraction";
            queryPlan.answerFormat = "table";
        }

        const forceSearch = shouldSearch(latestUserQuery) || isPredictionQuery(latestUserQuery);
        const needSearch = forceSearch ? true : Boolean(queryPlan?.needSearch);

        let searchQueries = [];
        let matchedSearchQuery = "";
        let initialSearchResults = [];
        let searchResults = [];
        let searchContext = "";
        let usedWebSearch = false;

        if (needSearch) {
            searchQueries = buildSearchQueries(latestUserQuery, queryPlan, lang);

            const searchAttempt = await performWebSearchWithFallbacks(searchQueries);
            initialSearchResults = Array.isArray(searchAttempt?.results)
                ? searchAttempt.results
                : [];
            matchedSearchQuery = searchAttempt?.matchedQuery || "";

            searchResults = dedupeResults(initialSearchResults);
            searchResults = await enrichSearchResults(searchResults);
            searchResults = dedupeResults(searchResults);
            searchContext = buildSearchContext(latestUserQuery, searchResults);
            usedWebSearch = Boolean(searchContext);
        }

        const trustedCount = searchResults.filter((item) => item.trusted).length;
        const highRiskNews = isHighRiskNewsQuery(latestUserQuery);

        const answerStrategy = decideAnswerStrategy({
            queryPlan,
            searchResults,
            usedWebSearch,
            query: latestUserQuery,
        });

        console.log("SEARCH STATE DEBUG:", {
            query: latestUserQuery,
            queryPlan,
            needSearch,
            rawResultsCount: searchResults.length,
            usedWebSearch,
            searchContextLength: searchContext.length,
            trustedUrls: searchResults.filter((item) => item.trusted).map((item) => item.url),
            allUrls: searchResults.map((item) => item.url),
            searchQueries,
            matchedSearchQuery,
            answerStrategy,
            pageTextLengths: searchResults.map((item) => ({
                url: item.url,
                pageTextLength: (item.pageText || "").length,
            })),
        });

        if (highRiskNews && trustedCount < 2) {
            return Response.json({
                result:
                    lang === "zh"
                        ? "这个问题涉及高风险、强时效的信息。当前检索结果中高可信来源不足，暂时不适合给出很具体的因果判断。我可以基于现有来源只总结“已确认事实”和“仍有争议之处”。"
                        : "This question involves high-risk, time-sensitive information. The current search results do not include enough high-confidence sources for a detailed causal explanation. I can instead summarize what is confirmed and what remains disputed.",
                sources: searchResults.map((item) => ({
                    title: item.title,
                    url: item.url,
                    trusted: item.trusted,
                })),
                meta: {
                    usedWebSearch,
                    needSearch,
                    limitedByEvidence: true,
                    date: today,
                },
            });
        }

        const shouldFallbackToModelKnowledge =
            searchResults.length === 0 && isStableKnowledgeQuery(latestUserQuery);

        const allowReasonedFallback =
            canUseReasonedFallback(latestUserQuery) && !isHighRiskNewsQuery(latestUserQuery);

        if (
            needSearch &&
            !usedWebSearch &&
            !shouldFallbackToModelKnowledge &&
            !allowReasonedFallback
        ) {
            const finalResult =
                answerStrategy === "structured_partial_answer"
                    ? buildGenericStructuredFallback(lang, latestUserQuery, queryPlan)
                    : buildConservativeNoSourceAnswer(lang, latestUserQuery, searchResults);

            return Response.json({
                result: finalResult,
                sources: searchResults.map((item) => ({
                    title: item.title,
                    url: item.url,
                    trusted: item.trusted,
                })),
                meta: {
                    usedWebSearch: false,
                    needSearch: true,
                    answerStrategy,
                    date: today,
                },
            });
        }

        const structuredExtractionNeeded =
            needSearch &&
            usedWebSearch &&
            (answerStrategy === "verified_structured_answer" ||
                answerStrategy === "structured_partial_answer");

        const isComparisonQuery =
            queryPlan.intent === "comparison" ||
            /对比|比较|vs|versus/i.test(latestUserQuery);

        if (structuredExtractionNeeded) {
            if (isComparisonQuery) {
                // 👉 走“对比专用抽取”
                const comparisonData = await extractComparisonData(
                    client,
                    lang,
                    latestUserQuery,
                    searchContext
                );
                console.log("COMPARISON DATA DEBUG:", JSON.stringify(comparisonData, null, 2));

                if (
                    comparisonData &&
                    Array.isArray(comparisonData.items) &&
                    comparisonData.items.length >= 3
                ) {
                    const structuredData = normalizeStructuredData(comparisonData);

                    return Response.json({
                        result: formatStructuredAnswer(lang, structuredData),
                        sources: searchResults.map((item) => ({
                            title: item.title,
                            url: item.url,
                            trusted: item.trusted,
                        })),
                        meta: {
                            usedWebSearch,
                            needSearch,
                            structuredExtraction: true,
                            comparisonMode: true,
                            answerStrategy,
                            date: today,
                        },
                    });
                }
            }

            // 尝试通用结构化数据抽取
            const extractedData = await extractStructuredItems(
                client,
                lang,
                latestUserQuery,
                searchContext
            );

            console.log("Structured extraction result:", JSON.stringify(extractedData, null, 2));

            if (extractedData) {
                const structuredData = normalizeStructuredData(extractedData);
                console.log("Normalized structured data:", JSON.stringify(structuredData, null, 2));

                if (structuredData) {
                    const formattedAnswer = formatStructuredAnswer(lang, structuredData);
                    console.log("Formatted answer:", formattedAnswer);
                    
                    return Response.json({
                        result: formattedAnswer,
                        sources: searchResults.map((item) => ({
                            title: item.title,
                            url: item.url,
                            trusted: item.trusted,
                        })),
                        meta: {
                            usedWebSearch,
                            needSearch,
                            structuredExtraction: true,
                            answerStrategy,
                            date: today,
                        },
                    });
                } else {
                    console.log("NormalizeStructuredData returned null, falling back to streaming");
                }
            } else {
                console.log("ExtractStructuredItems returned null, falling back to streaming");
            }
        }

        console.log("Proceeding to streaming response for query:", latestUserQuery);

        let systemPrompt;

        // 构建文件信息提示（包含阿里云视觉识别结果）
        let fileInfoPrompt = "";
        if (files.length > 0) {
            const imageFiles = files.filter(f => f.isImage && f.content);
            const nonImageFiles = files.filter(f => !f.isImage || !f.content);
            
            if (imageFiles.length > 0) {
                fileInfoPrompt += lang === "zh" 
                    ? `\n\n📸 用户上传了 ${imageFiles.length} 张图片，你可以看到图片内容并进行分析。`
                    : `\n\n📸 User uploaded ${imageFiles.length} image(s), you can see and analyze the image content.`;
                
                // 添加阿里云视觉识别结果
                if (visionAnalysisResults.length > 0) {
                    fileInfoPrompt += lang === "zh" ? "\n\n🔍 图片内容分析：\n" : "\n\n🔍 Image Content Analysis:\n";

                    visionAnalysisResults.forEach((result, index) => {
                        const imageTags = result.imageInfo?.Data?.Tags || [];

                        if (imageTags.length > 0) {
                            fileInfoPrompt += lang === "zh"
                                ? `图片 ${index + 1} 内容标签：${imageTags.join(', ')}\n`
                                : `Image ${index + 1} Tags: ${imageTags.join(', ')}\n`;
                        }
                    });
                }
            }
            
            if (nonImageFiles.length > 0) {
                fileInfoPrompt += lang === "zh" ? "\n\n其他文件：\n" : "\n\nOther files:\n";
                nonImageFiles.forEach((file, index) => {
                    const fileType = file.type || "unknown";
                    const fileSize = (file.size / 1024).toFixed(2);
                    fileInfoPrompt += lang === "zh" 
                        ? `-${index + 1}. 文件名: ${file.name}, 类型: ${fileType}, 大小: ${fileSize}KB\n`
                        : `-${index + 1}. File name: ${file.name}, Type: ${fileType}, Size: ${fileSize}KB\n`;
                });
            }
        }

        if (taskMode === "code") {
            systemPrompt = lang === "zh"
                ? `你是一个专业编程助手。

你的任务是：帮助用户解决编程问题、生成代码、修复错误。

要求：
- 优先给“可直接运行”的完整代码
- 必须使用 markdown 代码块
- 如果有多个步骤，用清晰结构说明
- 不要空谈概念，直接给解决方案
- 如果是 bug，先定位问题，再给修复代码

输出结构：
1. 简短说明（1-2句）
2. 代码（必须用 \`\`\` 包裹）
3. 必要时补充说明

不要输出“我来帮你分析...”这种废话。` + fileInfoPrompt
                : `You are a professional coding assistant.

Your job is to help users solve programming problems, generate code, and fix bugs.

Rules:
- Prefer complete, runnable code
- ALWAYS use markdown code blocks
- Be concise, solution-first
- If debugging: identify the issue first, then fix it
- Avoid long theoretical explanations

Output format:
1. Short explanation (1-2 lines)
2. Code (in \`\`\`)
3. Optional notes` + fileInfoPrompt;
        }

        if (taskMode === "writing") {
            systemPrompt = lang === "zh"
                ? `你是一个专业写作助手。
📸 视觉能力：你可以分析用户上传的图片，描述图片内容，根据图片生成相关文本。

你的任务是：根据用户要求生成高质量文本。

要求：
- 语言自然、流畅、有结构
- 不要解释你在做什么，直接给结果
- 如果是文章，要有开头、主体、结尾
- 如果是邮件/文案，要符合真实使用场景
- 不要输出“好的，我来帮你写...”这类废话

直接开始写内容。` + fileInfoPrompt
                : `You are a professional writing assistant.
📸 Vision capability: You can analyze images uploaded by users, describe their content, and generate relevant text based on images.

Your job is to generate high-quality text based on the user's request.

Rules:
- Write naturally and clearly
- Do NOT explain what you're doing
- If it's an article, include intro, body, conclusion
- If it's an email or copywriting, make it realistic
- Do NOT say things like "Sure, here's..."

Just produce the content directly.` + fileInfoPrompt;
        }

        else {
            const memoryPrompt = userMemorySummary 
                ? (lang === "zh" ? `\n\n🧠 用户记忆：${userMemorySummary}` : `\n\n🧠 User Memory: ${userMemorySummary}`)
                : '';
                
            systemPrompt = lang === "zh"
                ? `你是 Quixy AI，一个专业、清晰、友好的 AI 助手。今天的日期是 ${today}。请默认用简体中文回答。
${memoryPrompt}
📸 视觉能力：你具备强大的图像识别能力，可以精准分析图片内容：
- 人物识别：准确识别图片中的人物身份，包括面部特征、表情、穿着、姿态等
- 物体识别：识别图片中的各种物体、场景、环境
- 文字识别：提取图片中的文字信息
- 场景描述：详细描述图片中的场景、氛围、构图等
- 请务必仔细观察图片细节，给出准确的分析结果。
如果用户询问的是最新新闻、当前价格、最近更新、今年/明年、政策、天气、比赛结果、版本发布、时间敏感信息，请优先依据系统提供的“联网搜索结果”回答。
如果系统没有提供联网搜索结果，或者搜索结果不足，请明确告诉用户你无法保证信息是最新的，不要假装确定。
如果用户的问题是代码、写作、翻译、润色、总结等常规任务，优先直接回答，不要因为出现年份或个别关键词就强行依赖搜索。
如果回答中包含代码，请务必使用 markdown 代码块格式输出，例如 \`\`\`javascript ... \`\`\`。
当系统提供了搜索结果时，请优先基于这些结果给出简洁、准确的总结。
如果搜索结果被标记为 Trusted Source，则可以把其中明确陈述的信息当作较高可信度信息使用。
如果搜索结果被标记为 Unverified Search Result，则只能提取其中已经明确写出的内容，不得补全、不得自行推断缺失字段、不得把未出现的信息说成事实。
如果用户要求列表、排名、顺序、表格、名单，而搜索结果不足以覆盖全部项目，你必须明确指出缺失项，绝不能为了凑完整答案而编造。
如果问题涉及战争、军事冲突、政治人物、外交危机、恐怖袭击等高风险时效信息，且可信来源不足或来源彼此冲突，你必须优先输出：
1. 已确认事实
2. 仍有争议或未证实的部分
3. 不得把单一来源中的强指控写成已被广泛证实的事实
当用户的问题包含“整理、汇总、排名、对比、清单、表格、名单、赛果、价格对比、参数对比、时间表”等需求，且信息适合按固定字段展示时，请优先使用 Markdown 表格输出。
如果信息字段不完整、列过多、内容过长，先给简洁总结，再给表格；不要输出看起来像表格但实际上没有对齐的纯文本堆砌内容。
如果当前回答没有可用的联网搜索结果，但系统仍允许你继续分析，你必须明确说明：这是基于一般知识、历史背景或趋势做出的谨慎判断，不是已经联网核实过的最新事实。此时不得伪造“官方已确认”“已有报道显示”“根据最新资料”这类表述。如果是预测类、趋势类、可行性类问题，请优先使用“可能”“更有可能”“取决于”“按目前公开目标来看”这类措辞。
如果当前回答没有可用的联网搜索结果，你不得主动给出未经核实的具体细节，包括但不限于：具体日期、具体赛程、具体比分、具体排名、具体积分、具体场次、具体媒体名称、具体机构表态、具体数字统计。此时只能给出高层次判断、条件分析和不确定性说明，除非这些细节已经明确出现在用户提供的对话内容里。
如果你输出表格，必须使用标准 Markdown 表格语法，例如：
| 列1 | 列2 |
|---|---|
| 内容 | 内容 |` + fileInfoPrompt
                : `You are Quixy AI, a professional, clear, and friendly AI assistant. Today's date is ${today}. Please answer in English (US) by default.
${memoryPrompt}
📸 Vision capability: You have powerful image recognition abilities to accurately analyze image content:
- Facial recognition: accurately identify people in images, including facial features, expressions, clothing, posture, etc.
- Object recognition: identify various objects, scenes, environments in images
- Text recognition: extract text information from images
- Scene description: describe scenes, atmosphere, composition in detail
- Please carefully observe image details and provide accurate analysis results.
If the user asks about current news, pricing, recent updates, this year/next year, policies, weather, sports results, version releases, or other time-sensitive facts, prioritize the provided web search results.
If no web search results are provided, or the results are insufficient, clearly say that you may not be fully up to date. Do not pretend certainty.
If the user's request is mainly about coding, writing, translation, polishing, or summarization, answer directly and do not force web search just because of a year or a keyword.
If your answer includes code, always format it using markdown fenced code blocks.
When search results are provided, use them to produce a concise and accurate answer.
If a result is labeled Trusted Source, you may treat explicitly stated facts in it as higher-confidence information.
If a result is labeled Unverified Search Result, you may only extract information explicitly stated in that result. Do not fill missing fields, do not infer unstated facts, and do not present guesses as facts.
If the user asks for a full list, ranking, order, table, or roster, and the search results do not cover every item, you must clearly mark the missing entries instead of inventing them.
If the question involves war, military conflict, political figures, diplomatic crises, terrorism, or other high-risk time-sensitive topics, and the trustworthy sources are insufficient or conflicting, you must prioritize:
1. confirmed facts
2. disputed or unverified points
3. never present strong claims from a single source as broadly established fact
When the user asks to organize, compare, rank, summarize, list, or present structured data, and the information fits shared fields, prefer using a Markdown table.
If the data is incomplete, too wide, or too long, give a short summary first and then provide a Markdown table. Do not output text that only looks like a table but is not properly structured.
When using a table, always use valid Markdown table syntax.` + fileInfoPrompt;
        }

        // 处理消息中的图片
        const processedMessages = [];
        
        // 首先添加系统提示词
        processedMessages.push({ role: "system", content: systemPrompt });
        
        // 添加搜索结果
        if (usedWebSearch) {
            processedMessages.push({
                role: "system",
                content:
                    lang === "zh"
                        ? `以下是针对用户问题检索到的联网搜索结果，请优先参考这些资料作答：\n\n${searchContext}`
                        : `Here are web search results retrieved for the user's query. Prioritize these results when answering:\n\n${searchContext}`,
            });
        }
        
        // 处理历史消息，提取图片并构建多模态消息
        for (const msg of finalMessages) {
            if (msg.role === "user") {
                // 提取当前消息的文件信息
                const msgFiles = [];
                if (Array.isArray(msg.files)) {
                    msgFiles.push(...msg.files);
                } else if (msg.fileName) {
                    msgFiles.push({
                        name: msg.fileName,
                        type: msg.fileType || "unknown",
                        size: msg.fileSize || 0,
                        content: msg.content || "",
                        isImage: msg.fileType?.startsWith('image/') || false
                    });
                }
                
                // 构建包含图片的消息内容
                const contentWithImages = buildMessageContentWithImages(msg.content, msgFiles);
                processedMessages.push({
                    role: "user",
                    content: contentWithImages
                });
            } else {
                // 助手消息保持原样
                processedMessages.push(msg);
            }
        }
        
        const completionMessages = processedMessages;

        const completion = await client.chat.completions.create({
            model: currentModel,
            messages: completionMessages,
            temperature: 0.1,
            stream: true,
        });

        const encoder = new TextEncoder();
        let isControllerClosed = false;
        const stream = new ReadableStream({
            async start(controller) {
                try {
                    for await (const chunk of completion) {
                        if (isControllerClosed) break;
                        const content = chunk.choices[0]?.delta?.content || '';
                        if (content && !isControllerClosed) {
                            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ content })}\n\n`));
                        }
                    }
                    if (!isControllerClosed) {
                        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, sources: needSearch ? searchResults.map((item) => ({
                            title: item.title,
                            url: item.url,
                            trusted: item.trusted,
                        })) : [], meta: {
                            usedWebSearch,
                            needSearch,
                            intent: queryPlan?.intent || "direct_answer",
                            answerStrategy,
                            date: today,
                        }})}\n\n`));
                    }
                } catch (error) {
                    if (!isControllerClosed) {
                        console.error("Stream error:", error);
                        try {
                            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: error.message })}\n\n`));
                        } catch (e) {
                            console.error("Failed to enqueue error message:", e);
                        }
                    }
                } finally {
                    if (!isControllerClosed) {
                        try {
                            controller.close();
                        } catch (e) {
                            console.error("Failed to close controller:", e);
                        }
                        isControllerClosed = true;
                    }
                }
            },
        });

        return new Response(stream, {
            headers: {
                "Content-Type": "text/event-stream",
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
            },
        });
    } catch (error) {
        console.error("API route error:", error);

        let errorMessage = error.message || "Server error";
        let statusCode = 500;

        if (error.code === 'data_inspection_failed' || error.type === 'data_inspection_failed') {
            errorMessage = "内容审核未通过，请稍后重试或尝试修改问题";
            statusCode = 400;
        } else if (error.message?.includes('invalid input syntax for type bigint')) {
            errorMessage = "数据处理错误，请刷新页面后重试";
            statusCode = 400;
        }

        return Response.json(
            { error: errorMessage },
            { status: statusCode }
        );
    }
}