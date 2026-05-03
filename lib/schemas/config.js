const { z } = require('zod');

const SearchConfigSchema = z.object({
    timeoutMs: z.number().default(8000),
    pageFetchTimeoutMs: z.number().default(12000),
    maxHistoryMessages: z.number().default(12),
    cacheTtlMs: z.number().default(5 * 60 * 1000),
    maxSearchResults: z.number().default(6),
    maxContextLength: z.number().default(6000)
});

const ModelConfigSchema = z.object({
    textModel: z.string().default('qwen-plus'),
    visionModel: z.string().default('qwen-vl-max'),
    temperature: z.number().min(0).max(2).default(0.1)
});

const AppConfigSchema = z.object({
    search: SearchConfigSchema,
    model: ModelConfigSchema,
    supportedLanguages: z.array(z.enum(['zh', 'en'])).default(['zh', 'en']),
    maxFileSize: z.number().default(10 * 1024 * 1024),
    maxImages: z.number().default(5),
    maxFiles: z.number().default(5)
});

const defaultSearchConfig = {
    timeoutMs: 8000,
    pageFetchTimeoutMs: 12000,
    maxHistoryMessages: 12,
    cacheTtlMs: 5 * 60 * 1000,
    maxSearchResults: 6,
    maxContextLength: 6000
};

const defaultModelConfig = {
    textModel: 'qwen-plus',
    visionModel: 'qwen-vl-max',
    temperature: 0.1
};

const defaultConfig = {
    search: defaultSearchConfig,
    model: defaultModelConfig,
    supportedLanguages: ['zh', 'en'],
    maxFileSize: 10 * 1024 * 1024,
    maxImages: 5,
    maxFiles: 5
};

function getSearchConfig() {
    return {
        timeoutMs: parseInt(process.env.SEARCH_TIMEOUT_MS) || defaultSearchConfig.timeoutMs,
        pageFetchTimeoutMs: parseInt(process.env.PAGE_FETCH_TIMEOUT_MS) || defaultSearchConfig.pageFetchTimeoutMs,
        maxHistoryMessages: parseInt(process.env.MAX_HISTORY_MESSAGES) || defaultSearchConfig.maxHistoryMessages,
        cacheTtlMs: parseInt(process.env.SEARCH_CACHE_TTL_MS) || defaultSearchConfig.cacheTtlMs,
        maxSearchResults: parseInt(process.env.MAX_SEARCH_RESULTS) || defaultSearchConfig.maxSearchResults,
        maxContextLength: parseInt(process.env.MAX_CONTEXT_LENGTH) || defaultSearchConfig.maxContextLength
    };
}

function getModelConfig() {
    return {
        textModel: process.env.QWEN_MODEL || defaultModelConfig.textModel,
        visionModel: process.env.QWEN_VL_MODEL || defaultModelConfig.visionModel,
        temperature: parseFloat(process.env.MODEL_TEMPERATURE) || defaultModelConfig.temperature
    };
}

module.exports = {
    SearchConfigSchema,
    ModelConfigSchema,
    AppConfigSchema,
    defaultConfig,
    getSearchConfig,
    getModelConfig
};