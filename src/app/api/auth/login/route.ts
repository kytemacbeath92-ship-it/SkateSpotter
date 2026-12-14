import { cookies } from "next/headers";
import { createLocalSession, SESSION_COOKIE, sessionCookieOptions, verifyLocalLogin } from "@/lib/auth/local";
import { clampText, errorJson, json } from "@/lib/http";
import { ensureUser } from "@/lib/roles";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorJson("Invalid JSON");
  }
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const email = clampText(record.email, 120).toLowerCase();
  const password = typeof record.password === "string" ? record.password : "";
  if (!email.includes("@") || password.length < 1) {
    return errorJson("Email and password are required");
  }

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return errorJson("Supabase is not configured", 503);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) return errorJson("Invalid email or password", 401);
    const name =
      (typeof data.user.user_metadata?.display_name === "string" && data.user.user_metadata.display_name) ||
      email.split("@")[0] ||
      "Skater";
    const user = await ensureUser({
      userId: data.user.id,
      email: data.user.email ?? email,
      name,
    });
    return json({
      name: user.displayName,
      role: user.role,
      email: user.email,
      auth: "supabase" as const,
    });
  }

  const user = await verifyLocalLogin(email, password);
  if (!user) return errorJson("Invalid email or password", 401);
  const token = await createLocalSession(user.userId);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, sessionCookieOptions());
  return json({
    name: user.displayName,
    role: user.role,
    email: user.email,
    auth: "local" as const,
  });
}
