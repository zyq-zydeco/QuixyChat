"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../../lib/supabase";

export default function VerifyPage() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [success, setSuccess] = useState(false);
    const [lang, setLang] = useState("en"); // en or zh

    const texts = {
        en: {
            title: "Email Verification",
            loading: "Verifying your email...",
            success: "Email verification successful!",
            error: "Verification failed. Please try again.",
            backToLogin: "Back to Login",
            connectionFailed: "Supabase connection failed. Check URL/key in .env.local"
        },
        zh: {
            title: "邮箱验证",
            loading: "正在验证您的邮箱...",
            success: "邮箱验证成功！",
            error: "验证失败，请重试。",
            backToLogin: "返回登录",
            connectionFailed: "Supabase连接失败，请检查.env.local中的URL/key"
        }
    };

    const currentTexts = texts[lang];

    useEffect(() => {
        const verifyEmail = async () => {
            try {
                // 获取URL参数
                const urlParams = new URLSearchParams(window.location.search);
                const tokenHash = urlParams.get('token_hash');
                const type = urlParams.get('type');

                if (tokenHash && type === 'email') {
                    const { error } = await supabase.auth.verifyOtp({
                        token_hash: tokenHash,
                        type: 'email'
                    });

                    if (error) {
                        setError(error.message);
                    } else {
                        setSuccess(true);
                    }
                } else {
                    setError("Invalid verification link");
                }
            } catch (err) {
                console.error("Verification error:", err);
                setError(currentTexts.connectionFailed);
            } finally {
                setLoading(false);
            }
        };

        verifyEmail();
    }, [currentTexts.connectionFailed]);

    return (
        <div className="min-h-screen flex items-center justify-center bg-gray-100">
            <div className="bg-white p-8 rounded-xl shadow w-96 space-y-4">
                <div className="flex justify-between items-center">
                    <h1 className="text-xl font-semibold">{currentTexts.title}</h1>
                    <div className="flex gap-2">
                        <button
                            onClick={() => setLang("en")}
                            className={`px-3 py-1 rounded ${lang === "en" ? "bg-black text-white" : "border"}`}
                        >
                            English
                        </button>
                        <button
                            onClick={() => setLang("zh")}
                            className={`px-3 py-1 rounded ${lang === "zh" ? "bg-black text-white" : "border"}`}
                        >
                            简体中文
                        </button>
                    </div>
                </div>

                {loading ? (
                    <div className="text-center py-8">
                        <p>{currentTexts.loading}</p>
                    </div>
                ) : success ? (
                    <div className="text-center py-8">
                        <p className="text-green-500 font-semibold">{currentTexts.success}</p>
                        <a href="/login" className="block mt-4 text-blue-500">
                            {currentTexts.backToLogin}
                        </a>
                    </div>
                ) : (
                    <div className="text-center py-8">
                        <p className="text-red-500">{error || currentTexts.error}</p>
                        <a href="/login" className="block mt-4 text-blue-500">
                            {currentTexts.backToLogin}
                        </a>
                    </div>
                )}
            </div>
        </div>
    );
}