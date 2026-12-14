import { cookies } from "next/headers";
import { createLocalSession, createLocalUser, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth/local";
import { clampText, errorJson, json } from "@/lib/http";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ensureUser } from "@/lib/roles";

export const dynamic = "force-dynamic";

function parseBody(body: unknown) {
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const email = clampText(record.email, 120).toLowerCase();
  const password = typeof record.password === "string" ? record.password : "";
  const name = clampText(record.name, 40);
  return { email, password, name };
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorJson("Invalid JSON");
  }
  const { email, password, name } = parseBody(body);
  if (!email.includes("@")) return errorJson("Enter a valid email");
  if (password.length < 8) return errorJson("Password must be at least 8 characters");
  if (name.length < 2) return errorJson("Name must be at least 2 characters");

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return errorJson("Supabase is not configured", 503);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: name } },
    });
    if (error) return errorJson(error.message, 400);
    if (!data.user) return errorJson("Could not create account", 400);
    const user = await ensureUser({ userId: data.user.id, email, name });
    if (!data.session) {
      return json({
        needsConfirmation: true,
        name: user.displayName,
        role: user.role,
        email: user.email,
      });
    }
    return json({
      name: user.displayName,
      role: user.role,
      email: user.email,
      auth: "supabase" as const,
    });
  }

  const created = await createLocalUser({ email, password, name });
  if ("error" in created) return errorJson(created.error, created.status);
  const token = await createLocalSession(created.userId);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, sessionCookieOptions());
  return json({
    name: created.displayName,
    role: created.role,
    email: created.email,
    auth: "local" as const,
  });
}
