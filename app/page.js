"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { useRouter } from "next/navigation";
import { PLAN_LIMITS } from "../lib/plans";

export default function Home() {
  const [lang, setLang] = useState("en");
  const [input, setInput] = useState("");
  const [sessions, setSessions] = useState([]);
  const [currentId, setCurrentId] = useState(null);
  const currentSession = sessions.find((s) => s.id === currentId) || null;
  const messages = currentSession?.messages || [];
  const textareaRef = useRef(null);
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef(null);
  const messagesContainerRef = useRef(null);
  const [editingIndex, setEditingIndex] = useState(null);
  const [editingText, setEditingText] = useState("");
  const abortControllerRef = useRef(null);
  const [copiedIndex, setCopiedIndex] = useState(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showDeleteMenu, setShowDeleteMenu] = useState(null);
  const isGuest = !user;
  const [plan, setPlan] = useState("free");
  const [subscription, setSubscription] = useState(null);
  const router = useRouter();
  const [userMemory, setUserMemory] = useState({});
  const [sessionsLoaded, setSessionsLoaded] = useState(false);
  const isLoadingSessions = useRef(false);

  // 待发送的文件列表
  const [pendingFiles, setPendingFiles] = useState([]);
  const MAX_FILES = 5;
  const MAX_IMAGES = 5;

  const text = {
    en: {
      placeholder: "Write something... (e.g. write a self introduction)",
    },
    zh: {
      placeholder: "输入内容，例如：写一段自我介绍",
    },
  };

  const FRESHNESS_WARNING_ZH =
      "注意：当前回答未检索到可靠的实时搜索结果，因此信息可能不是最新。";
  const FRESHNESS_WARNING_EN =
      "Note: No reliable live search results were available for this answer, so it may not be fully up to date.";

  const getSafeMessageContent = (content) => {
    if (typeof content === "string") return content;
    if (content == null) return "";
    return String(content);
  };

  const splitFreshnessWarning = (content) => {
    const safeContent = getSafeMessageContent(content).trim();

    if (safeContent.startsWith(FRESHNESS_WARNING_ZH)) {
      return {
        warning: FRESHNESS_WARNING_ZH,
        body: safeContent.slice(FRESHNESS_WARNING_ZH.length).trimStart(),
      };
    }

    if (safeContent.startsWith(FRESHNESS_WARNING_EN)) {
      return {
        warning: FRESHNESS_WARNING_EN,
        body: safeContent.slice(FRESHNESS_WARNING_EN.length).trimStart(),
      };
    }

    return {
      warning: "",
      body: safeContent,
    };
  };

  const autoResizeTextarea = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 220)}px`;
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const getDefaultTitle = () => (lang === "en" ? "New Chat" : "新聊天");

  const buildSessionTitle = (messages) => {
    const firstUserMessage = messages.find((m) => m.role === "user")?.content?.trim();

    if (!firstUserMessage) return getDefaultTitle();

    const maxLength = 25;
    
    const title = generateSmartTitle(firstUserMessage);
    
    if (title.length > maxLength) {
      return title.slice(0, maxLength) + '...';
    }
    
    return title;
  };

  const generateSmartTitle = (content) => {
    if (!content || typeof content !== 'string') {
      return getDefaultTitle();
    }

    const trimmedContent = content.trim();
    
    const patterns = [
      { regex: /^(帮我|帮你|请帮我)\s*(写|创作|生成)(.*)$/, label: '写作任务' },
      { regex: /^(如何|怎样|怎么)(.*)$/, label: '问题解答' },
      { regex: /^(翻译|英译中|中译英|英文翻译)(.*)$/, label: '翻译任务' },
      { regex: /^(代码|编程|写代码|实现)(.*)$/, label: '代码生成' },
      { regex: /^(总结|概括|摘要)(.*)$/, label: '总结归纳' },
      { regex: /^(分析|解析)(.*)$/, label: '分析解读' },
      { regex: /^(修改|优化|改进)(.*)$/, label: '优化建议' },
      { regex: /^(推荐|推荐一下)(.*)$/, label: '推荐建议' },
      { regex: /^(评价|评论|点评)(.*)$/, label: '评价分析' },
      { regex: /^(计划|规划|安排)(.*)$/, label: '计划制定' },
      { regex: /^(设计|架构)(.*)$/, label: '设计方案' },
      { regex: /^(报告|报告撰写)(.*)$/, label: '报告撰写' },
      { regex: /^(简历|简历修改)(.*)$/, label: '简历优化' },
      { regex: /^(论文|论文修改)(.*)$/, label: '论文修改' },
      { regex: /^(聊天|闲聊|随便聊聊)(.*)$/, label: '闲聊对话' },
      { regex: /^(F1|赛车|车手)(.*)$/, label: 'F1赛车讨论' },
      { regex: /^(价格|行情|金价|股票)(.*)$/, label: '行情查询' },
    ];

    for (const { regex, label } of patterns) {
      if (regex.test(trimmedContent)) {
        return label;
      }
    }

    const extractKeyword = (text) => {
      const keywords = text.match(/(什么是|什么|谁是|谁|为什么|何时|哪里|哪个|哪种)/);
      if (keywords) {
        const match = text.match(/(什么是|什么|谁是|谁|为什么|何时|哪里|哪个|哪种)\s*([^，。！？\s]+)/);
        if (match && match[2]) {
          return match[2];
        }
      }
      return null;
    };

    const keyword = extractKeyword(trimmedContent);
    if (keyword) {
      return `关于${keyword}`;
    }

    if (trimmedContent.length <= 25) {
      return trimmedContent;
    }

    const sentences = trimmedContent.split(/[，。！？]/);
    if (sentences.length > 0 && sentences[0].trim().length > 0) {
      return sentences[0].trim();
    }

    return trimmedContent.slice(0, 25);
  };

  const extractUserPreferences = (messages) => {
    const preferences = {};
    
    for (const msg of messages || []) {
      const content = String(msg.content || '');
      
      const likesMatch = content.match(/我最喜欢的([^，。！？\n]+)/);
      if (likesMatch) {
        const key = 'favorite_' + likesMatch[1].trim();
        preferences[key] = likesMatch[1].trim();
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
      
      const jobMatch = content.match(/我是([^，。！？\n]+)(?:学生|工程师|医生|老师|设计师|程序员|开发|工作)/);
      if (jobMatch) {
        preferences['identity'] = jobMatch[1].trim();
      }
      
      const locationMatch = content.match(/我在([^，。！？\n]+)(?:上学|工作|住|生活)/);
      if (locationMatch) {
        preferences['location'] = locationMatch[1].trim();
      }
    }
    
    return preferences;
  };

  const updateUserMemory = (newPreferences) => {
    setUserMemory((prev) => {
      const updated = { ...prev, ...newPreferences };
      
      if (user) {
        localStorage.setItem(`quixy_user_memory_${user.id}`, JSON.stringify(updated));
      }
      
      return updated;
    });
  };

  const loadUserMemoryFromStorage = (userId) => {
    try {
      const stored = localStorage.getItem(`quixy_user_memory_${userId}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        setUserMemory(parsed);
        return parsed;
      }
    } catch (e) {
      console.error("Failed to load user memory:", e);
    }
    return {};
  };

  const getUserMemorySummary = () => {
    const entries = Object.entries(userMemory);
    if (entries.length === 0) return '';
    
    const preferenceStrings = [];
    for (const [key, value] of entries) {
      if (key.startsWith('favorite_')) {
        preferenceStrings.push(`最喜欢${value}`);
      } else if (key.startsWith('like_')) {
        preferenceStrings.push(`喜欢${value}`);
      } else if (key === 'name') {
        preferenceStrings.push(`名字是${value}`);
      } else if (key === 'identity') {
        preferenceStrings.push(`身份是${value}`);
      } else if (key === 'location') {
        preferenceStrings.push(`在${value}`);
      }
    }
    
    if (preferenceStrings.length === 0) return '';
    return `用户信息：${preferenceStrings.join('；')}`;
  };

  const scrollToSource = (index) => {
    const el = document.getElementById(`source-card-${index}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  const CodeBlock = ({ inline, className, children, ...props }) => {
    const [copied, setCopied] = useState(false);

    const code = String(children).replace(/\n$/, "");
    const language = className?.replace("language-", "") || "";

    if (inline) {
      return (
          <code className="bg-gray-200 px-1 py-0.5 rounded" {...props}>
            {children}
          </code>
      );
    }

    const handleCopy = async () => {
      try {
        await navigator.clipboard.writeText(code);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      } catch (error) {
        console.error("Copy failed:", error);
      }
    };

    return (
        <div className="relative my-3">
          <div className="flex items-center justify-between bg-gray-800 text-white px-3 py-2 rounded-t-lg text-sm">
            <span>{language || "code"}</span>
            <button
                onClick={handleCopy}
                className="bg-gray-700 hover:bg-gray-600 px-2 py-1 rounded transition"
            >
              {copied ? (lang === "en" ? "Copied" : "已复制") : (lang === "en" ? "Copy" : "复制")}
            </button>
          </div>

          <pre className="bg-gray-900 text-gray-100 p-4 rounded-b-lg overflow-x-auto">
          <code {...props}>{code}</code>
        </pre>
        </div>
    );
  };

  const deleteSession = async (id) => {
    console.log(`[deleteSession] Starting delete for id: ${id}, type: ${typeof id}`);
    setShowDeleteMenu(null);
    
    setSessions((prev) => {
      const updated = prev.filter((s) => s.id !== id);
      if (id === currentId) {
        setCurrentId(updated.length > 0 ? updated[0].id : null);
      }
      return updated;
    });
    
    if (user && typeof id !== 'undefined' && id !== null) {
      console.log(`[deleteSession] Calling deleteCloudSession with id: ${id}`);
      await deleteCloudSession(id);
    }
  };

  const handleStopGenerating = () => {
    if (!abortControllerRef.current) return;

    abortControllerRef.current.abort();
    abortControllerRef.current = null;
    setIsLoading(false);
  };

  const handleFileUpload = (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;

    const newFiles = [];
    let currentImageCount = pendingFiles.filter(f => f.type.startsWith('image/')).length;
    let currentNonImageCount = pendingFiles.filter(f => !f.type.startsWith('image/')).length;

    files.forEach((file) => {
      // 检查文件类型和数量限制
      const isImage = file.type.startsWith('image/');
      if (isImage) {
        if (currentImageCount >= MAX_IMAGES) {
          alert(lang === "en" ? "Maximum 5 images allowed" : "最多允许上传5张图片");
          return;
        }
        currentImageCount++;
      } else {
        if (currentNonImageCount >= MAX_FILES) {
          alert(lang === "en" ? "Maximum 5 files allowed" : "最多允许上传5个文件");
          return;
        }
        currentNonImageCount++;
      }

      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = event.target.result;
        const pendingFile = {
          id: `file-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          name: file.name,
          type: file.type,
          size: file.size,
          content: base64,
          isImage: isImage
        };

        setPendingFiles((prev) => [...prev, pendingFile]);
      };
      reader.readAsDataURL(file);
    });

    // 重置文件输入
    e.target.value = '';
  };

  const removePendingFile = (fileId) => {
    setPendingFiles((prev) => prev.filter(f => f.id !== fileId));
  };

  const handleStartEditMessage = (index, content) => {
    if (isLoading) return;
    setEditingIndex(index);
    setEditingText(content);
  };

  const handleCancelEditMessage = () => {
    setEditingIndex(null);
    setEditingText("");
  };

  const handleSaveEditMessage = async (index) => {
    if (isLoading || editingIndex === null) return;

    const trimmedText = editingText.trim();
    if (!trimmedText || !currentSession) return;

    const nextMessages = currentSession.messages
        .slice(0, index + 1)
        .map((msg, i) =>
            i === index
                ? {
                  ...msg,
                  content: trimmedText,
                }
                : msg
        );

    setEditingIndex(null);
    setEditingText("");

    setIsLoading(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    updateSessionById(currentSession.id, nextMessages);
    
    if (user) {
      await replaceCloudMessages(currentSession.id, nextMessages);
      await updateCloudSession(currentSession.id, nextMessages);
    }

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: nextMessages,
          lang,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`HTTP error! status: ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let aiMessageContent = "";
      let sources = [];

      const aiMessagePlaceholder = {
        role: "assistant",
        content: "",
        sources: [],
      };
      let currentMessages = [...nextMessages, aiMessagePlaceholder];
      updateSessionById(currentSession.id, currentMessages);

      let isStreamDone = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");

        for (const line of lines) {
          const trimmedLine = line.trim();
          if (trimmedLine.startsWith("data: ")) {
            const dataStr = trimmedLine.slice(6);
            if (dataStr === "[DONE]") {
              isStreamDone = true;
              break;
            }

            try {
              const data = JSON.parse(dataStr);
              if (data.content) {
                aiMessageContent += data.content;
                aiMessagePlaceholder.content = aiMessageContent;
                updateSessionById(currentSession.id, [...nextMessages, aiMessagePlaceholder]);
              }
              if (data.done) {
                sources = data.sources || [];
                isStreamDone = true;
              }
              if (data.error) {
                aiMessageContent = data.error;
                aiMessagePlaceholder.content = aiMessageContent;
                updateSessionById(currentSession.id, [...nextMessages, aiMessagePlaceholder]);
                isStreamDone = true;
              }
            } catch (e) {
              console.error("Error parsing stream data:", e);
            }
          }
        }

        if (isStreamDone) break;
      }

      const aiMessage = {
        role: "assistant",
        content: aiMessageContent || (lang === "en" ? "No response" : "无响应"),
        sources: sources,
      };

      const finalMessages = [...nextMessages, aiMessage];
      updateSessionById(currentSession.id, finalMessages);
      
      if (user) {
        await replaceCloudMessages(currentSession.id, finalMessages);
        await updateCloudSession(currentSession.id, finalMessages);
      }
    } catch (error) {
      if (error.name === "AbortError") {
        return;
      }

      const errorMessage = {
        role: "assistant",
        content: lang === "en" ? "Error occurred." : "发生错误。",
      };

      const finalMessages = [...nextMessages, errorMessage];
      updateSessionById(currentSession.id, finalMessages);
      
      if (user) {
        await replaceCloudMessages(currentSession.id, finalMessages);
        await updateCloudSession(currentSession.id, finalMessages);
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsLoading(false);
    }
  };

  const replaceCloudMessages = async (sessionId, messages) => {
    const { error: deleteError } = await supabase
        .from("chat_messages")
        .delete()
        .eq("session_id", sessionId);

    if (deleteError) {
      console.error("DELETE ERROR:", deleteError);
      return false;
    }

    const rows = messages.map((msg, index) => ({
      session_id: sessionId,
      user_id: user.id,
      role: msg.role,
      content: msg.content,
      sources: msg.sources || [],
      sort_order: index,
    }));

    const { error: insertError } = await supabase
        .from("chat_messages")
        .insert(rows)
        .select();

    if (insertError) {
      console.error("INSERT ERROR FULL:", JSON.stringify(insertError, null, 2));
      return false;
    }

    return true;
  };

  const formatDateTime = (isoString) => {
    const date = new Date(isoString);

    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    const seconds = String(date.getSeconds()).padStart(2, "0");

    return `${month}/${day} ${hours}:${minutes}:${seconds}`;
  };

  const createNewChat = () => {
    if (!user) {
      const newGuestSession = {
        id: `guest-${Date.now()}`,
        title: lang === "en" ? "New Chat" : "新聊天",
        messages: [],
        updatedAt: new Date().toISOString(),
      };
      setSessions((prev) => [newGuestSession, ...prev]);
      setCurrentId(newGuestSession.id);
      return;
    }

    const newSession = {
      id: `temp-${Date.now()}`,
      title: lang === "en" ? "New Chat" : "新聊天",
      messages: [],
      updatedAt: new Date().toISOString(),
    };

    setSessions((prev) => [newSession, ...prev]);
    setCurrentId(newSession.id);

    createCloudSession(newSession.title).then((row) => {
      if (row) {
        setSessions((prev) =>
          prev.map((s) => (s.id === newSession.id ? { ...s, id: row.id } : s))
        );
        setCurrentId(row.id);
      }
    });
  };

  useEffect(() => {
    const savedLang = localStorage.getItem("quixy_lang");
    if (savedLang) {
      setLang(savedLang);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem("quixy_lang", lang);
  }, [lang]);

  useEffect(() => {
    const syncUser = async () => {
      try {
        const { data, error } = await supabase.auth.getUser();

        if (error) {
          // 处理认证错误，包括会话缺失和刷新令牌错误
          const errorMsg = String(error.message || "");
          
          // 锁竞争错误，跳过处理，保持当前状态
          if (errorMsg.includes('Lock') || errorMsg.includes('lock')) {
            return;
          }
          
          // 网络错误（Failed to fetch），跳过处理，避免大量报错
          if (errorMsg.includes('Failed to fetch') || error.name === 'AuthRetryableFetchError') {
            return;
          }
          
          // 会话缺失错误，设置用户为null但不报错
          if (errorMsg.includes('AuthSessionMissingError') || errorMsg.includes('session missing')) {
            setUser(null);
            setPlan("free");
            setSubscription(null);
            return;
          }
          
          // 只在开发模式下显示其他认证错误
          if (process.env.NODE_ENV === 'development') {
            console.error("Auth error:", error);
          }
          
          // 清除存储的会话
          localStorage.removeItem('sb-ctovcwzhakezpogbhyym-auth-token');
          // 登出
          await supabase.auth.signOut();
          setUser(null);
          setPlan("free");
          setSubscription(null);
        } else {
          const userData = data.user;
          setUser(userData || null);
          
          // Get user subscription
          if (userData) {
            try {
              const { data: subs, error: subsError } = await supabase
                .from("subscriptions")
                .select("*")
                .eq("user_id", userData.id)
                .eq("status", "active")
                .single();
            
              if (!subsError) {
                setSubscription(subs);
                setPlan(subs.plan);
              } else {
                setPlan("free");
                setSubscription(null);
              }
            } catch (subsErr) {
              // 订阅查询失败，不影响主流程
              setPlan("free");
              setSubscription(null);
            }
          }
        }
      } catch (err) {
        // 捕获所有异常，避免未处理的Promise rejection
        const errMsg = String(err.message || "");
        
        // 锁竞争错误，跳过处理，保持当前状态
        if (errMsg.includes('Lock') || errMsg.includes('lock')) {
          return;
        }
        
        // 网络错误，跳过处理
        if (errMsg.includes('Failed to fetch') || err.name === 'AuthRetryableFetchError') {
          return;
        }
        
        // 只在开发模式下显示其他错误
        if (process.env.NODE_ENV === 'development') {
          console.error("Sync user error:", err);
        }
        
        // 其他错误，设置用户为null
        setUser(null);
        setPlan("free");
        setSubscription(null);
      }
    };

    syncUser().catch(() => {
      // 忽略所有catch错误，避免在控制台显示未处理的Promise rejection
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null);
      if (!session?.user) {
        setPlan("free");
        setSubscription(null);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) {
      setSessions((prev) => {
        const hasGuestSession = prev.some((s) => s.id === "guest");
        if (hasGuestSession) return prev;

        return [
          {
            id: "guest",
            title: lang === "en" ? "Guest Chat" : "游客对话",
            messages: [],
            updatedAt: new Date().toISOString(),
          },
        ];
      });

      setCurrentId((prev) => prev || "guest");
      return;
    }

    loadCloudSessions(user.id).catch(console.error);
    loadUserMemoryFromStorage(user.id);
  }, [user, lang]);

  useEffect(() => {
    autoResizeTextarea();
  }, [input]);

  useEffect(() => {
    scrollToBottom();
  }, [sessions, currentId, isLoading]);

  useEffect(() => {
    setEditingIndex(null);
    setEditingText("");
  }, [currentId]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (showDeleteMenu !== null) {
        setShowDeleteMenu(null);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showDeleteMenu]);

  const loadCloudSessions = async (currentUserId) => {
    console.log(`[loadCloudSessions] Starting for user: ${currentUserId}`);

    if (!currentUserId) {
      console.error("[loadCloudSessions] No userId provided, skipping");
      return;
    }

    if (isLoadingSessions.current) {
      console.log("[loadCloudSessions] Already loading, skipping");
      return;
    }

    isLoadingSessions.current = true;

    try {
      const { data: sessionRows, error: sessionError } = await supabase
          .from("chat_sessions")
          .select("*")
          .eq("user_id", currentUserId)
          .order("updated_at", { ascending: false });

      if (sessionError) {
        console.error("[loadCloudSessions] Failed to load sessions:", sessionError.message);
        return;
      }

      console.log(`[loadCloudSessions] Loaded ${sessionRows?.length || 0} sessions from database`);
      if (sessionRows?.length > 0) {
        console.log("[loadCloudSessions] Session IDs:", sessionRows.map(s => s.id));
      }

      const { data: messageRows, error: messageError } = await supabase
          .from("chat_messages")
          .select("*")
          .eq("user_id", currentUserId)
          .order("session_id", { ascending: true })
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true });

      if (messageError) {
        console.error("[loadCloudSessions] Failed to load messages:", messageError.message);
        return;
      }

      const messagesBySessionId = {};

      for (const msg of messageRows || []) {
        if (!messagesBySessionId[msg.session_id]) {
          messagesBySessionId[msg.session_id] = [];
        }

        messagesBySessionId[msg.session_id].push({
          role: msg.role,
          content: msg.content,
          sources: msg.sources || [],
        });
      }

      const mergedSessions = (sessionRows || []).map((session) => ({
        id: session.id,
        title: session.title,
        updatedAt: session.updated_at,
        messages: messagesBySessionId[session.id] || [],
      }));

      console.log("[loadCloudSessions] Setting sessions in state:", mergedSessions.map(s => ({ id: s.id, title: s.title })));

      setSessions(mergedSessions);

      setTimeout(() => {
        console.log("[loadCloudSessions] Verifying sessions state, count:", mergedSessions.length);
      }, 100);

      setSessionsLoaded(true);

      setCurrentId((prevCurrentId) => {
        if (mergedSessions.length === 0) {
          console.log("[loadCloudSessions] No sessions, setting currentId to null");
          return null;
        }

        const stillExists = mergedSessions.some(
            (session) => session.id === prevCurrentId
        );

        const newCurrentId = stillExists ? prevCurrentId : mergedSessions[0].id;
        console.log("[loadCloudSessions] Setting currentId:", newCurrentId, "(prev:", prevCurrentId, ")");
        return newCurrentId;
      });

      console.log("[loadCloudSessions] Complete - sessions count:", mergedSessions.length);
    } catch (err) {
      console.error("[loadCloudSessions] Unexpected error:", err);
    } finally {
      isLoadingSessions.current = false;
    }
  };

  const createCloudSession = async (title = getDefaultTitle()) => {
    if (!user) return null;

    const { data, error } = await supabase
        .from("chat_sessions")
        .insert({
          user_id: user.id,
          title,
        })
        .select()
        .single();

    if (error) {
      console.error("Failed to create session:", error.message);
      return null;
    }

    return data;
  };

  const insertCloudMessage = async (sessionId, role, content, sources = []) => {
    if (!user) return false;

    const session = sessions.find((s) => s.id === sessionId);
    const sortOrder = session?.messages?.length ?? 0;

    const { error } = await supabase
        .from("chat_messages")
        .insert({
          session_id: sessionId,
          user_id: user.id,
          role,
          content,
          sources,
          sort_order: sortOrder,
        });

    if (error) {
      console.error("Failed to save message:", error.message);
      return false;
    }

    return true;
  };

  const updateCloudSession = async (sessionId, newMessages) => {
    if (!user) return;

    const { error } = await supabase
        .from("chat_sessions")
        .update({
          title: buildSessionTitle(newMessages),
          updated_at: new Date().toISOString(),
        })
        .eq("id", sessionId)
        .eq("user_id", user.id);

    if (error) {
      console.error("Failed to update session:", error.message);
    }
  };

  const deleteCloudSession = async (sessionId) => {
    if (!user) {
      console.error("Cannot delete session: user is not logged in");
      return false;
    }

    if (!user.id) {
      console.error("Cannot delete session: user.id is undefined");
      return false;
    }

    try {
      console.log(`=== Deleting Session ===`);
      console.log(`Session ID: ${sessionId}`);
      console.log(`User ID: ${user.id}`);
      console.log(`User object:`, JSON.stringify(user, null, 2));
      
      const { data: existingSession, error: fetchError } = await supabase
          .from("chat_sessions")
          .select("*")
          .eq("id", sessionId)
          .eq("user_id", user.id)
          .single();

      if (fetchError) {
        console.error("Failed to find session before delete:", fetchError.message);
      } else {
        console.log("Found session to delete:", existingSession);
      }
      
      const { error } = await supabase
          .from("chat_sessions")
          .delete()
          .eq("id", sessionId)
          .eq("user_id", user.id);

      if (error) {
        console.error("Failed to delete session from cloud:", error.message);
        console.error("Full error object:", error);
        return false;
      }

      console.log(`Session ${sessionId} deleted successfully from chat_sessions table`);

      const { error: msgError, count: msgCount } = await supabase
          .from("chat_messages")
          .delete()
          .eq("session_id", sessionId);

      if (msgError) {
        console.error("Failed to delete session messages from cloud:", msgError.message);
      } else {
        console.log(`Deleted ${msgCount || 0} messages for session ${sessionId}`);
      }

      const { data: verifyDelete, error: verifyError } = await supabase
          .from("chat_sessions")
          .select("id")
          .eq("id", sessionId);
      
      if (verifyError) {
        console.error("Failed to verify deletion:", verifyError.message);
      } else if (verifyDelete && verifyDelete.length > 0) {
        console.warn("WARNING: Session still exists after deletion!");
        return false;
      } else {
        console.log("Verification: Session successfully deleted from database");
      }

      return true;
    } catch (err) {
      console.error("Exception deleting cloud session:", err);
      console.error("Stack trace:", err.stack);
      return false;
    }
  };

  const updateSessionById = (sessionId, nextMessages) => {
    setSessions((prev) => {
      return prev.map((session) =>
          session.id === sessionId
              ? {
                ...session,
                messages: nextMessages,
                title: buildSessionTitle(nextMessages),
                updatedAt: new Date().toISOString(),
              }
              : session
      );
    });
  };

  const handleGuestGenerateWithFiles = async () => {
    if (isLoading) return;

    const limit = PLAN_LIMITS[plan]?.messages ?? 0;
    if (messages.length >= limit) {
      alert(
          lang === "en"
              ? "Usage limit reached. Please upgrade."
              : "已达到使用上限，请升级会员。"
      );
      return;
    }

    const trimmedInput = input.trim();
    // 如果没有输入内容且没有待发送的文件，直接返回
    if (!trimmedInput && pendingFiles.length === 0) return;

    if (messages.length >= 10) {
      alert(
          lang === "en"
              ? "Guest mode is limited to 10 messages. Please sign in to continue."
              : "游客模式最多可使用 10 条消息。请登录后继续。"
      );
      return;
    }

    setIsLoading(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    // 创建用户消息（包含文本和文件）
    const userMessage = {
      role: "user",
      content: trimmedInput,
      files: pendingFiles.length > 0 ? pendingFiles : undefined,
    };

    let targetSessionId = currentId;
    let baseMessages = [];

    if (!currentSession) {
      targetSessionId = `guest-${Date.now()}`;

      const newSession = {
        id: targetSessionId,
        title: trimmedInput.slice(0, 20) || pendingFiles[0]?.name || (lang === "en" ? "Guest Chat" : "游客对话"),
        messages: [userMessage],
        updatedAt: new Date().toISOString(),
      };

      setSessions((prev) => [newSession, ...prev]);
      setCurrentId(targetSessionId);
      baseMessages = [userMessage];
    } else {
      baseMessages = [...currentSession.messages, userMessage];
      updateSessionById(targetSessionId, baseMessages);
    }

    setInput("");
    setPendingFiles([]);

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: baseMessages,
          lang,
          userMemory: getUserMemorySummary(),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`HTTP error! status: ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let aiMessageContent = "";
      let sources = [];

      const aiMessagePlaceholder = {
        role: "assistant",
        content: "",
        sources: [],
      };
      let currentMessages = [...baseMessages, aiMessagePlaceholder];
      updateSessionById(targetSessionId, currentMessages);

      let isStreamDone = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");

        for (const line of lines) {
          const trimmedLine = line.trim();
          if (trimmedLine.startsWith("data: ")) {
            const dataStr = trimmedLine.slice(6);
            if (dataStr === "[DONE]") {
              isStreamDone = true;
              break;
            }

            try {
              const data = JSON.parse(dataStr);
              if (data.content) {
                aiMessageContent += data.content;
                aiMessagePlaceholder.content = aiMessageContent;
                updateSessionById(targetSessionId, [...baseMessages, aiMessagePlaceholder]);
              }
              if (data.done) {
                sources = data.sources || [];
                isStreamDone = true;
              }
              if (data.error) {
                aiMessageContent = data.error;
                aiMessagePlaceholder.content = aiMessageContent;
                updateSessionById(targetSessionId, [...baseMessages, aiMessagePlaceholder]);
                isStreamDone = true;
              }
            } catch (e) {
              console.error("Error parsing stream data:", e);
            }
          }
        }

        if (isStreamDone) break;
      }

      const aiMessage = {
        role: "assistant",
        content: aiMessageContent || (lang === "en" ? "No response" : "无响应"),
        sources: sources,
      };

      const finalMessages = [...baseMessages, aiMessage];
      updateSessionById(targetSessionId, finalMessages);
    } catch (error) {
      if (error.name === "AbortError") {
        return;
      }

      const errorMessage = {
        role: "assistant",
        content: lang === "en" ? "Error occurred." : "发生错误。",
      };

      const finalMessages = [...baseMessages, errorMessage];
      updateSessionById(targetSessionId, finalMessages);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsLoading(false);
    }
  };

  const handleGuestGenerate = async () => {
    if (isLoading) return;

    const limit = PLAN_LIMITS[plan]?.messages ?? 0;
    if (messages.length >= limit) {
      alert(
          lang === "en"
              ? "Usage limit reached. Please upgrade."
              : "已达到使用上限，请升级会员。"
      );
      return;
    }

    const trimmedInput = input.trim();
    if (!trimmedInput) return;

    if (messages.length >= 10) {
      alert(
          lang === "en"
              ? "Guest mode is limited to 10 messages. Please sign in to continue."
              : "游客模式最多可使用 10 条消息。请登录后继续。"
      );
      return;
    }

    setIsLoading(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const userMessage = {
      role: "user",
      content: trimmedInput,
    };

    let targetSessionId = currentId;
    let baseMessages = [];

    if (!currentSession) {
      targetSessionId = `guest-${Date.now()}`;

      const newSession = {
        id: targetSessionId,
        title: trimmedInput.slice(0, 20) || (lang === "en" ? "Guest Chat" : "游客对话"),
        messages: [userMessage],
        updatedAt: new Date().toISOString(),
      };

      setSessions((prev) => [newSession, ...prev]);
      setCurrentId(targetSessionId);
      baseMessages = [userMessage];
    } else {
      baseMessages = [...currentSession.messages, userMessage];
      updateSessionById(targetSessionId, baseMessages);
    }

    setInput("");

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: baseMessages,
          lang,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`HTTP error! status: ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let aiMessageContent = "";
      let sources = [];

      // 先添加一个空的助手消息占位符
      const aiMessagePlaceholder = {
        role: "assistant",
        content: "",
        sources: [],
      };
      let currentMessages = [...baseMessages, aiMessagePlaceholder];
      updateSessionById(targetSessionId, currentMessages);

      let isStreamDone = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");

        for (const line of lines) {
          const trimmedLine = line.trim();
          if (trimmedLine.startsWith("data: ")) {
            const dataStr = trimmedLine.slice(6);
            if (dataStr === "[DONE]") {
              isStreamDone = true;
              break;
            }

            try {
              const data = JSON.parse(dataStr);
              if (data.content) {
                aiMessageContent += data.content;
                // 更新消息内容，实现实时输出
                aiMessagePlaceholder.content = aiMessageContent;
                updateSessionById(targetSessionId, [...baseMessages, aiMessagePlaceholder]);
              }
              if (data.done) {
                sources = data.sources || [];
                isStreamDone = true;
              }
              if (data.error) {
                // 显示错误消息而不是抛出异常
                aiMessageContent = data.error;
                aiMessagePlaceholder.content = aiMessageContent;
                updateSessionById(targetSessionId, [...baseMessages, aiMessagePlaceholder]);
                isStreamDone = true;
              }
            } catch (e) {
              console.error("Error parsing stream data:", e);
            }
          }
        }

        if (isStreamDone) break;
      }

      // 最终消息
      const aiMessage = {
        role: "assistant",
        content: aiMessageContent || (lang === "en" ? "No response" : "无响应"),
        sources: sources,
      };

      const finalMessages = [...baseMessages, aiMessage];
      updateSessionById(targetSessionId, finalMessages);
    } catch (error) {
      if (error.name === "AbortError") {
        return;
      }

      const errorMessage = {
        role: "assistant",
        content: lang === "en" ? "Error occurred." : "发生错误。",
      };

      const finalMessages = [...baseMessages, errorMessage];
      updateSessionById(targetSessionId, finalMessages);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsLoading(false);
    }
  };

  const handleGenerate = async () => {
    if (isLoading) return;

    const limit = PLAN_LIMITS[plan]?.messages ?? 0;
    if (messages.length >= limit) {
      alert(
          lang === "en"
              ? "Usage limit reached. Please upgrade."
              : "已达到使用上限，请升级会员。"
      );
      return;
    }

    const trimmedInput = input.trim();
    // 如果没有输入内容且没有待发送的文件，直接返回
    if (!trimmedInput && pendingFiles.length === 0) return;

    // 如果没有登录，使用游客模式
    if (!user) {
      await handleGuestGenerateWithFiles();
      return;
    }

    setIsLoading(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    // 创建用户消息（包含文本和文件）
    const userMessage = {
      role: "user",
      content: trimmedInput,
      files: pendingFiles.length > 0 ? pendingFiles : undefined,
    };

    let targetSessionId = currentId;
    let baseMessages = [];

    // 如果没有登录，使用游客模式
    if (!user) {
      await handleGuestGenerateWithFiles();
      return;
    }

    // 如果当前没有会话或者当前会话是游客会话，为登录用户创建一个新的会话
    if (!currentSession || (typeof currentId === 'string' && currentId.startsWith('guest'))) {
      const newSessionRow = await createCloudSession(
          trimmedInput.slice(0, 20) || pendingFiles[0]?.name || getDefaultTitle()
      );

      if (!newSessionRow) {
        setIsLoading(false);
        abortControllerRef.current = null;
        return;
      }

      targetSessionId = newSessionRow.id;

      const newSession = {
        id: targetSessionId,
        title: newSessionRow.title,
        messages: [userMessage],
        updatedAt: newSessionRow.updated_at,
      };

      setSessions((prev) => [newSession, ...prev]);
      setCurrentId(targetSessionId);
      baseMessages = [userMessage];
    } else {
      baseMessages = [...currentSession.messages, userMessage];
      updateSessionById(targetSessionId, baseMessages);
    }

    setInput("");
    setPendingFiles([]);

    // 只有当用户已登录且会话ID不是guest开头时，才调用数据库操作
    if (user && typeof targetSessionId === 'string' && !targetSessionId.startsWith('guest')) {
      await insertCloudMessage(targetSessionId, "user", trimmedInput, pendingFiles);
      await updateCloudSession(targetSessionId, baseMessages);
    }

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: baseMessages,
          lang,
          userMemory: getUserMemorySummary(),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`HTTP error! status: ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let aiMessageContent = "";
      let sources = [];
      let meta = {};

      // 先添加一个空的助手消息占位符
      const aiMessagePlaceholder = {
        role: "assistant",
        content: "",
        sources: [],
      };
      let currentMessages = [...baseMessages, aiMessagePlaceholder];
      updateSessionById(targetSessionId, currentMessages);

      let isStreamDone = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");

        for (const line of lines) {
          const trimmedLine = line.trim();
          if (trimmedLine.startsWith("data: ")) {
            const dataStr = trimmedLine.slice(6);
            if (dataStr === "[DONE]") {
              isStreamDone = true;
              break;
            }

            try {
              const data = JSON.parse(dataStr);
              if (data.content) {
                aiMessageContent += data.content;
                // 更新消息内容，实现实时输出
                aiMessagePlaceholder.content = aiMessageContent;
                updateSessionById(targetSessionId, [...baseMessages, aiMessagePlaceholder]);
              }
              if (data.done) {
                sources = data.sources || [];
                meta = data.meta || {};
                isStreamDone = true;
              }
              if (data.error) {
                // 显示错误消息而不是抛出异常
                aiMessageContent = data.error;
                aiMessagePlaceholder.content = aiMessageContent;
                updateSessionById(targetSessionId, [...baseMessages, aiMessagePlaceholder]);
                isStreamDone = true;
              }
            } catch (e) {
              console.error("Error parsing stream data:", e);
            }
          }
        }

        if (isStreamDone) break;
      }

      // 最终消息
      const aiMessage = {
        role: "assistant",
        content: aiMessageContent || (lang === "en" ? "No response" : "无响应"),
        sources: sources,
      };

      const finalMessages = [...baseMessages, aiMessage];
      updateSessionById(targetSessionId, finalMessages);
      
      const newPreferences = extractUserPreferences(finalMessages);
      if (Object.keys(newPreferences).length > 0) {
        updateUserMemory(newPreferences);
      }
      // 只有当用户已登录且会话ID不是guest开头时，才调用数据库操作
      if (user && typeof targetSessionId === 'string' && !targetSessionId.startsWith('guest')) {
        await insertCloudMessage(
            targetSessionId,
            "assistant",
            aiMessage.content,
            aiMessage.sources || []
        );
        await updateCloudSession(targetSessionId, finalMessages);
      }
    } catch (error) {
      if (error.name === "AbortError") {
        return;
      }

      const errorMessage = {
        role: "assistant",
        content: lang === "en" ? "Error occurred." : "发生错误。",
      };

      const finalMessages = [...baseMessages, errorMessage];
      updateSessionById(targetSessionId, finalMessages);
      // 只有当用户已登录且会话ID不是guest开头时，才调用数据库操作
      if (user && typeof targetSessionId === 'string' && !targetSessionId.startsWith('guest')) {
        await insertCloudMessage(targetSessionId, "assistant", errorMessage.content);
        await updateCloudSession(targetSessionId, finalMessages);
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsLoading(false);
    }
  };

  const handleCopyMessage = async (content, index) => {
    try {
      await navigator.clipboard.writeText(getSafeMessageContent(content));
      setCopiedIndex(index);
      window.setTimeout(() => {
        setCopiedIndex((prev) => (prev === index ? null : prev));
      }, 1500);
    } catch (error) {
      console.error("Failed to copy message:", error);
    }
  };

  const handleRegenerateLastAssistant = async () => {
    if (isLoading || !currentSession) return;

    const messages = currentSession.messages || [];
    if (messages.length === 0) return;

    const lastMessage = messages[messages.length - 1];
    if (lastMessage.role !== "assistant") return;

    const nextMessages = messages.slice(0, -1);

    setIsLoading(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    updateSessionById(currentSession.id, nextMessages);

    // 只有当用户已登录且会话ID不是guest开头时，才调用数据库操作
    if (user && currentSession.id && typeof currentSession.id === 'string' && !currentSession.id.startsWith('guest')) {
      await replaceCloudMessages(currentSession.id, nextMessages);
      await updateCloudSession(currentSession.id, nextMessages);
    }

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: nextMessages,
          lang,
        }),
        signal: controller.signal,
      });

      const data = await res.json();

      const aiMessage = {
        role: "assistant",
        content: String(data.result || data.error || "No response"),
        sources: data.sources || [],
      };

      const finalMessages = [...nextMessages, aiMessage];

      updateSessionById(currentSession.id, finalMessages);

      // 只有当用户已登录且会话ID不是guest开头时，才调用数据库操作
      if (user && currentSession.id && typeof currentSession.id === 'string' && !currentSession.id.startsWith('guest')) {
        await replaceCloudMessages(currentSession.id, finalMessages);
        await updateCloudSession(currentSession.id, finalMessages);
      }
    } catch (error) {
      if (error.name === "AbortError") {
        return;
      }

      const errorMessage = {
        role: "assistant",
        content: lang === "en" ? "Error occurred." : "发生错误。",
      };

      const finalMessages = [...nextMessages, errorMessage];

      updateSessionById(currentSession.id, finalMessages);

      // 只有当用户已登录且会话ID不是guest开头时，才调用数据库操作
      if (user && currentSession.id && typeof currentSession.id === 'string' && !currentSession.id.startsWith('guest')) {
        await replaceCloudMessages(currentSession.id, finalMessages);
        await updateCloudSession(currentSession.id, finalMessages);
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsLoading(false);
    }
  };

  const buildExportFileName = (extension) => {
    const baseTitle =
        (currentSession?.title || (lang === "en" ? "chat" : "对话"))
            .replace(/[\\/:*?"<>|]/g, "")
            .trim() || "chat";

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    const hh = String(now.getHours()).padStart(2, "0");
    const mi = String(now.getMinutes()).padStart(2, "0");

    return `${baseTitle}-${yyyy}${mm}${dd}-${hh}${mi}.${extension}`;
  };

  const buildMarkdownContent = () => {
    if (!currentSession) return "";

    const headerTitle = currentSession.title || (lang === "en" ? "New Chat" : "新聊天");
    const exportedAt =
        lang === "en"
            ? `Exported at: ${new Date().toLocaleString()}`
            : `导出时间：${new Date().toLocaleString()}`;

    const body = (currentSession.messages || [])
        .map((msg) => {
          const roleLabel =
              msg.role === "user"
                  ? lang === "en"
                      ? "User"
                      : "用户"
                  : lang === "en"
                      ? "Assistant"
                      : "助手";

          return `## ${roleLabel}\n\n${getSafeMessageContent(msg.content)}\n`;
        })
        .join("\n");

    return `# ${headerTitle}\n\n${exportedAt}\n\n---\n\n${body}`;
  };

  const downloadBlobFallback = (blob, fileName) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const saveBlobWithPicker = async (blob, fileName, mimeType) => {
    if (!("showSaveFilePicker" in window)) {
      return false;
    }

    try {
      const extension = fileName.split(".").pop() || "txt";

      const handle = await window.showSaveFilePicker({
        suggestedName: fileName,
        types: [
          {
            description: mimeType,
            accept: {
              [mimeType]: [`.${extension}`],
            },
          },
        ],
      });

      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return true;
    } catch (error) {
      if (error?.name === "AbortError") {
        return true;
      }

      throw error;
    }
  };

  const handleExportMarkdown = async () => {
    if (!currentSession) return;

    try {
      const markdown = buildMarkdownContent();
      const fileName = buildExportFileName("md");
      const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });

      const saved = await saveBlobWithPicker(blob, fileName, "text/markdown");
      if (!saved) {
        downloadBlobFallback(blob, fileName);
      }

      setShowExportModal(false);
    } catch (error) {
      console.error("Export Markdown failed:", error);
    }
  };

  const handleExportPdf = async () => {
    if (!currentSession) return;

    try {
      const title = currentSession.title || (lang === "en" ? "New Chat" : "新聊天");
      const lines = [
        title,
        "",
        ...(currentSession.messages || []).flatMap((msg) => {
          const roleLabel =
              msg.role === "user"
                  ? lang === "en"
                      ? "User"
                      : "用户"
                  : lang === "en"
                      ? "Assistant"
                      : "助手";

          return [`[${roleLabel}]`, getSafeMessageContent(msg.content), ""];
        }),
      ];

      const escapedLines = lines.map((line) =>
          String(line)
              .replace(/\\/g, "\\\\")
              .replace(/\(/g, "\\(")
              .replace(/\)/g, "\\)")
      );

      let y = 760;
      const contentStream = [];
      contentStream.push("BT");
      contentStream.push("/F1 12 Tf");

      for (const line of escapedLines) {
        contentStream.push(`72 ${y} Td (${line.slice(0, 100)}) Tj`);
        y -= 18;
        if (y < 72) break;
      }

      contentStream.push("ET");
      const streamText = contentStream.join("\n");

      const pdf = `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>
endobj
4 0 obj
<< /Length ${streamText.length} >>
stream
${streamText}
endstream
endobj
5 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
xref
0 6
0000000000 65535 f 
0000000010 00000 n 
0000000063 00000 n 
0000000122 00000 n 
0000000248 00000 n 
000000${String(248 + streamText.length + 55).padStart(10, "0")} 00000 n 
trailer
<< /Root 1 0 R /Size 6 >>
startxref
${248 + streamText.length + 125}
%%EOF`;

      const blob = new Blob([pdf], { type: "application/pdf" });
      const fileName = buildExportFileName("pdf");

      const saved = await saveBlobWithPicker(blob, fileName, "application/pdf");
      if (!saved) {
        downloadBlobFallback(blob, fileName);
      }

      setShowExportModal(false);
    } catch (error) {
      console.error("Export PDF failed:", error);
    }
  };

  return (
      <>
        <div className="h-screen flex bg-gray-100 overflow-hidden">
          <div className="w-80 bg-white border-r flex flex-col h-full">
            <div className="flex-1 min-h-0 p-4 overflow-y-auto">
              <button
                  onClick={createNewChat}
                  className="mb-4 w-full bg-green-500 text-white py-2 rounded hover:bg-green-600 transition cursor-pointer"
              >
                {lang === "en" ? "New Chat" : "新建聊天"}
              </button>

              <div className="mb-4">
                <button
                    onClick={() => setLang("en")}
                    className="px-3 py-1 border rounded hover:bg-gray-200 transition"
                >
                  English (US)
                </button>
                <button
                    onClick={() => setLang("zh")}
                    className="ml-2 px-3 py-1 border rounded hover:bg-gray-200 transition"
                >
                  简体中文
                </button>
              </div>

              <div className="space-y-2">
                {sessions.length === 0 && (
                  <div className="text-center text-gray-400 py-4">
                    {lang === "en" ? "No chats yet" : "暂无对话记录"}
                  </div>
                )}
                {sessions.length > 0 && sessions.map((session) => (
                  <div
                      key={session.id}
                      className={"p-3 rounded border transition flex items-start gap-2 overflow-hidden relative " + (session.id === currentId ? "bg-blue-100 border-blue-300" : "bg-gray-50 hover:bg-gray-100 border-gray-200")}
                  >
                    <div
                        onClick={() => setCurrentId(session.id)}
                        className="cursor-pointer flex-1 min-w-0"
                    >
                      <div className="font-medium truncate pr-1">
                        {session.title || (lang === "en" ? "Untitled Chat" : "未命名聊天")}
                      </div>
                      <div className="text-sm text-gray-500 mt-1">
                        {formatDateTime(session.updatedAt)}
                      </div>
                    </div>

                    <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteSession(session.id);
                        }}
                        className="ml-2 shrink-0 text-red-500 hover:text-red-700 text-sm px-2 py-1 rounded hover:bg-red-50 cursor-pointer"
                    >
                      {lang === "en" ? "Delete" : "删除"}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t p-4 shrink-0">
              {user ? (
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-gray-300 flex items-center justify-center">
                        🙂
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-gray-800 truncate">
                          {user.email}
                        </div>
                        <div className="text-xs text-gray-500">
                          {lang === "en" ? "Logged in" : "已登录"}
                        </div>
                        <div className="text-xs text-gray-400 mt-1">
                          {plan === "free" && (lang === "en" ? "Free Plan" : "免费版")}
                          {plan === "basic" && (lang === "en" ? "Basic Plan" : "基础版")}
                          {plan === "pro" && "Pro"}
                          {plan === "premium" && (lang === "en" ? "Premium Plan" : "旗舰版")}
                          {subscription && (
                            <span className="ml-2 text-xs text-green-500">
                              {lang === "en" 
                                ? `Until ${new Date(subscription.end_date).toLocaleDateString()}` 
                                : `有效期至 ${new Date(subscription.end_date).toLocaleDateString()}`
                              }
                            </span>
                          )}
                        </div>
                        <button
                            className="w-full mt-2 bg-blue-500 text-white py-2 rounded-lg"
                            onClick={() => router.push("/pricing")}
                        >
                          {lang === "en" ? "Upgrade" : "升级会员"}
                        </button>
                      </div>
                    </div>

                    <button
                        onClick={async () => {
                          await supabase.auth.signOut();
                          setUser(null);
                        }}
                        className="text-sm text-red-500 hover:text-red-700 transition"
                    >
                      {lang === "en" ? "Sign out" : "退出登录"}
                    </button>
                  </div>
              ) : (
                  <div className="space-y-3">
                    <div className="flex items-center gap-3 rounded-xl p-2 bg-gray-50 border border-gray-200">
                      <div className="w-10 h-10 rounded-full bg-gray-300 flex items-center justify-center">
                        🙂
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-gray-800">
                          {lang === "en" ? "Guest mode" : "游客模式"}
                        </div>
                        <div className="text-xs text-gray-500">
                          {lang === "en"
                              ? "Local chat only, limited usage"
                              : "仅本地对话，功能受限"}
                        </div>
                        <div className="text-xs text-gray-400 mt-1">
                          {plan === "free" && (lang === "en" ? "Free Plan" : "免费版")}
                          {plan === "basic" && (lang === "en" ? "Basic Plan" : "基础版")}
                          {plan === "pro" && "Pro"}
                          {plan === "premium" && (lang === "en" ? "Premium Plan" : "旗舰版")}
                        </div>
                      </div>
                    </div>

                    <button
                        onClick={() => (window.location.href = "/login")}
                        className="w-full rounded-xl bg-black text-white px-4 py-2 text-sm hover:opacity-90 transition"
                    >
                      {lang === "en" ? "Sign in to sync chats" : "登录后同步聊天记录"}
                    </button>
                  </div>
              )}
            </div>
          </div>

          <div className="flex-1 flex flex-col bg-white h-full overflow-hidden">
            <div className="shrink-0 border-b bg-white px-6 py-4">
              <div className="max-w-3xl mx-auto flex items-center justify-between">
                <div className="text-sm font-medium text-gray-900 truncate">
                  {currentSession?.title || (lang === "en" ? "New Chat" : "新聊天")}
                </div>

                <div>
                  <button
                      onClick={() => setShowExportModal(true)}
                      disabled={messages.length === 0}
                      className="inline-flex items-center gap-2 rounded-full border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 transition disabled:opacity-40 disabled:cursor-not-allowed"
                      title={lang === "en" ? "Export this chat" : "导出此对话"}
                  >
                    <svg
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className="w-4 h-4"
                    >
                      <path d="M12 3v11" />
                      <path d="M7 11l5 5 5-5" />
                      <path d="M5 21h14" />
                    </svg>
                    <span>{lang === "en" ? "Export chat" : "导出此对话"}</span>
                  </button>
                </div>
              </div>
            </div>

            <div
                ref={messagesContainerRef}
                className="flex-1 min-h-0 overflow-y-auto px-6 py-6"
            >
              <div className="max-w-3xl mx-auto">
                {messages.length === 0 ? (
                    <div className="text-gray-400 text-center py-16">
                      {lang === "en" ? "Start a new conversation." : "开始一段新对话。"}
                    </div>
                ) : (
                    messages.map((msg, index) => {
                      const isUser = msg.role === "user";
                      const isAssistant = msg.role === "assistant";
                      const isEditing = editingIndex === index;
                      const isLastMessage = index === messages.length - 1;
                      const canRegenerate = isAssistant && isLastMessage && !isLoading;
                      const safeContent = getSafeMessageContent(msg.content);
                      const { warning, body } = splitFreshnessWarning(safeContent);

                      return (
                          <div
                              key={index}
                              className={`mb-4 group ${isUser ? "text-right" : "text-left"}`}
                          >
                            {isEditing ? (
                                <div className="inline-block w-full max-w-2xl text-left">
                                  <div className="rounded-2xl border border-gray-300 bg-white p-3 shadow-sm">
                            <textarea
                                rows={3}
                                value={editingText}
                                onChange={(e) => setEditingText(e.target.value)}
                                className="w-full resize-none outline-none bg-transparent"
                            />
                                    <div className="mt-3 flex items-center justify-end gap-2">
                                      <button
                                          onClick={handleCancelEditMessage}
                                          className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 hover:bg-gray-50"
                                      >
                                        {lang === "en" ? "Cancel" : "取消"}
                                      </button>
                                      <button
                                          onClick={() => {
                                            handleSaveEditMessage(index).catch(console.error);
                                          }}
                                          className="px-3 py-1.5 text-sm rounded-lg bg-black text-white hover:opacity-90"
                                      >
                                        {lang === "en" ? "Save & resend" : "保存并重新发送"}
                                      </button>
                                    </div>
                                  </div>
                                </div>
                            ) : (
                                <>
                                  <div
                                      className={`inline-block max-w-full px-4 py-3 rounded-2xl whitespace-pre-wrap break-words ${
                                          isUser
                                              ? "bg-blue-500 text-white"
                                              : "bg-gray-100 text-gray-900"
                                      }`}
                                  >
                                    {isUser ? (
                                        <>
                                          {/* 显示文本内容 */}
                                          {safeContent && (
                                              <div className="mb-3">{safeContent}</div>
                                          )}
                                          {/* 显示文件列表 */}
                                          {Array.isArray(msg.files) && msg.files.length > 0 && (
                                              <div className="flex flex-col gap-2">
                                                {msg.files.map((file, fileIndex) => (
                                                    <div key={fileIndex} className="flex flex-col items-start">
                                                        <div className="flex items-center gap-2 mb-1">
                                                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
                                                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                                                                <path d="M14 2v6h6"/>
                                                                <path d="M16 13H8"/>
                                                                <path d="M16 17H8"/>
                                                            </svg>
                                                            <span className="font-medium text-sm">{file.name}</span>
                                                            <span className="text-xs opacity-70">({(file.size / 1024).toFixed(2)}KB)</span>
                                                        </div>
                                                        {file.isImage ? (
                                                            <img 
                                                                src={file.content} 
                                                                alt={file.name} 
                                                                className="max-w-full max-h-64 rounded-lg object-contain"
                                                            />
                                                        ) : (
                                                            <div className="bg-white/20 rounded-lg px-3 py-2">
                                                                <span className="text-xs">{file.type}</span>
                                                            </div>
                                                        )}
                                                    </div>
                                                ))}
                                              </div>
                                          )}
                                          {/* 旧格式文件显示（兼容旧数据） */}
                                          {msg.fileName && !Array.isArray(msg.files) && (
                                              <div className="flex flex-col items-start">
                                                  <div className="flex items-center gap-2 mb-2">
                                                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
                                                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                                                          <path d="M14 2v6h6"/>
                                                          <path d="M16 13H8"/>
                                                          <path d="M16 17H8"/>
                                                      </svg>
                                                      <span className="font-medium">{msg.fileName}</span>
                                                      <span className="text-xs opacity-70">({(msg.fileSize / 1024).toFixed(2)}KB)</span>
                                                  </div>
                                                  {msg.fileType && typeof msg.fileType === 'string' && msg.fileType.startsWith('image/') ? (
                                                      <img 
                                                          src={msg.content.replace('[文件](', '').replace(')', '')} 
                                                          alt={msg.fileName} 
                                                          className="max-w-full max-h-64 rounded-lg object-contain"
                                                      />
                                                  ) : (
                                                      <div className="bg-white/20 rounded-lg px-4 py-2">
                                                          <span className="text-sm">{msg.fileType}</span>
                                                      </div>
                                                  )}
                                              </div>
                                          )}

                                        </>
                                    ) : (
                                        <div className="text-left prose max-w-none break-words overflow-x-auto">
                                          {warning && (
                                              <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 not-prose">
                                                {warning}
                                              </div>
                                          )}

                                          <ReactMarkdown
                                              remarkPlugins={[remarkGfm]}
                                              components={{
                                                code: CodeBlock,
                                                p: ({ children }) => <>{children}</>,
                                                table: ({ children }) => (
                                                    <div className="my-4 overflow-x-auto">
                                                      <table className="min-w-full border border-gray-300 text-sm">
                                                        {children}
                                                      </table>
                                                    </div>
                                                ),
                                                thead: ({ children }) => (
                                                    <thead className="bg-gray-100">{children}</thead>
                                                ),
                                                th: ({ children }) => (
                                                    <th className="border border-gray-300 px-3 py-2 text-left font-semibold">
                                                      {children}
                                                    </th>
                                                ),
                                                td: ({ children }) => (
                                                    <td className="border border-gray-300 px-3 py-2 align-top">
                                                      {children}
                                                    </td>
                                                ),
                                              }}
                                          >
                                            {body || safeContent}
                                          </ReactMarkdown>

                                          {msg.sources && msg.sources.length > 0 && (
                                              <div className="mt-4 space-y-2 not-prose">
                                                <div className="text-xs text-gray-400">
                                                  {lang === "en" ? "Sources" : "参考来源"}
                                                </div>

                                                {msg.sources.slice(0, 4).map((source, i) => (
                                                    <div
                                                        key={i}
                                                        id={`source-card-${i + 1}`}
                                                        className="rounded-lg border border-gray-200 bg-white px-3 py-2"
                                                    >
                                                      <button
                                                          type="button"
                                                          onClick={() =>
                                                              window.open(
                                                                  source.url,
                                                                  "_blank",
                                                                  "noopener,noreferrer"
                                                              )
                                                          }
                                                          className="block w-full text-left"
                                                      >
                                                        <div className="truncate text-sm font-medium text-blue-600">
                                                          [{i + 1}] {source.title || source.url}
                                                        </div>
                                                        <div className="truncate text-xs text-gray-400">
                                                          {source.url}
                                                        </div>
                                                      </button>
                                                    </div>
                                                ))}
                                              </div>
                                          )}
                                        </div>
                                    )}
                                  </div>

                                  {isUser && (
                                      <div className="mt-2 flex justify-end gap-2 opacity-0 transition group-hover:opacity-100">
                                        <button
                                            onClick={() => handleStartEditMessage(index, safeContent)}
                                            className="h-8 rounded-full border border-gray-300 bg-white px-3 text-sm flex items-center justify-center hover:bg-gray-50"
                                            title={lang === "en" ? "Edit message" : "编辑消息"}
                                        >
                                          {lang === "en" ? "Edit" : "编辑"}
                                        </button>
                                      </div>
                                  )}

                                  {isAssistant && (
                                      <div className="mt-2 flex justify-start gap-2 opacity-0 transition group-hover:opacity-100">
                                        <button
                                            onClick={() => {
                                              handleCopyMessage(safeContent, index).catch(console.error);
                                            }}
                                            className="h-8 rounded-full border border-gray-300 bg-white px-3 text-sm flex items-center justify-center hover:bg-gray-50"
                                            title={lang === "en" ? "Copy" : "复制"}
                                        >
                                          {copiedIndex === index
                                              ? lang === "en"
                                                  ? "Copied"
                                                  : "已复制"
                                              : lang === "en"
                                                  ? "Copy"
                                                  : "复制"}
                                        </button>

                                        {canRegenerate && (
                                            <button
                                                onClick={() => {
                                                  handleRegenerateLastAssistant().catch(console.error);
                                                }}
                                                className="h-8 rounded-full border border-gray-300 bg-white px-3 text-sm flex items-center justify-center hover:bg-gray-50"
                                                title={lang === "en" ? "Regenerate" : "重新生成"}
                                            >
                                              {lang === "en" ? "Regenerate" : "重新生成"}
                                            </button>
                                        )}
                                      </div>
                                  )}
                                </>
                            )}
                          </div>
                      );
                    })
                )}

                {isLoading && (
                    <div className="mb-4 text-left">
                      <div className="inline-block max-w-full px-4 py-3 rounded-2xl bg-gray-100 text-gray-500">
                        {lang === "en" ? "Thinking..." : "思考中..."}
                      </div>
                    </div>
                )}

                <div ref={messagesEndRef} />
              </div>
            </div>

            <div className="border-t bg-white px-6 py-4 shrink-0">
              <div className="max-w-3xl mx-auto">
                {isGuest && (
                    <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">
                      {lang === "en"
                          ? "Guest mode: chats are stored locally and limited to 10 messages."
                          : "游客模式：对话仅保存在本地，且最多可使用 10 条消息。"}
                    </div>
                )}

                {/* 待发送文件预览区域 */}
                {pendingFiles.length > 0 && (
                  <div className="mb-3 p-3 bg-gray-50 rounded-xl">
                    <div className="flex flex-wrap gap-2">
                      {pendingFiles.map((file) => (
                        <div
                          key={file.id}
                          className="relative flex items-center gap-2 p-2 bg-white rounded-lg border border-gray-200"
                        >
                          {file.isImage ? (
                            <img
                              src={file.content}
                              alt={file.name}
                              className="w-10 h-10 object-contain rounded"
                            />
                          ) : (
                            <div className="w-10 h-10 flex items-center justify-center bg-gray-200 rounded">
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                className="w-5 h-5 text-gray-600"
                              >
                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                <polyline points="14 2 14 8 20 8" />
                                <line x1="16" y1="13" x2="8" y2="13" />
                                <line x1="16" y1="17" x2="8" y2="17" />
                                <polyline points="10 9 9 9 8 9" />
                              </svg>
                            </div>
                          )}
                          <span className="text-sm text-gray-700 max-w-[150px] truncate">
                            {file.name}
                          </span>
                          <button
                            onClick={() => removePendingFile(file.id)}
                            className="ml-1 p-1 hover:bg-red-100 rounded-full transition"
                          >
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              className="w-4 h-4 text-red-500"
                            >
                              <line x1="18" y1="6" x2="6" y2="18" />
                              <line x1="6" y1="6" x2="18" y2="18" />
                            </svg>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-end gap-3 border rounded-3xl px-3 py-3 shadow-sm">
                  <input
                      type="file"
                      id="fileInput"
                      multiple
                      className="hidden"
                      onChange={handleFileUpload}
                  />
                  <button
                      type="button"
                      className="w-10 h-10 rounded-full border flex items-center justify-center text-xl hover:bg-gray-100 transition"
                      onClick={() => document.getElementById('fileInput').click()}
                  >
                    +
                  </button>

                  <textarea
                      ref={textareaRef}
                      rows={1}
                      disabled={isLoading}
                      className="flex-1 resize-none overflow-y-auto outline-none bg-transparent py-2 max-h-[220px]"
                      placeholder={
                        isLoading
                            ? lang === "en"
                                ? "Thinking..."
                                : "思考中..."
                            : text[lang].placeholder
                      }
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          if (!isLoading) {
                            handleGenerate().catch(console.error);
                          }
                        }
                      }}
                  />

                  <button
                      onClick={() => {
                        if (isLoading) {
                          handleStopGenerating();
                        } else {
                          handleGenerate().catch(console.error);
                        }
                      }}
                      disabled={!isLoading && !input.trim() && pendingFiles.length === 0}
                      className="w-10 h-10 rounded-full bg-black text-white flex items-center justify-center transition disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {isLoading ? <div className="w-3 h-3 bg-white rounded-sm" /> : "↑"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {showExportModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
              <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
                <div className="text-lg font-semibold text-gray-900">
                  {lang === "en" ? "Export this chat" : "导出此对话"}
                </div>

                <div className="mt-2 text-sm text-gray-500">
                  {lang === "en"
                      ? "Choose a format to download the current conversation."
                      : "选择一种格式，将当前对话下载到本地。"}
                </div>

                <div className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-600 border border-gray-200">
                  {lang === "en" ? "Suggested file name: " : "建议文件名："}
                  <span className="font-medium">{buildExportFileName("md")}</span>
                </div>

                <div className="mt-6 grid gap-3">
                  <button
                      onClick={() => {
                        handleExportMarkdown().catch(console.error);
                      }}
                      className="w-full rounded-xl border border-gray-300 px-4 py-3 text-left hover:bg-gray-50 flex items-center justify-between"
                  >
                <span className="flex items-center gap-2">
                  <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="w-4 h-4"
                  >
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <path d="M14 2v6h6" />
                    <path d="M8 13h8" />
                    <path d="M8 17h5" />
                  </svg>
                  Markdown
                </span>
                    <span className="text-sm text-gray-400">
                  {lang === "en" ? ".md file" : ".md 文件"}
                </span>
                  </button>

                  <button
                      onClick={() => {
                        handleExportPdf().catch(console.error);
                      }}
                      className="w-full rounded-xl border border-gray-300 px-4 py-3 text-left hover:bg-gray-50 flex items-center justify-between"
                  >
                <span className="flex items-center gap-2">
                  <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="w-4 h-4"
                  >
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <path d="M14 2v6h6" />
                    <path d="M9 15h6" />
                    <path d="M9 11h2" />
                    <path d="M9 19h6" />
                  </svg>
                  PDF
                </span>
                    <span className="text-sm text-gray-400">
                  {lang === "en" ? ".pdf file" : ".pdf 文件"}
                </span>
                  </button>
                </div>

                <div className="mt-6 flex justify-end">
                  <button
                      onClick={() => setShowExportModal(false)}
                      className="px-4 py-2 rounded-lg border border-gray-300 hover:bg-gray-50"
                  >
                    {lang === "en" ? "Cancel" : "取消"}
                  </button>
                </div>
              </div>
            </div>
        )}
      </>
  );
}