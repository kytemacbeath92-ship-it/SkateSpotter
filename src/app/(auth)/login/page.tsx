import { Suspense } from "react";
import AuthForm from "@/components/AuthForm";

export default function LoginPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-5xl leading-none text-paper">Log in</h1>
        <p className="mt-2 text-sm text-mute">Email and password. Google shows up when the Supabase Google provider is on.</p>
      </div>
      <Suspense fallback={<p className="text-sm text-mute">Loading…</p>}>
        <AuthForm mode="login" />
      </Suspense>
    </div>
  );
}
