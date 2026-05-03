class AgentExecutor {
    constructor(tools = [], maxIterations = 5) {
        this.tools = tools;
        this.maxIterations = maxIterations;
    }

    async execute(task, context = {}) {
        let iteration = 0;
        let currentTask = task;
        let history = [];

        while (iteration < this.maxIterations) {
            iteration++;
            
            try {
                const result = await this.planAndExecute(currentTask, context, history);
                
                if (result.done) {
                    return result;
                }
                
                history.push({
                    iteration,
                    task: currentTask,
                    result: result
                });
                
                currentTask = result.nextTask || this.summarizeRemaining(result);
            } catch (error) {
                console.error(`Agent iteration ${iteration} failed:`, error);
                if (iteration >= this.maxIterations) {
                    return { done: true, output: `执行失败: ${error.message}`, error: true };
                }
            }
        }

        return { done: true, output: "任务执行超时", error: true };
    }

    async planAndExecute(task, context, history) {
        const taskLower = task.toLowerCase();
        
        if (taskLower.includes("搜索") || taskLower.includes("search")) {
            return await this.executeSearch(task, context);
        }
        
        if (taskLower.includes("文件") || taskLower.includes("分析") || taskLower.includes("image")) {
            return await this.executeAnalysis(task, context);
        }
        
        if (taskLower.includes("代码") || taskLower.includes("code") || taskLower.includes("bug")) {
            return await this.executeCode(task, context);
        }

        return { done: true, output: task, needsMoreContext: true };
    }

    async executeSearch(task, context) {
        const { performWebSearch } = require('./search-tools');
        
        try {
            const results = await performWebSearch(task);
            return {
                done: true,
                output: `搜索完成，找到 ${results.length} 条结果`,
                results,
                nextTask: null
            };
        } catch (error) {
            return { done: true, output: `搜索失败: ${error.message}`, error: true };
        }
    }

    async executeAnalysis(task, context) {
        const { detectImage } = require('../aliyun-vision');
        
        if (context.imageData) {
            try {
                const result = await detectImage(context.imageData);
                return {
                    done: true,
                    output: "图片分析完成",
                    analysis: result,
                    nextTask: null
                };
            } catch (error) {
                return { done: true, output: `图片分析失败: ${error.message}`, error: true };
            }
        }
        
        return { done: true, output: task, needsMoreContext: true };
    }

    async executeCode(task, context) {
        return {
            done: true,
            output: task,
            nextTask: null,
            requiresCodeMode: true
        };
    }

    summarizeRemaining(result) {
        return `总结并回答: ${result.output}`;
    }
}

class TaskPlanner {
    constructor() {
        this.taskTypes = {
            search: ["搜索", "查找", "查询", "search", "find"],
            analysis: ["分析", "识别", "检测", "analyze", "recognize", "detect"],
            code: ["代码", "编程", "bug", "code", "program"],
            writing: ["写", "创作", "生成", "write", "create", "generate"],
            comparison: ["对比", "比较", "vs", "compare"],
            summary: ["总结", "摘要", "概括", "summarize", "summary"]
        };
    }

    decomposeTask(userQuery) {
        const tasks = [];
        const queryLower = userQuery.toLowerCase();
        
        if (this.containsAny(queryLower, this.taskTypes.search)) {
            tasks.push({ type: "search", query: this.extractQuery(userQuery, this.taskTypes.search) });
        }
        
        if (this.containsAny(queryLower, this.taskTypes.analysis)) {
            tasks.push({ type: "analysis", query: this.extractQuery(userQuery, this.taskTypes.analysis) });
        }
        
        if (this.containsAny(queryLower, this.taskTypes.code)) {
            tasks.push({ type: "code", query: this.extractQuery(userQuery, this.taskTypes.code) });
        }
        
        if (this.containsAny(queryLower, this.taskTypes.comparison)) {
            tasks.push({ type: "comparison", query: userQuery });
        }

        if (tasks.length === 0) {
            tasks.push({ type: "general", query: userQuery });
        }

        return tasks;
    }

    containsAny(text, keywords) {
        return keywords.some(keyword => text.includes(keyword.toLowerCase()));
    }

    extractQuery(text, keywords) {
        let query = text;
        for (const keyword of keywords) {
            query = query.replace(new RegExp(keyword, 'gi'), '').trim();
        }
        return query || text;
    }
}

class ToolRegistry {
    constructor() {
        this.tools = new Map();
        this.registerDefaultTools();
    }

    registerDefaultTools() {
        this.tools.set('web_search', {
            name: 'web_search',
            description: '搜索互联网获取最新信息',
            parameters: { query: 'string' },
            handler: null
        });

        this.tools.set('image_analysis', {
            name: 'image_analysis',
            description: '分析图片内容',
            parameters: { imageData: 'string' },
            handler: null
        });

        this.tools.set('file_reader', {
            name: 'file_reader',
            description: '读取和分析文件内容',
            parameters: { fileData: 'string', fileType: 'string' },
            handler: null
        });

        this.tools.set('calculator', {
            name: 'calculator',
            description: '执行数学计算',
            parameters: { expression: 'string' },
            handler: null
        });
    }

    register(name, tool) {
        this.tools.set(name, tool);
    }

    get(name) {
        return this.tools.get(name);
    }

    listTools() {
        return Array.from(this.tools.values());
    }
}

module.exports = {
    AgentExecutor,
    TaskPlanner,
    ToolRegistry
};