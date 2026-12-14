import { cookies } from "next/headers";
import { destroyLocalSession, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth/local";
import { json } from "@/lib/http";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST() {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (supabase) await supabase.auth.signOut();
    return json({ ok: true });
  }
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value ?? "";
  await destroyLocalSession(token);
  store.set(SESSION_COOKIE, "", { ...sessionCookieOptions(), maxAge: 0 });
  return json({ ok: true });
}
