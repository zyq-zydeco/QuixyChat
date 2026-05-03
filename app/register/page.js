"use client";

import { useState } from "react";
import { supabase } from "../../lib/supabase";

export default function RegisterPage() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [lang, setLang] = useState("en"); // en or zh

    const texts = {
        en: {
            title: "Register",
            emailPlaceholder: "Email",
            passwordPlaceholder: "Password",
            confirmPasswordPlaceholder: "Confirm Password",
            verificationCodePlaceholder: "Verification Code",
            register: "Register",
            backToLogin: "Back to Login",
            passwordHint: "Password must be at least 8 characters and include both letters and numbers",
            emailError: "Please enter a valid email address",
            passwordError: "Password does not meet requirements",
            confirmPasswordError: "Passwords do not match",
            registerSuccess: "Registration successful!",
            verificationSuccess: "Verification successful!",
            verificationFailed: "Invalid verification code",
            sendingCode: "Sending verification code...",
            connectionFailed: "Supabase connection failed. Check URL/key in .env.local"
        },
        zh: {
            title: "注册",
            emailPlaceholder: "邮箱",
            passwordPlaceholder: "密码",
            confirmPasswordPlaceholder: "确认密码",
            verificationCodePlaceholder: "验证码",
            register: "注册",
            backToLogin: "返回登录",
            passwordHint: "密码长度必须大于8位字符，必须包含数字和字母",
            emailError: "请输入正确的邮箱格式",
            passwordError: "密码不符合要求",
            confirmPasswordError: "密码不一致，请重新输入",
            registerSuccess: "注册成功！",
            verificationSuccess: "验证成功！",
            verificationFailed: "验证码无效",
            sendingCode: "正在发送验证码...",
            connectionFailed: "Supabase连接失败，请检查.env.local中的URL/key"
        }
    };

    const currentTexts = texts[lang];

    const isValidEmail = (email) => {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return emailRegex.test(email);
    };

    const isValidPassword = (password) => {
        return password.length >= 8 && /[a-zA-Z]/.test(password) && /[0-9]/.test(password);
    };

    const handleRegister = async () => {
        if (!isValidEmail(email)) {
            alert(currentTexts.emailError);
            return;
        }

        if (!isValidPassword(password)) {
            alert(currentTexts.passwordError);
            return;
        }

        if (password !== confirmPassword) {
            alert(currentTexts.confirmPasswordError);
            return;
        }

        try {
            const response = await fetch("/api/auth/register", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, password })
            });

            const result = await response.json();

            if (!response.ok) {
                console.error("Register error:", result);
                if (result.error && result.error.includes("already registered")) {
                    alert(lang === "en" ? "This email is already registered, please login" : "此邮箱已经注册，请登录");
                } else {
                    alert(result.error || currentTexts.connectionFailed);
                }
                return;
            }

            alert(lang === "en" ? "Registration successful! You can now login." : "注册成功！您现在可以登录。");
            window.location.href = "/login";
        } catch (err) {
            console.error("Register error:", err);
            alert(currentTexts.connectionFailed);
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
                    className={`w-full p-2 border rounded ${!isValidEmail(email) && email ? "border-red-500" : ""}`}
                />
                {!isValidEmail(email) && email && (
                    <p className="text-xs text-red-500">{currentTexts.emailError}</p>
                )}

                <div className="space-y-1">
                    <input
                        type="password"
                        placeholder={currentTexts.passwordPlaceholder}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className={`w-full p-2 border rounded ${!isValidPassword(password) && password ? "border-red-500" : ""}`}
                    />
                    <p className="text-xs text-gray-500">{currentTexts.passwordHint}</p>
                </div>

                <div className="space-y-1">
                    <input
                        type="password"
                        placeholder={currentTexts.confirmPasswordPlaceholder}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className={`w-full p-2 border rounded ${confirmPassword && password !== confirmPassword ? "border-red-500" : ""}`}
                    />
                    {confirmPassword && password !== confirmPassword && (
                        <p className="text-xs text-red-500">{currentTexts.confirmPasswordError}</p>
                    )}
                </div>

                <button
                    onClick={handleRegister}
                    className="w-full bg-black text-white py-2 rounded"
                >
                    {currentTexts.register}
                </button>

                <div className="text-center">
                    <a href="/login" className="text-sm text-blue-500">
                        {currentTexts.backToLogin}
                    </a>
                </div>
            </div>
        </div>
    );
}