import "server-only";
import { cookies } from "next/headers";
import { readCookie } from "./auth/cookies";
import { SESSION_COOKIE } from "./auth/paths";
import { userFromSessionToken } from "./auth/local";
import { errorJson } from "./http";
import { ensureUser, setDisplayName as saveDisplayName, type Role } from "./roles";
import { isSupabaseConfigured } from "./supabase/env";
import { createSupabaseServerClient } from "./supabase/server";

export type Viewer = {
  id: string;
  name: string;
  email: string;
  role: Role;
  auth: "supabase" | "local";
};

export async function getViewer(request?: Request): Promise<Viewer | null> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return null;
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    const email = data.user.email?.trim().toLowerCase() ?? "";
    const meta = data.user.user_metadata ?? {};
    const name =
      (typeof meta.display_name === "string" && meta.display_name) ||
      (typeof meta.full_name === "string" && meta.full_name) ||
      (typeof meta.name === "string" && meta.name) ||
      email.split("@")[0] ||
      "Skater";
    const user = await ensureUser({ userId: data.user.id, name, email });
    return {
      id: user.userId,
      name: user.displayName,
      email: user.email,
      role: user.role,
      auth: "supabase",
    };
  }

  const token = await sessionToken(request);
  const user = await userFromSessionToken(token);
  if (!user) return null;
  return {
    id: user.userId,
    name: user.displayName,
    email: user.email,
    role: user.role,
    auth: "local",
  };
}

async function sessionToken(request?: Request): Promise<string> {
  if (request) return readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  try {
    const store = await cookies();
    return store.get(SESSION_COOKIE)?.value ?? "";
  } catch {
    return "";
  }
}

export async function requireViewer(request: Request): Promise<Viewer | Response> {
  const viewer = await getViewer(request);
  if (!viewer) return errorJson("unauthorized", 401);
  return viewer;
}

export async function requireSignedIn(request: Request): Promise<Response | null> {
  const viewer = await requireViewer(request);
  return viewer instanceof Response ? viewer : null;
}

export async function setDisplayName(userId: string, name: string) {
  return saveDisplayName(userId, name);
}
