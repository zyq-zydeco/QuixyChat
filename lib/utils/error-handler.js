class FallbackManager {
    constructor() {
        this.fallbackLevels = [
            { level: 1, name: 'full_rag_agent', description: 'RAG + Agent完整流程' },
            { level: 2, name: 'rag_only', description: '仅使用RAG检索增强' },
            { level: 3, name: 'model_only', description: '纯模型回答' },
            { level: 4, name: 'safe_mode', description: '安全模式-返回错误提示' }
        ];
    }

    getFallback(level) {
        return this.fallbackLevels.find(f => f.level === level) || this.fallbackLevels[0];
    }

    async executeWithFallback(asyncFn, options = {}) {
        const { maxLevel = 4, onFallback = null } = options;
        let lastError = null;

        for (let level = 1; level <= maxLevel; level++) {
            try {
                const result = await asyncFn(level);
                return { success: true, result, level };
            } catch (error) {
                lastError = error;
                console.warn(`Level ${level} failed:`, error.message);

                if (onFallback) {
                    onFallback(level, error);
                }

                if (level >= maxLevel) {
                    break;
                }
            }
        }

        return {
            success: false,
            error: lastError,
            message: this.getSafeErrorMessage(lastError)
        };
    }

    getSafeErrorMessage(error) {
        const errorMsg = String(error?.message || '');
        
        if (errorMsg.includes('network') || errorMsg.includes('fetch')) {
            return '网络连接出现问题，请检查您的网络连接后重试。';
        }
        
        if (errorMsg.includes('timeout')) {
            return '请求超时，请稍后重试。';
        }
        
        if (errorMsg.includes('rate limit') || errorMsg.includes('限流')) {
            return '服务繁忙，请稍后再试。';
        }

        return '服务暂时不可用，请稍后重试。';
    }
}

class ErrorHandler {
    constructor() {
        this.errorTypes = {
            NETWORK_ERROR: { retryable: true, maxRetries: 3 },
            TIMEOUT_ERROR: { retryable: true, maxRetries: 2 },
            AUTH_ERROR: { retryable: false, maxRetries: 0 },
            RATE_LIMIT_ERROR: { retryable: true, maxRetries: 5 },
            VALIDATION_ERROR: { retryable: false, maxRetries: 0 },
            UNKNOWN_ERROR: { retryable: true, maxRetries: 1 }
        };
    }

    classifyError(error) {
        const errorMsg = String(error?.message || '').toLowerCase();
        const errorName = String(error?.name || '').toLowerCase();

        if (errorMsg.includes('network') || errorMsg.includes('fetch') || errorMsg.includes('enotfound')) {
            return 'NETWORK_ERROR';
        }
        
        if (errorMsg.includes('timeout') || errorName.includes('timeout')) {
            return 'TIMEOUT_ERROR';
        }
        
        if (errorMsg.includes('auth') || errorMsg.includes('session') || errorMsg.includes('token')) {
            return 'AUTH_ERROR';
        }
        
        if (errorMsg.includes('rate limit') || errorMsg.includes('429') || errorMsg.includes('限流')) {
            return 'RATE_LIMIT_ERROR';
        }

        if (errorMsg.includes('validation') || errorMsg.includes('invalid')) {
            return 'VALIDATION_ERROR';
        }

        return 'UNKNOWN_ERROR';
    }

    shouldRetry(error) {
        const type = this.classifyError(error);
        const config = this.errorTypes[type] || this.errorTypes.UNKNOWN_ERROR;
        return config.retryable;
    }

    getRetryDelay(error, attempt = 1) {
        const baseDelay = 1000;
        const type = this.classifyError(error);

        if (type === 'RATE_LIMIT_ERROR') {
            return Math.min(baseDelay * Math.pow(2, attempt) * 10, 30000);
        }

        return Math.min(baseDelay * Math.pow(2, attempt), 10000);
    }

    async withRetry(asyncFn, options = {}) {
        const { maxRetries = 3, onRetry = null } = options;
        let lastError = null;

        for (let attempt = 0; attempt <= maxRetries; attempt++) {
            try {
                return await asyncFn();
            } catch (error) {
                lastError = error;

                if (!this.shouldRetry(error) || attempt >= maxRetries) {
                    throw error;
                }

                const delay = this.getRetryDelay(error, attempt);
                
                if (onRetry) {
                    onRetry(attempt + 1, delay, error);
                }

                await this.sleep(delay);
            }
        }

        throw lastError;
    }

    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    handleError(error, context = {}) {
        const type = this.classifyError(error);
        const config = this.errorTypes[type] || this.errorTypes.UNKNOWN_ERROR;

        return {
            type,
            retryable: config.retryable,
            message: error?.message || 'Unknown error',
            context,
            timestamp: new Date().toISOString()
        };
    }
}

class CircuitBreaker {
    constructor(options = {}) {
        this.failureThreshold = options.failureThreshold || 5;
        this.resetTimeout = options.resetTimeout || 60000;
        this.failures = 0;
        this.lastFailureTime = null;
        this.state = 'CLOSED';
    }

    async execute(asyncFn) {
        if (this.state === 'OPEN') {
            if (Date.now() - this.lastFailureTime > this.resetTimeout) {
                this.state = 'HALF_OPEN';
            } else {
                throw new Error('Circuit breaker is OPEN');
            }
        }

        try {
            const result = await asyncFn();
            this.onSuccess();
            return result;
        } catch (error) {
            this.onFailure();
            throw error;
        }
    }

    onSuccess() {
        this.failures = 0;
        this.state = 'CLOSED';
    }

    onFailure() {
        this.failures++;
        this.lastFailureTime = Date.now();

        if (this.failures >= this.failureThreshold) {
            this.state = 'OPEN';
        }
    }

    getState() {
        return {
            state: this.state,
            failures: this.failures,
            lastFailure: this.lastFailureTime
        };
    }
}

module.exports = {
    FallbackManager,
    ErrorHandler,
    CircuitBreaker
};