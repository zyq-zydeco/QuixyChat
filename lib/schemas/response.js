const { z } = require('zod');

const SourceSchema = z.object({
    title: z.string(),
    url: z.string(),
    trusted: z.boolean().default(false)
});

const ResponseMetadataSchema = z.object({
    usedWebSearch: z.boolean(),
    needSearch: z.boolean(),
    intent: z.string().optional(),
    answerStrategy: z.string().optional(),
    date: z.string().optional(),
    limitedByEvidence: z.boolean().optional(),
    structuredExtraction: z.boolean().optional(),
    comparisonMode: z.boolean().optional()
});

const APIResponseSchema = z.object({
    result: z.string().optional(),
    error: z.string().optional(),
    sources: z.array(SourceSchema).optional(),
    meta: ResponseMetadataSchema.optional()
});

function createSuccessResponse(data) {
    return APIResponseSchema.parse(data);
}

function createErrorResponse(message, meta = {}) {
    return {
        error: message,
        ...meta
    };
}

module.exports = {
    SourceSchema,
    ResponseMetadataSchema,
    APIResponseSchema,
    createSuccessResponse,
    createErrorResponse
};