const { z } = require('zod');

const FileInfoSchema = z.object({
    name: z.string().default('unknown'),
    type: z.string().default('unknown'),
    size: z.number().default(0),
    content: z.string().optional().default(''),
    isImage: z.boolean().default(false)
});

const MessageSchema = z.object({
    role: z.enum(['user', 'assistant', 'system']),
    content: z.union([z.string(), z.array(z.any())]).optional(),
    fileName: z.string().optional(),
    fileType: z.string().optional(),
    fileSize: z.number().optional(),
    files: z.array(FileInfoSchema).optional()
});

const QueryRequestSchema = z.object({
    messages: z.array(MessageSchema).min(1, 'Messages array cannot be empty'),
    lang: z.enum(['zh', 'en']).default('zh')
});

function validateQueryRequest(data) {
    try {
        return {
            success: true,
            data: QueryRequestSchema.parse(data)
        };
    } catch (error) {
        return {
            success: false,
            error: error.errors || error.message
        };
    }
}

module.exports = {
    FileInfoSchema,
    MessageSchema,
    QueryRequestSchema,
    validateQueryRequest
};