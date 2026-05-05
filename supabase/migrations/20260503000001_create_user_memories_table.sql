-- 创建用户记忆表
CREATE TABLE IF NOT EXISTS user_memories (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID NOT NULL,
    session_id TEXT NOT NULL,
    memory_data JSONB NOT NULL DEFAULT '{}',
    summary TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, session_id)
);

-- 创建索引
CREATE INDEX IF NOT EXISTS idx_user_memories_user_id ON user_memories(user_id);
CREATE INDEX IF NOT EXISTS idx_user_memories_session_id ON user_memories(session_id);
CREATE INDEX IF NOT EXISTS idx_user_memories_updated_at ON user_memories(updated_at DESC);

-- 添加注释
COMMENT ON TABLE user_memories IS '用户对话记忆存储表';
COMMENT ON COLUMN user_memories.user_id IS '用户ID';
COMMENT ON COLUMN user_memories.session_id IS '对话会话ID';
COMMENT ON COLUMN user_memories.memory_data IS '记忆数据（包含消息、摘要等）';
COMMENT ON COLUMN user_memories.summary IS '对话摘要';

-- Row Level Security
ALTER TABLE user_memories ENABLE ROW LEVEL SECURITY;

-- 创建策略：用户只能访问自己的记忆
CREATE POLICY "Users can only access their own memories" ON user_memories
    FOR ALL
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- 创建策略：用户可以查看所有会话的记忆（用于跨会话共享）
CREATE POLICY "Users can view their own memories across sessions" ON user_memories
    FOR SELECT
    USING (auth.uid() = user_id);

-- 创建策略：用户可以插入自己的记忆
CREATE POLICY "Users can insert their own memories" ON user_memories
    FOR INSERT
    WITH CHECK (auth.uid() = user_id);

-- 创建策略：用户可以更新自己的记忆
CREATE POLICY "Users can update their own memories" ON user_memories
    FOR UPDATE
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- 创建策略：用户可以删除自己的记忆
CREATE POLICY "Users can delete their own memories" ON user_memories
    FOR DELETE
    USING (auth.uid() = user_id);