const SEARCH_TIMEOUT_MS = 8000;
const PAGE_FETCH_TIMEOUT_MS = 12000;
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;

const searchCache = new Map();

function isTrustedSource(url) {
    if (!url) {
        return { trusted: false, category: "unknown", domainType: "unknown", region: "unknown", score: 40 };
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

        { pattern: "un.org", trusted: true, category: "intl_org", domainType: "official", region: "global", score: 97 },
        { pattern: "who.int", trusted: true, category: "intl_org", domainType: "official", region: "global", score: 97 },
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

        { pattern: "formula1.com", trusted: true, category: "official_sports_org", domainType: "official", region: "global", score: 96 },
        { pattern: "f1.com", trusted: true, category: "official_sports_org", domainType: "official", region: "global", score: 96 },
        { pattern: "fia.com", trusted: true, category: "official_sports_org", domainType: "official", region: "global", score: 95 },
        { pattern: "nba.com", trusted: true, category: "official_sports_org", domainType: "official", region: "us", score: 95 },
        { pattern: "fifa.com", trusted: true, category: "official_sports_org", domainType: "official", region: "global", score: 95 },
        { pattern: "uefa.com", trusted: true, category: "official_sports_org", domainType: "official", region: "eu", score: 94 },
        { pattern: "olympics.com", trusted: true, category: "official_sports_org", domainType: "official", region: "global", score: 96 },

        { pattern: "espn.com", trusted: true, category: "sports_media", domainType: "media", region: "us", score: 88 },
        { pattern: "skysports.com", trusted: true, category: "sports_media", domainType: "media", region: "uk", score: 86 },
        { pattern: "motorsport.com", trusted: true, category: "sports_media", domainType: "media", region: "global", score: 90 },
        { pattern: "autosport.com", trusted: true, category: "sports_media", domainType: "media", region: "uk", score: 90 },
    ];

    try {
        const hostname = new URL(url).hostname.replace(/^www\./, "");
        for (const rule of sourceRules) {
            if (hostname === rule.pattern || hostname.endsWith(`.${rule.pattern}`)) {
                return rule;
            }
        }
        return { trusted: false, category: "unknown", domainType: "unknown", region: "unknown", score: 0 };
    } catch {
        return { trusted: false, category: "unknown", domainType: "unknown", region: "unknown", score: 0 };
    }
}

function isBlockedSource(url) {
    if (!url) return false;
    const blockedDomains = ["reddit.com", "old.reddit.com", "m.reddit.com", "zhihu.com", "youtube.com", "youtu.be", "bilibili.com"];
    try {
        const hostname = new URL(url).hostname.replace(/^www\./, "");
        return blockedDomains.some(domain => hostname === domain || hostname.endsWith(`.${domain}`));
    } catch {
        return false;
    }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = SEARCH_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetch(url, { ...options, signal: controller.signal });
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
            const response = await fetchWithTimeout(candidate, {
                method: "GET",
                headers: { "User-Agent": "Mozilla/5.0", Accept: "text/plain, text/markdown, */*" },
            }, PAGE_FETCH_TIMEOUT_MS);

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
        headers: { "Content-Type": "application/json" },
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
        headers: { "Content-Type": "application/json", "X-API-KEY": apiKey },
        body: JSON.stringify({ q: query, gl: "us", hl: "en", num: 6 }),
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

function getCachedSearch(query) {
    const key = String(query || "").trim().toLowerCase();
    const cached = searchCache.get(key);
    if (!cached) return null;
    if (Date.now() - cached.timestamp > SEARCH_CACHE_TTL_MS) {
        searchCache.delete(key);
        return null;
    }
    return cached.results;
}

function setCachedSearch(query, results) {
    const key = String(query || "").trim().toLowerCase();
    searchCache.set(key, { timestamp: Date.now(), results });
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
            console.error("Web search failed:", { primary: primaryError?.message, fallback: fallbackError?.message });
            return [];
        }
    }

    if (Array.isArray(results) && results.length > 0) {
        setCachedSearch(query, results);
    }

    return Array.isArray(results) ? results : [];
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
            trusted: typeof item?.trusted === "boolean" ? item.trusted : sourceMeta.trusted,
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

    const selected = trusted.length > 0 ? [...trusted.slice(0, 2), ...untrusted.slice(0, 1)] : deduped.slice(0, 3);
    const selectedUrls = new Set(selected.map((item) => item.url));

    const enrichedSelected = await Promise.all(
        selected.map(async (item) => {
            if (item?.pageText && item.pageText.length > 500) {
                return { ...item, pageText: cleanPageText(item.pageText) };
            }
            const fetchedPageText = await fetchPageText(item.url);
            return { ...item, pageText: fetchedPageText || cleanPageText(item?.pageText || "") };
        })
    );

    const untouched = deduped
        .filter((item) => !selectedUrls.has(item.url))
        .map((item) => ({ ...item, pageText: cleanPageText(item?.pageText || "") }));

    return [...enrichedSelected, ...untouched];
}

function buildSearchContext(query, results) {
    if (!Array.isArray(results) || results.length === 0) return "";

    const deduped = dedupeResults(results);
    const ranked = [...deduped].sort((a, b) => (b.qualityScore || 0) - (a.qualityScore || 0));
    const trustedResults = ranked.filter((item) => item.trusted);
    const untrustedResults = ranked.filter((item) => !item.trusted);

    const finalResults = trustedResults.length > 0 ? [...trustedResults.slice(0, 3), ...untrustedResults.slice(0, 2)] : untrustedResults.slice(0, 5);
    if (finalResults.length === 0) return "";

    return finalResults
        .map((item, index) => {
            const sourceLabel = item.trusted ? `[Trusted Source ${index + 1}]` : `[Unverified Search Result ${index + 1}]`;
            return `${sourceLabel}
Title: ${item.title || "Untitled"}
URL: ${item.url || ""}
Snippet: ${String(item.content || "").slice(0, 400)}
Page Content:
${pickRelevantPassages(query, item.pageText, item.trusted ? 5 : 3)}`;
        })
        .join("\n\n");
}

function pickRelevantPassages(query, text, maxChunks = 3) {
    const parts = String(text || "").split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
    const keywords = String(query || "").toLowerCase().split(/\s+|，|。|、|,|\?/g).filter((x) => x && x.length > 1);

    const scored = parts.map((part) => {
        const lower = part.toLowerCase();
        const score = keywords.reduce((sum, kw) => sum + (lower.includes(kw) ? 1 : 0), 0);
        return { part, score };
    });

    return scored.sort((a, b) => b.score - a.score).slice(0, maxChunks).map((x) => x.part).join("\n\n");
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

    const cleaned = safeQuery.replace(/请用表格|整理成表格|整理成表|做成表格|按表格|告诉我|帮我|请你|请/g, "").replace(/对比一下|比较一下|对比|比较/g, "对比").replace(/\s+/g, " ").trim();

    if (cleaned) {
        pushQuery(cleaned);
        pushQuery(`${cleaned} 最新`);
        pushQuery(`${cleaned} 详细`);
    }

    if (queries.length === 0) {
        pushQuery(lang === "zh" ? safeQuery : safeQuery);
    }

    return queries.slice(0, 12);
}

module.exports = {
    performWebSearch,
    enrichSearchResults,
    buildSearchContext,
    buildSearchQueries,
    dedupeResults,
    SEARCH_CACHE_TTL_MS
};