import { createClient } from "@supabase/supabase-js";

const isBrowser = typeof window !== 'undefined';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
    console.error("Supabase URL or ANON_KEY is missing!");
}

export const supabase = createClient(
    supabaseUrl,
    supabaseAnonKey,
    {
        auth: {
            flowType: 'pkce',
            redirectTo: isBrowser ? window.location.origin : undefined,
            autoRefreshToken: true,
            persistSession: true,
            storage: isBrowser ? window.localStorage : undefined
        }
    }
);

export async function signInWithEmail(email, password) {
    try {
        console.log("Attempting sign in:", { email });
        
        if (!supabaseUrl || !supabaseAnonKey) {
            throw new Error("Supabase configuration missing");
        }

        const { data, error } = await supabase.auth.signInWithPassword({
            email,
            password,
        });

        if (error) {
            console.error("Sign in error:", error);
            throw error;
        }

        console.log("Sign in successful:", data);
        return { success: true, data };
    } catch (error) {
        console.error("Sign in failed:", error);
        return { success: false, error: error.message || "Unknown error" };
    }
}