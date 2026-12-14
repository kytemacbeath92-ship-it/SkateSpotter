import { Suspense } from "react";
import AuthForm from "@/components/AuthForm";

export default function SignupPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-5xl leading-none text-paper">Join</h1>
        <p className="mt-2 text-sm text-mute">Create an account to log spots and share photos.</p>
      </div>
      <Suspense fallback={<p className="text-sm text-mute">Loading…</p>}>
        <AuthForm mode="signup" />
      </Suspense>
    </div>
  );
}
