"use client";

import { useState } from "react";
import { supabase } from "../../lib/supabase";

export default function LoginPage() {
    console.log("SUPABASE_URL =", process.env.NEXT_PUBLIC_SUPABASE_URL);
    console.log("SUPABASE_KEY =", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [lang, setLang] = useState("en"); // en or zh

    const texts = {
        en: {
            title: "Login",
            emailPlaceholder: "Email",
            passwordPlaceholder: "Password",
            signIn: "Sign In",
            signUp: "Sign Up",
            passwordHint: "Password must be at least 8 characters and include both letters and numbers",
            signUpSuccess: "Sign up successful. Please check your email to confirm.",
            connectionFailed: "Supabase connection failed. Check URL/key in .env.local"
        },
        zh: {
            title: "登录",
            emailPlaceholder: "邮箱",
            passwordPlaceholder: "密码",
            signIn: "登录",
            signUp: "注册",
            passwordHint: "密码长度必须大于8位字符，必须包含数字和字母",
            signUpSuccess: "注册成功，请检查您的邮箱进行确认。",
            connectionFailed: "Supabase连接失败，请检查.env.local中的URL/key"
        }
    };

    const currentTexts = texts[lang];

    const handleSignIn = async () => {
        console.log("=== handleSignIn called ===");
        console.log("Email:", email);
        console.log("Password:", password ? "[REDACTED]" : "empty");
        
        if (!email || !password) {
            console.log("Email or password is empty");
            alert(lang === "en" ? "Please enter email and password" : "请输入邮箱和密码");
            return;
        }
        
        try {
            console.log("Attempting to sign in with Supabase client");
            const { data, error } = await supabase.auth.signInWithPassword({
                email,
                password,
            });

            console.log("signIn data:", data);
            console.log("signIn error:", error);

            if (error) {
                console.log("Error occurred:", error.message);
                if (error.message.includes("password") || error.message.includes("credentials") || error.message.includes("invalid")) {
                    console.log("Showing password error alert");
                    alert(lang === "en" ? "Password error, please re-enter" : "密码错误请重新输入");
                } else {
                    console.log("Showing general error alert");
                    alert(error.message);
                }
            } else {
                console.log("Sign in successful, redirecting to /");
                window.location.href = "/";
            }
        } catch (err) {
            console.error("signIn failed:", err);
            alert(currentTexts.connectionFailed);
        }
    };

    const handleSignUp = async () => {
        // 密码验证
        if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
            alert(currentTexts.passwordHint);
            return;
        }

        const { error } = await supabase.auth.signUp({
            email,
            password,
        });

        if (error) {
            alert(error.message);
        } else {
            alert(currentTexts.signUpSuccess);
        }
    };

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

                <input
                    type="email"
                    placeholder={currentTexts.emailPlaceholder}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full p-2 border rounded"
                />

                <input
                    type="password"
                    placeholder={currentTexts.passwordPlaceholder}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full p-2 border rounded"
                />

                <button
                    onClick={() => {
                        console.log("Login button clicked");
                        handleSignIn();
                    }}
                    className="w-full bg-black text-white py-2 rounded hover:bg-gray-800 transition"
                >
                    {currentTexts.signIn}
                </button>

                <div className="text-center text-sm">
                    {lang === "en" ? (
                        <span>Don't have an account? <a href="/register" className="text-blue-500">Register</a></span>
                    ) : (
                        <span>还没有账号？<a href="/register" className="text-blue-500">去注册</a></span>
                    )}
                </div>

                <div className="text-center text-sm">
                    <a href="/forgot-password" className="text-blue-500">{lang === "en" ? "Forgot password?" : "忘记密码？"}</a>
                </div>
            </div>
        </div>
    );
}