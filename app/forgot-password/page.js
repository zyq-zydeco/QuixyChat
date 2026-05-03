"use client";

import { useState } from "react";
import { supabase } from "../../lib/supabase";

export default function ForgotPasswordPage() {
    const [email, setEmail] = useState("");
    const [verificationCode, setVerificationCode] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmNewPassword, setConfirmNewPassword] = useState("");
    const [step, setStep] = useState(1); // 1: enter email, 2: verify code, 3: reset password
    const [lang, setLang] = useState("en"); // en or zh

    const texts = {
        en: {
            title: "Forgot Password",
            emailPlaceholder: "Email",
            verificationCodePlaceholder: "Verification Code",
            newPasswordPlaceholder: "New Password",
            confirmPasswordPlaceholder: "Confirm New Password",
            submit: "Submit",
            verify: "Verify",
            reset: "Reset Password",
            backToLogin: "Back to Login",
            passwordHint: "Password must be at least 8 characters and include both letters and numbers",
            emailError: "Please enter a valid email address",
            passwordError: "Password does not meet requirements",
            confirmPasswordError: "Passwords do not match",
            verificationFailed: "Invalid verification code",
            resetSuccess: "Password reset successful!",
            sendingCode: "Sending verification code...",
            connectionFailed: "Supabase connection failed. Check URL/key in .env.local"
        },
        zh: {
            title: "忘记密码",
            emailPlaceholder: "邮箱",
            verificationCodePlaceholder: "验证码",
            newPasswordPlaceholder: "新密码",
            confirmPasswordPlaceholder: "确认新密码",
            submit: "提交",
            verify: "验证",
            reset: "重置密码",
            backToLogin: "返回登录",
            passwordHint: "密码长度必须大于8位字符，必须包含数字和字母",
            emailError: "请输入正确的邮箱格式",
            passwordError: "密码不符合要求",
            confirmPasswordError: "密码不一致，请重新输入",
            verificationFailed: "验证码无效",
            resetSuccess: "密码重置成功！",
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

    const handleSendCode = async () => {
        if (!isValidEmail(email)) {
            alert(currentTexts.emailError);
            return;
        }

        try {
            const { error } = await supabase.auth.resetPasswordForEmail(email, {
                redirectTo: window.location.origin
            });

            if (error) {
                alert(error.message);
                return;
            }

            setStep(2);
        } catch (err) {
            console.error("Send code error:", err);
            alert(currentTexts.connectionFailed);
        }
    };

    const handleVerify = async () => {
        try {
            const { error } = await supabase.auth.verifyOtp({
                email,
                token: verificationCode,
                type: 'email'
            });

            if (error) {
                alert(currentTexts.verificationFailed);
                return;
            }

            setStep(3);
        } catch (err) {
            console.error("Verification error:", err);
            alert(currentTexts.connectionFailed);
        }
    };

    const handleResetPassword = async () => {
        if (!isValidPassword(newPassword)) {
            alert(currentTexts.passwordError);
            return;
        }

        if (newPassword !== confirmNewPassword) {
            alert(currentTexts.confirmPasswordError);
            return;
        }

        try {
            // 使用updateUser更新密码
            const { error } = await supabase.auth.updateUser({
                password: newPassword
            });

            if (error) {
                alert(error.message);
                return;
            }

            alert(currentTexts.resetSuccess);
            window.location.href = "/login";
        } catch (err) {
            console.error("Reset password error:", err);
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

                {step === 1 && (
                    <>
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

                        <button
                            onClick={handleSendCode}
                            className="w-full bg-black text-white py-2 rounded"
                        >
                            {currentTexts.submit}
                        </button>

                        <div className="text-center">
                            <a href="/login" className="text-sm text-blue-500">
                                {currentTexts.backToLogin}
                            </a>
                        </div>
                    </>
                )}

                {step === 2 && (
                    <>
                        <div className="text-center mb-4">
                            <p>{currentTexts.sendingCode}</p>
                            <p className="mt-2">{`A verification code has been sent to ${email}`}</p>
                        </div>

                        <input
                            type="text"
                            placeholder={currentTexts.verificationCodePlaceholder}
                            value={verificationCode}
                            onChange={(e) => setVerificationCode(e.target.value)}
                            className="w-full p-2 border rounded"
                            maxLength={6}
                        />

                        <button
                            onClick={handleVerify}
                            className="w-full bg-black text-white py-2 rounded"
                        >
                            {currentTexts.verify}
                        </button>

                        <div className="text-center">
                            <a href="/login" className="text-sm text-blue-500">
                                {currentTexts.backToLogin}
                            </a>
                        </div>
                    </>
                )}

                {step === 3 && (
                    <>
                        <div className="space-y-1">
                            <input
                                type="password"
                                placeholder={currentTexts.newPasswordPlaceholder}
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                className={`w-full p-2 border rounded ${!isValidPassword(newPassword) && newPassword ? "border-red-500" : ""}`}
                            />
                            <p className="text-xs text-gray-500">{currentTexts.passwordHint}</p>
                        </div>

                        <div className="space-y-1">
                            <input
                                type="password"
                                placeholder={currentTexts.confirmPasswordPlaceholder}
                                value={confirmNewPassword}
                                onChange={(e) => setConfirmNewPassword(e.target.value)}
                                className={`w-full p-2 border rounded ${confirmNewPassword && newPassword !== confirmNewPassword ? "border-red-500" : ""}`}
                            />
                            {confirmNewPassword && newPassword !== confirmNewPassword && (
                                <p className="text-xs text-red-500">{currentTexts.confirmPasswordError}</p>
                            )}
                        </div>

                        <button
                            onClick={handleResetPassword}
                            className="w-full bg-black text-white py-2 rounded"
                        >
                            {currentTexts.reset}
                        </button>

                        <div className="text-center">
                            <a href="/login" className="text-sm text-blue-500">
                                {currentTexts.backToLogin}
                            </a>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}