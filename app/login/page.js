"use client";

import { useState } from "react";
import { supabase, signInWithEmail } from "../../lib/supabase";

export default function LoginPage() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [lang, setLang] = useState("zh");
    const [isLoading, setIsLoading] = useState(false);

    const texts = {
        en: {
            title: "Login",
            emailPlaceholder: "Email",
            passwordPlaceholder: "Password",
            signIn: "Sign In",
            signUp: "Sign Up",
            passwordHint: "Password must be at least 8 characters and include both letters and numbers",
            signUpSuccess: "Sign up successful. Please check your email to confirm.",
            connectionFailed: "Connection failed. Please try again later.",
            emailRequired: "Please enter email",
            passwordRequired: "Please enter password",
            loginSuccess: "Login successful!",
            unknownError: "An unknown error occurred"
        },
        zh: {
            title: "登录",
            emailPlaceholder: "邮箱",
            passwordPlaceholder: "密码",
            signIn: "登录",
            signUp: "注册",
            passwordHint: "密码长度必须大于8位字符，必须包含数字和字母",
            signUpSuccess: "注册成功，请检查您的邮箱进行确认。",
            connectionFailed: "连接失败，请稍后重试。",
            emailRequired: "请输入邮箱",
            passwordRequired: "请输入密码",
            loginSuccess: "登录成功！",
            unknownError: "发生未知错误"
        }
    };

    const currentTexts = texts[lang];

    const handleSignIn = async () => {
        console.log("=== handleSignIn called ===");
        
        if (!email) {
            alert(currentTexts.emailRequired);
            return;
        }
        
        if (!password) {
            alert(currentTexts.passwordRequired);
            return;
        }

        setIsLoading(true);
        
        try {
            console.log("Attempting to sign in:", { email });
            
            const result = await signInWithEmail(email, password);
            
            if (result.success) {
                console.log("Sign in successful");
                alert(currentTexts.loginSuccess);
                window.location.href = "/";
            } else {
                console.error("Sign in failed:", result.error);
                
                if (result.error.includes("NetworkError") || result.error.includes("Failed to fetch")) {
                    alert(currentTexts.connectionFailed);
                } else if (result.error.includes("password") || result.error.includes("credentials")) {
                    alert(lang === "en" ? "Incorrect email or password" : "邮箱或密码错误");
                } else {
                    alert(result.error || currentTexts.unknownError);
                }
            }
        } catch (error) {
            console.error("Unexpected error:", error);
            alert(currentTexts.connectionFailed);
        } finally {
            setIsLoading(false);
        }
    };

    const handleSignUp = async () => {
        if (!email) {
            alert(currentTexts.emailRequired);
            return;
        }
        
        if (!password) {
            alert(currentTexts.passwordRequired);
            return;
        }

        if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
            alert(currentTexts.passwordHint);
            return;
        }

        setIsLoading(true);
        
        try {
            const { error } = await supabase.auth.signUp({
                email,
                password,
            });

            if (error) {
                if (error.message.includes("already registered")) {
                    alert(lang === "en" ? "Email already registered, please login" : "此邮箱已注册，请登录");
                } else {
                    alert(error.message);
                }
            } else {
                alert(currentTexts.signUpSuccess);
                setEmail("");
                setPassword("");
            }
        } catch (error) {
            console.error("Sign up error:", error);
            alert(currentTexts.connectionFailed);
        } finally {
            setIsLoading(false);
        }
    };

    const handleKeyPress = (e) => {
        if (e.key === "Enter") {
            handleSignIn();
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50">
            <div className="bg-white p-8 rounded-2xl shadow-xl w-full max-w-md mx-4">
                <div className="flex justify-center gap-4 mb-6">
                    <button
                        onClick={() => setLang("en")}
                        className={`px-4 py-2 rounded-lg transition ${
                            lang === "en" ? "bg-blue-500 text-white" : "bg-gray-100 text-gray-700"
                        }`}
                    >
                        English
                    </button>
                    <button
                        onClick={() => setLang("zh")}
                        className={`px-4 py-2 rounded-lg transition ${
                            lang === "zh" ? "bg-blue-500 text-white" : "bg-gray-100 text-gray-700"
                        }`}
                    >
                        简体中文
                    </button>
                </div>

                <h2 className="text-2xl font-bold text-center mb-6 text-gray-800">
                    {currentTexts.title}
                </h2>

                <div className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {currentTexts.emailPlaceholder}
                        </label>
                        <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder={currentTexts.emailPlaceholder}
                            className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {currentTexts.passwordPlaceholder}
                        </label>
                        <input
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            onKeyPress={handleKeyPress}
                            placeholder={currentTexts.passwordPlaceholder}
                            className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition"
                        />
                    </div>

                    <button
                        onClick={handleSignIn}
                        disabled={isLoading}
                        className="w-full bg-blue-500 text-white py-3 rounded-lg font-medium hover:bg-blue-600 transition disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {isLoading ? (lang === "en" ? "Loading..." : "加载中...") : currentTexts.signIn}
                    </button>

                    <button
                        onClick={() => (window.location.href = "/forgot-password")}
                        className="w-full text-gray-500 hover:text-gray-700 transition text-sm"
                    >
                        {lang === "en" ? "Forgot password?" : "忘记密码？"}
                    </button>
                </div>

                <div className="mt-6 text-center">
                    <span className="text-gray-600">
                        {lang === "en" ? "Don't have an account? " : "还没有账户？"}
                    </span>
                    <button
                        onClick={handleSignUp}
                        disabled={isLoading}
                        className="text-blue-500 hover:text-blue-700 font-medium transition disabled:opacity-50"
                    >
                        {currentTexts.signUp}
                    </button>
                </div>
            </div>
        </div>
    );
}