import { json } from "@/lib/http";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = isSupabaseConfigured();
  return json({
    supabase,
    google: supabase,
    local: !supabase,
  });
}
