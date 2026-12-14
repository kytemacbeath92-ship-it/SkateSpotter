import "server-only";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { isSupabaseConfigured, supabaseAnonKey, supabaseServiceRoleKey, supabaseUrl } from "./env";

type CookieToSet = { name: string; value: string; options: CookieOptions };

export async function createSupabaseServerClient() {
  if (!isSupabaseConfigured()) return null;
  const store = await cookies();
  return createServerClient(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      getAll() {
        return store.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        try {
          for (const cookie of cookiesToSet) {
            store.set(cookie.name, cookie.value, cookie.options);
          }
        } catch {
          // Server Components cannot set cookies; middleware refreshes the session.
        }
      },
    },
  });
}

export function createSupabaseServiceClient() {
  const key = supabaseServiceRoleKey();
  if (!isSupabaseConfigured() || key === "") return null;
  return createServerClient(supabaseUrl(), key, {
    cookies: {
      getAll() {
        return [];
      },
      setAll() {},
    },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
