export const PLAN_CONFIG = {
    free: {
        key: "free",
        priceMonthly: 0,
        monthlyWritingTokens: "100K",
        codeCompletions: "500/mo",
        speed: "standard",
        badgeEn: "Free",
        badgeZh: "免费版",
    },
    basic: {
        key: "basic",
        priceMonthly: 6.9,
        monthlyWritingTokens: "1M",
        codeCompletions: "5,000/mo",
        speed: "standard",
        badgeEn: "Basic",
        badgeZh: "基础版",
    },
    pro: {
        key: "pro",
        priceMonthly: 15.9,
        monthlyWritingTokens: "5M",
        codeCompletions: "20,000/mo",
        speed: "priority",
        badgeEn: "Pro",
        badgeZh: "专业版",
    },
    premium: {
        key: "premium",
        priceMonthly: 34.9,
        monthlyWritingTokens: "20M",
        codeCompletions: "Unlimited",
        speed: "fastest",
        badgeEn: "Premium",
        badgeZh: "旗舰版",
    },
};

export const PLAN_LIMITS = {
    free: { messages: 10 },
    basic: { messages: 200 },
    pro: { messages: 1000 },
    premium: { messages: Infinity },
};