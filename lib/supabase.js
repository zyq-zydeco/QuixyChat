import { createClient } from "@supabase/supabase-js";

const isBrowser = typeof window !== 'undefined';

export const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
        auth: {
            flowType: 'pkce',
            redirectTo: isBrowser ? window.location.origin : undefined,
            autoRefreshToken: true,
            persistSession: true
        }
    }
);