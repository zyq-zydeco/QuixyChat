class TokenCounter {
    constructor() {
        this.encodingModel = 'cl100k_base';
    }

    countTokens(text) {
        if (!text || typeof text !== 'string') return 0;
        
        const chineseChars = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
        const englishWords = (text.match(/[a-zA-Z]+/g) || []).length;
        const specialChars = (text.match(/[^\s\u4e00-\u9fa5a-zA-Z]/g) || []).length;
        
        return Math.ceil(chineseChars * 1.5 + englishWords * 0.25 + specialChars * 0.5);
    }

    countMessagesTokens(messages) {
        if (!Array.isArray(messages)) return 0;
        
        let totalTokens = 0;
        for (const msg of messages) {
            const roleTokens = 4;
            const contentTokens = this.countTokens(String(msg.content || ''));
            totalTokens += roleTokens + contentTokens + 3;
        }
        
        return totalTokens;
    }
}

class MemoryCompression {
    constructor() {
        this.compressionStrategies = {
            'aggressive': this.aggressiveCompress.bind(this),
            'moderate': this.moderateCompress.bind(this),
            'smart': this.smartCompress.bind(this)
        };
    }

    aggressiveCompress(messages, targetRatio = 0.5) {
        if (!messages || messages.length === 0) return messages;
        
        const targetLength = Math.floor(messages.length * targetRatio);
        const preservedIndices = this.selectImportantMessages(messages, targetLength);
        
        const compressed = preservedIndices.map(index => messages[index]);
        
        const summary = this.generateSummary(messages, preservedIndices);
        
        if (compressed.length > 0 && summary) {
            compressed.unshift({
                role: 'system',
                content: `[早期对话摘要] ${summary}`,
                isCompressed: true
            });
        }
        
        return compressed;
    }

    moderateCompress(messages, targetRatio = 0.7) {
        if (!messages || messages.length === 0) return messages;
        
        const targetLength = Math.floor(messages.length * targetRatio);
        
        if (messages.length <= targetLength) {
            return messages;
        }
        
        const preservedIndices = this.selectImportantMessages(messages, targetLength);
        const compressed = preservedIndices.map(index => messages[index]);
        
        return compressed;
    }

    smartCompress(messages, options = {}) {
        const {
            maxTokens = 6000,
            preserveRecent = 5,
            maxMessages = 50
        } = options;

        if (!messages || messages.length === 0) return messages;

        const counter = new TokenCounter();
        let totalTokens = counter.countMessagesTokens(messages);

        if (totalTokens <= maxTokens && messages.length <= maxMessages) {
            return messages;
        }

        let compressedMessages = [...messages];
        const recentMessages = compressedMessages.splice(-preserveRecent);

        const targetMessages = maxMessages - preserveRecent;
        const importantIndices = this.selectImportantMessages(compressedMessages, targetMessages);
        compressedMessages = importantIndices.map(index => compressedMessages[index]);

        if (compressedMessages.length > 0) {
            const summary = this.summarizeOldMessages(
                compressedMessages.slice(0, -preserveRecent),
                recentMessages
            );
            
            if (summary) {
                compressedMessages = [
                    { role: 'system', content: `[早期对话摘要] ${summary}`, isCompressed: true },
                    ...compressedMessages.slice(-preserveRecent)
                ];
            } else {
                compressedMessages = [...compressedMessages, ...recentMessages];
            }
        } else {
            compressedMessages = recentMessages;
        }

        return compressedMessages;
    }

    selectImportantMessages(messages, targetCount) {
        if (messages.length <= targetCount) {
            return messages.map((_, i) => i);
        }

        const scores = messages.map((msg, index) => {
            let score = 0;
            
            if (msg.role === 'user') score += 2;
            if (msg.role === 'assistant') score += 1;
            
            const contentLength = String(msg.content || '').length;
            score += Math.log(contentLength + 1) * 0.5;
            
            const recency = index / messages.length;
            score += (1 - recency) * 3;
            
            if (msg.files) score += 2;
            
            return { index, score };
        });

        scores.sort((a, b) => b.score - a.score);
        
        const selected = scores.slice(0, targetCount);
        selected.sort((a, b) => a.index - b.index);
        
        return selected.map(item => item.index);
    }

    generateSummary(messages, preservedIndices) {
        if (messages.length === 0) return '';
        
        const preservedMessages = preservedIndices.map(i => messages[i]);
        const topics = this.extractTopics(preservedMessages);
        
        if (topics.length === 0) return '';
        
        return `讨论主题: ${topics.join(', ')}`;
    }

    extractTopics(messages) {
        const topics = new Set();
        
        for (const msg of messages) {
            const content = String(msg.content || '');
            
            const techMatch = content.match(/(?:React|Next\.js|Python|Java|JavaScript|AI|ML|LLM)/gi);
            if (techMatch) {
                techMatch.forEach(t => topics.add(t.toLowerCase()));
            }
            
            const projectMatch = content.match(/(?:项目|开发|实现|设计|系统)/g);
            if (projectMatch) {
                topics.add('项目开发');
            }
        }
        
        return Array.from(topics).slice(0, 5);
    }

    summarizeOldMessages(oldMessages, recentMessages) {
        if (oldMessages.length === 0) return '';
        
        const topics = this.extractTopics(oldMessages);
        const recentTopics = this.extractTopics(recentMessages);
        
        const allTopics = [...new Set([...topics, ...recentTopics])];
        
        if (allTopics.length === 0) return '';
        
        return `已完成讨论: ${allTopics.join(', ')}。继续深入探讨中。`;
    }

    compress(messages, strategy = 'smart', options = {}) {
        const compressFn = this.compressionStrategies[strategy] || this.compressionStrategies.smart;
        return compressFn(messages, options);
    }
}

class MemoryStorage {
    constructor(supabase) {
        this.supabase = supabase;
        this.cache = new Map();
    }

    async saveMemory(userId, sessionId, memory) {
        if (!userId || !sessionId) return false;
        
        try {
            const { error } = await this.supabase
                .from('user_memories')
                .upsert({
                    user_id: userId,
                    session_id: sessionId,
                    memory_data: memory,
                    updated_at: new Date().toISOString()
                }, {
                    onConflict: 'user_id,session_id'
                });
            
            if (error) {
                console.error('Failed to save memory:', error);
                return false;
            }
            
            this.cache.set(`${userId}:${sessionId}`, memory);
            
            return true;
        } catch (error) {
            console.error('Memory save error:', error);
            return false;
        }
    }

    async loadMemory(userId, sessionId) {
        if (!userId || !sessionId) return null;
        
        const cacheKey = `${userId}:${sessionId}`;
        if (this.cache.has(cacheKey)) {
            return this.cache.get(cacheKey);
        }
        
        try {
            const { data, error } = await this.supabase
                .from('user_memories')
                .select('memory_data')
                .eq('user_id', userId)
                .eq('session_id', sessionId)
                .single();
            
            if (error || !data) {
                return null;
            }
            
            this.cache.set(cacheKey, data.memory_data);
            
            return data.memory_data;
        } catch (error) {
            console.error('Memory load error:', error);
            return null;
        }
    }

    async loadAllUserMemories(userId) {
        if (!userId) return {};
        
        try {
            const { data, error } = await this.supabase
                .from('user_memories')
                .select('session_id, memory_data')
                .eq('user_id', userId);
            
            if (error) {
                console.error('Failed to load all memories:', error);
                return {};
            }
            
            const memories = {};
            for (const row of data || []) {
                memories[row.session_id] = row.memory_data;
                this.cache.set(`${userId}:${row.session_id}`, row.memory_data);
            }
            
            return memories;
        } catch (error) {
            console.error('Load all memories error:', error);
            return {};
        }
    }

    async saveUserMemory(userId, memory) {
        if (!userId || !memory) return false;
        
        try {
            const { error } = await this.supabase
                .from('user_global_memory')
                .upsert({
                    user_id: userId,
                    memory_data: memory,
                    updated_at: new Date().toISOString()
                }, {
                    onConflict: 'user_id'
                });
            
            if (error) {
                console.error('Failed to save user memory:', error);
                return false;
            }
            
            this.cache.set(`user:${userId}`, memory);
            
            return true;
        } catch (error) {
            console.error('User memory save error:', error);
            return false;
        }
    }

    async loadUserMemory(userId) {
        if (!userId) return null;
        
        const cacheKey = `user:${userId}`;
        if (this.cache.has(cacheKey)) {
            return this.cache.get(cacheKey);
        }
        
        try {
            const { data, error } = await this.supabase
                .from('user_global_memory')
                .select('memory_data')
                .eq('user_id', userId)
                .single();
            
            if (error || !data) {
                return null;
            }
            
            this.cache.set(cacheKey, data.memory_data);
            
            return data.memory_data;
        } catch (error) {
            console.error('User memory load error:', error);
            return null;
        }
    }

    async deleteMemory(userId, sessionId) {
        if (!userId || !sessionId) return false;
        
        try {
            const { error } = await this.supabase
                .from('user_memories')
                .delete()
                .eq('user_id', userId)
                .eq('session_id', sessionId);
            
            if (error) {
                console.error('Failed to delete memory:', error);
                return false;
            }
            
            this.cache.delete(`${userId}:${sessionId}`);
            
            return true;
        } catch (error) {
            console.error('Memory delete error:', error);
            return false;
        }
    }

    clearCache() {
        this.cache.clear();
    }
}

class MemoryManager {
    constructor(options = {}) {
        this.maxContextTokens = options.maxContextTokens || 6000;
        this.maxMessages = options.maxMessages || 50;
        this.compressionThreshold = options.compressionThreshold || 0.8;
        this.compressionStrategy = options.compressionStrategy || 'smart';
        this.enablePersistence = options.enablePersistence !== false;
        this.supabase = options.supabase || null;
        
        this.tokenCounter = new TokenCounter();
        this.compression = new MemoryCompression();
        this.storage = this.supabase ? new MemoryStorage(this.supabase) : null;
        
        this.currentMemory = null;
        this.userMemory = null;
        this.userId = null;
        this.sessionId = null;
    }

    setUserContext(userId, sessionId) {
        this.userId = userId;
        this.sessionId = sessionId;
    }

    async loadMemory() {
        if (!this.storage || !this.userId || !this.sessionId) {
            return null;
        }
        
        const memory = await this.storage.loadMemory(this.userId, this.sessionId);
        if (memory) {
            this.currentMemory = memory;
        }
        
        return this.currentMemory;
    }

    async loadUserMemory() {
        if (!this.storage || !this.userId) {
            return null;
        }
        
        const memory = await this.storage.loadUserMemory(this.userId);
        if (memory) {
            this.userMemory = memory;
        }
        
        return this.userMemory;
    }

    async saveUserMemory() {
        if (!this.storage || !this.userId || !this.userMemory) {
            return false;
        }
        
        return await this.storage.saveUserMemory(
            this.userId,
            this.userMemory
        );
    }

    extractUserPreferences(messages) {
        const preferences = {};
        
        for (const msg of messages) {
            const content = String(msg.content || '');
            
            const likesMatch = content.match(/我最喜欢的([^，。！？\n]+)/);
            if (likesMatch) {
                preferences['favorite_' + likesMatch[1].trim()] = likesMatch[1].trim();
            }
            
            const preferMatch = content.match(/我喜欢([^，。！？\n]+)/);
            if (preferMatch) {
                const key = 'like_' + preferMatch[1].trim().replace(/\s+/g, '_');
                preferences[key] = preferMatch[1].trim();
            }
            
            const nameMatch = content.match(/我叫([^，。！？\n]+)/);
            if (nameMatch) {
                preferences['name'] = nameMatch[1].trim();
            }
            
            const jobMatch = content.match(/我是([^，。！？\n]+)/);
            if (jobMatch) {
                preferences['identity'] = jobMatch[1].trim();
            }
        }
        
        return preferences;
    }

    updateUserMemory(messages) {
        if (!this.userMemory) {
            this.userMemory = {
                preferences: {},
                summary: '',
                lastUpdated: new Date().toISOString(),
                totalTokens: 0
            };
        }
        
        const newPreferences = this.extractUserPreferences(messages);
        this.userMemory.preferences = { ...this.userMemory.preferences, ...newPreferences };
        this.userMemory.lastUpdated = new Date().toISOString();
        
        const preferencesText = JSON.stringify(this.userMemory.preferences);
        this.userMemory.totalTokens = this.tokenCounter.countTokens(preferencesText);
        
        return this.userMemory;
    }

    getUserMemorySummary() {
        if (!this.userMemory || !this.userMemory.preferences) {
            return '';
        }
        
        const preferences = this.userMemory.preferences;
        const preferenceStrings = [];
        
        for (const [key, value] of Object.entries(preferences)) {
            if (key.startsWith('favorite_')) {
                preferenceStrings.push(`最喜欢${value}`);
            } else if (key.startsWith('like_')) {
                preferenceStrings.push(`喜欢${value}`);
            } else if (key === 'name') {
                preferenceStrings.push(`名字是${value}`);
            } else if (key === 'identity') {
                preferenceStrings.push(`身份是${value}`);
            }
        }
        
        if (preferenceStrings.length === 0) {
            return '';
        }
        
        return `用户信息：${preferenceStrings.join('；')}`;
    }

    async saveMemory() {
        if (!this.storage || !this.userId || !this.sessionId || !this.currentMemory) {
            return false;
        }
        
        return await this.storage.saveMemory(
            this.userId,
            this.sessionId,
            this.currentMemory
        );
    }

    initializeMemory(messages = []) {
        this.currentMemory = {
            messages: messages || [],
            summary: '',
            lastUpdated: new Date().toISOString(),
            compressionCount: 0,
            totalTokens: this.tokenCounter.countMessagesTokens(messages || [])
        };
        
        return this.currentMemory;
    }

    addMessage(message) {
        if (!this.currentMemory) {
            this.initializeMemory();
        }
        
        this.currentMemory.messages.push(message);
        this.currentMemory.lastUpdated = new Date().toISOString();
        this.currentMemory.totalTokens = this.tokenCounter.countMessagesTokens(
            this.currentMemory.messages
        );
        
        return this.checkAndCompress();
    }

    checkAndCompress() {
        const currentTokens = this.currentMemory.totalTokens;
        const currentMessages = this.currentMemory.messages.length;
        
        const tokenRatio = currentTokens / this.maxContextTokens;
        const messageRatio = currentMessages / this.maxMessages;
        
        if (tokenRatio >= this.compressionThreshold || messageRatio >= this.compressionThreshold) {
            return this.compress();
        }
        
        return {
            compressed: false,
            currentTokens,
            currentMessages,
            maxTokens: this.maxContextTokens,
            maxMessages: this.maxMessages
        };
    }

    compress(strategy = null) {
        if (!this.currentMemory || !this.currentMemory.messages.length) {
            return {
                compressed: false,
                reason: 'No memory to compress'
            };
        }
        
        const strategyToUse = strategy || this.compressionStrategy;
        
        const compressedMessages = this.compression.compress(
            this.currentMemory.messages,
            strategyToUse,
            {
                maxTokens: this.maxContextTokens,
                preserveRecent: 5,
                maxMessages: this.maxMessages
            }
        );
        
        this.currentMemory.messages = compressedMessages;
        this.currentMemory.compressionCount++;
        this.currentMemory.lastUpdated = new Date().toISOString();
        this.currentMemory.totalTokens = this.tokenCounter.countMessagesTokens(compressedMessages);
        
        return {
            compressed: true,
            originalLength: this.currentMemory.messages.length,
            compressedLength: compressedMessages.length,
            compressionRatio: (1 - compressedMessages.length / this.currentMemory.messages.length).toFixed(2),
            compressionCount: this.currentMemory.compressionCount
        };
    }

    getContext(messages, options = {}) {
        const {
            priorityMode = 'recent',
            includeSummary = true
        } = options;

        let contextMessages = [];
        
        if (includeSummary && this.currentMemory?.summary) {
            contextMessages.push({
                role: 'system',
                content: `[对话摘要] ${this.currentMemory.summary}`
            });
        }
        
        const priorityOrder = priorityMode === 'important' 
            ? this.compression.selectImportantMessages(
                messages, 
                Math.min(messages.length, this.maxMessages - contextMessages.length)
              )
            : messages.slice(-(this.maxMessages - contextMessages.length));
        
        contextMessages = [...contextMessages, ...priorityOrder];
        
        return contextMessages;
    }

    updateSummary(summary) {
        if (!this.currentMemory) return false;
        
        this.currentMemory.summary = summary;
        this.currentMemory.lastUpdated = new Date().toISOString();
        
        return true;
    }

    getMemoryStats() {
        if (!this.currentMemory) {
            return {
                initialized: false,
                currentTokens: 0,
                currentMessages: 0,
                maxTokens: this.maxContextTokens,
                maxMessages: this.maxMessages,
                usageRatio: 0,
                compressionCount: 0
            };
        }
        
        return {
            initialized: true,
            currentTokens: this.currentMemory.totalTokens,
            currentMessages: this.currentMemory.messages.length,
            maxTokens: this.maxContextTokens,
            maxMessages: this.maxMessages,
            usageRatio: (this.currentMemory.totalTokens / this.maxContextTokens).toFixed(2),
            compressionCount: this.currentMemory.compressionCount,
            lastUpdated: this.currentMemory.lastUpdated
        };
    }

    reset() {
        this.currentMemory = null;
    }

    clearCache() {
        if (this.storage) {
            this.storage.clearCache();
        }
    }
}

module.exports = {
    TokenCounter,
    MemoryCompression,
    MemoryStorage,
    MemoryManager
};