"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PLAN_CONFIG } from "../../lib/plans";
import { supabase } from "../../lib/supabase";

export default function PricingPage() {
    const router = useRouter();
    const [lang, setLang] = useState("en");
    const [user, setUser] = useState(null);
    const [selectedPlan, setSelectedPlan] = useState(null);
    const [showPaymentModal, setShowPaymentModal] = useState(false);
    const [paymentMethod, setPaymentMethod] = useState(null);
    const [showQRCode, setShowQRCode] = useState(false);
    const [paymentStatus, setPaymentStatus] = useState("pending");

    useEffect(() => {
        const savedLang = localStorage.getItem("quixy_lang");
        if (savedLang) {
            setLang(savedLang);
        }

        // Get current user
        const syncUser = async () => {
            try {
                const { data, error } = await supabase.auth.getUser();
                if (error) {
                    // 只在开发模式下显示认证错误
                    if (process.env.NODE_ENV === 'development') {
                        console.error("Auth error:", error);
                    }
                    // 锁竞争错误，跳过处理，保持当前状态
                    if (error.message.includes('Lock') || error.message.includes('lock')) {
                        return;
                    }
                } else {
                    setUser(data.user);
                }
            } catch (err) {
                // 只在开发模式下显示同步用户错误
                if (process.env.NODE_ENV === 'development') {
                    console.error("Sync user error:", err);
                }
                // 锁竞争错误，跳过处理，保持当前状态
                if (err.message && (err.message.includes('Lock') || err.message.includes('lock'))) {
                    return;
                }
            }
        };

        syncUser();
    }, []);

    useEffect(() => {
        localStorage.setItem("quixy_lang", lang);
    }, [lang]);

    const plans = useMemo(
        () => [
            {
                ...PLAN_CONFIG.free,
                name: lang === "en" ? "Free" : "免费版",
                description:
                    lang === "en"
                        ? "A lightweight plan for trying Quixy."
                        : "适合初次体验 Quixy 的轻量方案。",
                tokensLabel:
                    lang === "en"
                        ? `${PLAN_CONFIG.free.monthlyWritingTokens} writing tokens / month`
                        : `每月 ${PLAN_CONFIG.free.monthlyWritingTokens} 写作 token`,
                codeLabel:
                    lang === "en"
                        ? `${PLAN_CONFIG.free.codeCompletions} code completions`
                        : `代码补全 ${PLAN_CONFIG.free.codeCompletions}`,
                speedLabel:
                    lang === "en" ? "Standard response speed" : "标准响应速度",
                cta: lang === "en" ? "Current entry plan" : "当前入门方案",
            },
            {
                ...PLAN_CONFIG.basic,
                name: lang === "en" ? "Basic" : "基础版",
                description:
                    lang === "en"
                        ? "For everyday writing and coding tasks."
                        : "适合日常写作与代码任务。",
                tokensLabel:
                    lang === "en"
                        ? `${PLAN_CONFIG.basic.monthlyWritingTokens} writing tokens / month`
                        : `每月 ${PLAN_CONFIG.basic.monthlyWritingTokens} 写作 token`,
                codeLabel:
                    lang === "en"
                        ? `${PLAN_CONFIG.basic.codeCompletions} code completions`
                        : `代码补全 ${PLAN_CONFIG.basic.codeCompletions}`,
                speedLabel:
                    lang === "en" ? "Standard response speed" : "标准响应速度",
                cta: lang === "en" ? "Choose Basic" : "选择基础版",
            },
            {
                ...PLAN_CONFIG.pro,
                name: lang === "en" ? "Pro" : "专业版",
                description:
                    lang === "en"
                        ? "For advanced users who need more usage."
                        : "适合需要更高配额的进阶用户。",
                tokensLabel:
                    lang === "en"
                        ? `${PLAN_CONFIG.pro.monthlyWritingTokens} writing tokens / month`
                        : `每月 ${PLAN_CONFIG.pro.monthlyWritingTokens} 写作 token`,
                codeLabel:
                    lang === "en"
                        ? `${PLAN_CONFIG.pro.codeCompletions} code completions`
                        : `代码补全 ${PLAN_CONFIG.pro.codeCompletions}`,
                speedLabel:
                    lang === "en" ? "Priority response queue" : "优先响应队列",
                cta: lang === "en" ? "Choose Pro" : "选择专业版",
                highlight: true,
            },
            {
                ...PLAN_CONFIG.premium,
                name: lang === "en" ? "Premium" : "旗舰版",
                description:
                    lang === "en"
                        ? "For power users who want the fastest experience."
                        : "适合追求高速体验的重度用户。",
                tokensLabel:
                    lang === "en"
                        ? `${PLAN_CONFIG.premium.monthlyWritingTokens} writing tokens / month`
                        : `每月 ${PLAN_CONFIG.premium.monthlyWritingTokens} 写作 token`,
                codeLabel:
                    lang === "en"
                        ? `${PLAN_CONFIG.premium.codeCompletions} code completions`
                        : `代码补全 ${PLAN_CONFIG.premium.codeCompletions}`,
                speedLabel:
                    lang === "en" ? "Fastest response speed" : "极速响应速度",
                cta: lang === "en" ? "Choose Premium" : "选择旗舰版",
            },
        ],
        [lang]
    );

    const handlePlanSelect = (plan) => {
        if (plan.key === "free") {
            // Free plan doesn't require payment
            alert(lang === "en" ? "Free plan activated" : "免费版已激活");
            return;
        }
        
        if (!user) {
            alert(lang === "en" ? "Please login first" : "请先登录");
            router.push("/login");
            return;
        }
        
        setSelectedPlan(plan);
        setShowPaymentModal(true);
        setPaymentMethod(null);
        setShowQRCode(false);
        setPaymentStatus("pending");
    };

    const handlePaymentMethodSelect = (method) => {
        setPaymentMethod(method);
        setShowQRCode(true);
    };

    const handlePaymentComplete = async () => {
        if (!user || !selectedPlan) return;
        
        try {
            // Calculate end date (1 month from now)
            const endDate = new Date();
            endDate.setMonth(endDate.getMonth() + 1);
            
            // Check if user already has an active subscription
            const { data: existingSubs, error: fetchError } = await supabase
                .from("subscriptions")
                .select("*")
                .eq("user_id", user.id)
                .eq("status", "active")
                .single();
            
            if (fetchError && fetchError.code !== "PGRST116") {
                console.error("Fetch subscription error:", fetchError);
                alert(lang === "en" ? "Error checking subscription status" : "检查订阅状态失败");
                return;
            }
            
            let subscriptionData;
            if (existingSubs) {
                // Extend existing subscription
                const newEndDate = new Date(existingSubs.end_date);
                newEndDate.setMonth(newEndDate.getMonth() + 1);
                
                const { data, error } = await supabase
                    .from("subscriptions")
                    .update({
                        plan: selectedPlan.key,
                        end_date: newEndDate.toISOString(),
                    })
                    .eq("id", existingSubs.id)
                    .select()
                    .single();
                
                if (error) {
                    console.error("Update subscription error:", error);
                    alert(lang === "en" ? "Error updating subscription" : "更新订阅失败");
                    return;
                }
                subscriptionData = data;
            } else {
                // Create new subscription
                const { data, error } = await supabase
                    .from("subscriptions")
                    .insert({
                        user_id: user.id,
                        plan: selectedPlan.key,
                        start_date: new Date().toISOString(),
                        end_date: endDate.toISOString(),
                        status: "active",
                    })
                    .select()
                    .single();
                
                if (error) {
                    console.error("Create subscription error:", error);
                    alert(lang === "en" ? "Error creating subscription" : "创建订阅失败");
                    return;
                }
                subscriptionData = data;
            }
            
            setPaymentStatus("success");
            setTimeout(() => {
                setShowPaymentModal(false);
                alert(lang === "en" ? "Payment successful! Subscription activated." : "支付成功！订阅已激活。");
                // Refresh page to update subscription status
                router.refresh();
            }, 2000);
        } catch (err) {
            console.error("Payment complete error:", err);
            alert(lang === "en" ? "Error processing payment" : "处理支付失败");
        }
    };

    return (
        <div className="min-h-screen bg-gray-50">
            <div className="mx-auto max-w-6xl px-6 py-8">
                <div className="flex items-center justify-between gap-4">
                    <button
                        onClick={() => router.push("/")}
                        className="rounded-full border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 transition"
                    >
                        {lang === "en" ? "← Back" : "← 返回"}
                    </button>

                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => setLang("en")}
                            className={`px-3 py-1.5 rounded-lg border text-sm transition ${
                                lang === "en"
                                    ? "bg-black text-white border-black"
                                    : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                            }`}
                        >
                            English
                        </button>
                        <button
                            onClick={() => setLang("zh")}
                            className={`px-3 py-1.5 rounded-lg border text-sm transition ${
                                lang === "zh"
                                    ? "bg-black text-white border-black"
                                    : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                            }`}
                        >
                            简体中文
                        </button>
                    </div>
                </div>

                <div className="mt-12 text-center">
                    <div className="text-sm font-medium text-blue-600">
                        {lang === "en" ? "Pricing" : "定价方案"}
                    </div>
                    <h1 className="mt-3 text-4xl font-semibold text-gray-900">
                        {lang === "en"
                            ? "Choose the plan that fits you"
                            : "选择适合你的方案"}
                    </h1>
                    <p className="mt-4 text-base text-gray-500 max-w-2xl mx-auto leading-7">
                        {lang === "en"
                            ? "Start free, upgrade when you need more writing capacity, code completions, and faster response speed."
                            : "你可以先免费开始使用，在需要更多写作额度、代码补全次数和更快响应速度时再升级。"}
                    </p>
                </div>

                <div className="mt-12 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
                    {plans.map((plan) => (
                        <div
                            key={plan.key}
                            className={`rounded-3xl border bg-white p-6 shadow-sm transition ${
                                plan.highlight
                                    ? "border-black shadow-md"
                                    : "border-gray-200"
                            }`}
                        >
                            <div className="flex items-center justify-between">
                                <div className="text-xl font-semibold text-gray-900">
                                    {plan.name}
                                </div>
                                {plan.highlight && (
                                    <div className="rounded-full bg-black px-3 py-1 text-xs text-white">
                                        {lang === "en" ? "Popular" : "推荐"}
                                    </div>
                                )}
                            </div>

                            <div className="mt-4">
                <span className="text-4xl font-semibold text-gray-900">
                  ${plan.priceMonthly}
                </span>
                                <span className="ml-1 text-sm text-gray-500">
                  {lang === "en" ? "/ month" : "/ 月"}
                </span>
                            </div>

                            <p className="mt-4 text-sm text-gray-500 leading-6 min-h-[48px]">
                                {plan.description}
                            </p>

                            <div className="mt-6 space-y-3 text-sm text-gray-700">
                                <div className="rounded-xl bg-gray-50 px-3 py-3 border border-gray-200">
                                    {plan.tokensLabel}
                                </div>
                                <div className="rounded-xl bg-gray-50 px-3 py-3 border border-gray-200">
                                    {plan.codeLabel}
                                </div>
                                <div className="rounded-xl bg-gray-50 px-3 py-3 border border-gray-200">
                                    {plan.speedLabel}
                                </div>
                            </div>

                            <button
                                onClick={() => handlePlanSelect(plan)}
                                className={`mt-8 w-full rounded-2xl px-4 py-3 text-sm font-medium transition ${
                                    plan.highlight
                                        ? "bg-black text-white hover:opacity-90"
                                        : "border border-gray-300 bg-white text-gray-800 hover:bg-gray-50"
                                }`}
                            >
                                {plan.cta}
                            </button>
                        </div>
                    ))}
                </div>
            </div>

            {/* Payment Modal */}
            {showPaymentModal && selectedPlan && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-2xl max-w-md w-full p-6">
                        <h2 className="text-xl font-semibold text-gray-900 mb-4">
                            {lang === "en" ? `Payment for ${selectedPlan.name}` : `支付 ${selectedPlan.name}`}
                        </h2>
                        <p className="text-gray-600 mb-6">
                            {lang === "en" ? `Amount: $${selectedPlan.priceMonthly}/month` : `金额：${selectedPlan.priceMonthly}元/月`}
                        </p>

                        {!showQRCode ? (
                            <div className="space-y-4">
                                <button
                                    onClick={() => handlePaymentMethodSelect("paypal")}
                                    className="w-full flex items-center justify-center gap-3 border border-gray-300 rounded-xl px-4 py-3 hover:bg-gray-50 transition"
                                >
                                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                        <path d="M12 2C6.48 2 2 6.48 2 12C2 17.52 6.48 22 12 22C17.52 22 22 17.52 22 12C22 6.48 17.52 2 12 2ZM10.67 16.67C9.29 16.67 8.11 15.59 8 14.22C8 13.87 8.04 13.54 8.11 13.22C7.03 13.71 5.92 14 4.78 14C4.52 14 4.26 13.97 4 13.92V16.67H2.33V10.92C2.33 7.83 4.5 5.67 7.58 5.67C9.17 5.67 10.58 6.33 11.67 7.33V8.67H9.67C9.17 8.67 8.67 9.17 8.67 9.67C8.67 10.17 9.17 10.67 9.67 10.67H12C13.33 10.67 14.33 9.67 14.33 8.33C14.33 7.33 13.5 6.5 12.5 6.5C11.33 6.5 10.33 7.17 10.17 8.33H7.83C7.89 7.5 8.67 6.83 9.58 6.83C11.25 6.83 12.67 7.83 12.67 9.33C12.67 11 11.33 12 10 12.33V13.67H15C15.5 13.67 16 14.17 16 14.67C16 15.17 15.5 15.67 15 15.67H12.67V16.67H10.67Z" fill="#0070BA"/>
                                    </svg>
                                    <span className="font-medium">PayPal</span>
                                </button>
                                <button
                                    onClick={() => handlePaymentMethodSelect("alipay")}
                                    className="w-full flex items-center justify-center gap-3 border border-gray-300 rounded-xl px-4 py-3 hover:bg-gray-50 transition"
                                >
                                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                        <path d="M12 2C6.48 2 2 6.48 2 12C2 17.52 6.48 22 12 22C17.52 22 22 17.52 22 12C22 6.48 17.52 2 12 2ZM16.17 14.58C16.17 15.33 15.5 15.92 14.75 15.92C14 15.92 13.33 15.33 13.33 14.58C13.33 13.83 14 13.25 14.75 13.25C15.5 13.25 16.17 13.83 16.17 14.58ZM9.25 14.58C9.25 15.33 8.58 15.92 7.83 15.92C7.08 15.92 6.42 15.33 6.42 14.58C6.42 13.83 7.08 13.25 7.83 13.25C8.58 13.25 9.25 13.83 9.25 14.58ZM16.17 10.42C16.17 11.17 15.5 11.75 14.75 11.75C14 11.75 13.33 11.17 13.33 10.42C13.33 9.67 14 9.08 14.75 9.08C15.5 9.08 16.17 9.67 16.17 10.42ZM9.25 10.42C9.25 11.17 8.58 11.75 7.83 11.75C7.08 11.75 6.42 11.17 6.42 10.42C6.42 9.67 7.08 9.08 7.83 9.08C8.58 9.08 9.25 9.67 9.25 10.42Z" fill="#1677FF"/>
                                    </svg>
                                    <span className="font-medium">支付宝</span>
                                </button>
                            </div>
                        ) : (
                            <div className="text-center">
                                {paymentMethod === "paypal" && (
                                    <div className="mb-4">
                                        <img 
                                            src="https://img.paypal.com/webapps/mpp/logos/logo-paypal-color.png" 
                                            alt="PayPal" 
                                            className="h-12 mx-auto mb-4"
                                        />
                                        <div className="bg-white p-6 rounded-lg border border-gray-200 inline-block">
                                            <p className="text-sm text-gray-600 mb-2">{lang === "en" ? "Scan to pay" : "扫码支付"}</p>
                                            <p className="font-medium mb-4">${selectedPlan.priceMonthly}</p>
                                            <img 
                                                src="/images/PayPal.jpg" 
                                                alt="PayPal QR Code" 
                                                className="w-48 h-48 object-contain"
                                            />
                                        </div>
                                    </div>
                                )}
                                {paymentMethod === "alipay" && (
                                    <div className="mb-4">
                                        <img 
                                            src="https://img.alicdn.com/imgextra/i4/O1CN0171V97F1vZg4xO4M5b_!!6000000003464-2-tps-88-31.png" 
                                            alt="Alipay" 
                                            className="h-8 mx-auto mb-4"
                                        />
                                        <div className="bg-white p-6 rounded-lg border border-gray-200 inline-block">
                                            <p className="text-sm text-gray-600 mb-2">{lang === "en" ? "Scan to pay" : "扫码支付"}</p>
                                            <p className="font-medium mb-4">{selectedPlan.priceMonthly}元</p>
                                            <img 
                                                src="/images/Alipay.jpg" 
                                                alt="Alipay QR Code" 
                                                className="w-48 h-48 object-contain"
                                            />
                                        </div>
                                    </div>
                                )}
                                
                                <div className="mt-6 space-y-3">
                                    <p className="text-sm text-gray-500">
                                        {lang === "en" 
                                            ? "Please scan the QR code to complete payment. After payment, click 'I have paid'" 
                                            : "请扫描二维码完成支付。支付后，点击'我已支付'"
                                        }
                                    </p>
                                    <button
                                        onClick={handlePaymentComplete}
                                        className="w-full bg-black text-white py-3 rounded-xl hover:opacity-90 transition"
                                    >
                                        {lang === "en" ? "I have paid" : "我已支付"}
                                    </button>
                                    <button
                                        onClick={() => setShowPaymentModal(false)}
                                        className="w-full border border-gray-300 py-3 rounded-xl hover:bg-gray-50 transition"
                                    >
                                        {lang === "en" ? "Cancel" : "取消"}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}