"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/client/api";

type Mode = "login" | "signup";

type AuthConfig = { supabase: boolean; google: boolean; local: boolean };

export default function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const search = useSearchParams();
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(search.get("error") === "oauth" ? "Google sign-in did not finish." : "");
  const [info, setInfo] = useState("");

  useEffect(() => {
    api<AuthConfig>("/api/auth/config")
      .then(setConfig)
      .catch(() => setConfig({ supabase: false, google: false, local: true }));
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const path = mode === "signup" ? "/api/auth/signup" : "/api/auth/login";
      const data = await api<{ needsConfirmation?: boolean }>(path, {
        method: "POST",
        body: JSON.stringify(
          mode === "signup" ? { name, email, password } : { email, password },
        ),
      });
      if (data.needsConfirmation) {
        setInfo("Check your email to confirm the account, then log in.");
        setBusy(false);
        return;
      }
      const next = search.get("next");
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not continue");
      setBusy(false);
    }
  }

  const signup = mode === "signup";

  return (
    <form onSubmit={submit} className="space-y-3">
      {config?.local ? (
        <p className="rounded-2xl border border-line bg-elev px-3 py-2 text-xs text-mute">
          Local accounts (sample data). Set Supabase env vars to use real Auth.
        </p>
      ) : null}
      {signup ? (
        <label className="block">
          <span className="mb-2 block text-xs uppercase tracking-[0.16em] text-mute">Screen name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="nickname"
            required
            minLength={2}
            maxLength={40}
            className="min-h-12 w-full rounded-full border border-line bg-ink px-4 text-base outline-none"
          />
        </label>
      ) : null}
      <label className="block">
        <span className="mb-2 block text-xs uppercase tracking-[0.16em] text-mute">Email</span>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          required
          className="min-h-12 w-full rounded-full border border-line bg-ink px-4 text-base outline-none"
        />
      </label>
      <label className="block">
        <span className="mb-2 block text-xs uppercase tracking-[0.16em] text-mute">Password</span>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={signup ? "new-password" : "current-password"}
          required
          minLength={signup ? 8 : 1}
          className="min-h-12 w-full rounded-full border border-line bg-ink px-4 text-base outline-none"
        />
      </label>
      {error ? <p className="text-sm text-blaze">{error}</p> : null}
      {info ? <p className="text-sm text-gold">{info}</p> : null}
      <button
        type="submit"
        disabled={busy}
        className="min-h-12 w-full rounded-full bg-blaze text-base font-medium text-ink disabled:opacity-60"
      >
        {busy ? "Working…" : signup ? "Create account" : "Log in"}
      </button>
      {config?.google ? (
        <a
          href="/api/auth/google"
          className="flex min-h-12 items-center justify-center rounded-full border border-line bg-elev text-base"
        >
          Continue with Google
        </a>
      ) : null}
      <p className="text-center text-sm text-mute">
        {signup ? (
          <>
            Already skating here?{" "}
            <Link href="/login" className="text-paper underline">
              Log in
            </Link>
          </>
        ) : (
          <>
            New here?{" "}
            <Link href="/signup" className="text-paper underline">
              Create an account
            </Link>
          </>
        )}
      </p>
    </form>
  );
}
