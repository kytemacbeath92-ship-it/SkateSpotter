import { errorJson } from "@/lib/http";
import { isSupabaseConfigured, publicAppOrigin } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isSupabaseConfigured()) {
    return errorJson("Google sign-in needs Supabase. Enable the Google provider in the Supabase dashboard.", 501);
  }
  const supabase = await createSupabaseServerClient();
  if (!supabase) return errorJson("Supabase is not configured", 503);
  const redirectTo = `${publicAppOrigin(request)}/auth/callback`;
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error || !data.url) {
    return errorJson(
      error?.message ||
        "Google sign-in is not enabled. In Supabase: Authentication → Providers → Google → Enable.",
      400,
    );
  }
  return Response.redirect(data.url, 302);
}
