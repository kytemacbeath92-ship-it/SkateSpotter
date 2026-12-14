"use client";

import { useEffect, useState } from "react";
import { Shield } from "lucide-react";
import { api } from "@/lib/client/api";
import type { AdminUser, Viewer } from "@/lib/types";

export default function AdminPage() {
  const [me, setMe] = useState<Viewer | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [adminCount, setAdminCount] = useState(0);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  async function loadUsers() {
    const data = await api<{ users: AdminUser[]; adminCount: number }>("/api/admin/users");
    setUsers(data.users);
    setAdminCount(data.adminCount);
  }

  useEffect(() => {
    api<Viewer>("/api/me")
      .then((viewer) => {
        setMe(viewer);
        if (viewer.role !== "admin") return;
        return loadUsers();
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load"));
  }, []);

  async function setRole(user: AdminUser, role: AdminUser["role"]) {
    setBusyId(user.userId);
    setError("");
    try {
      await api("/api/admin/users", {
        method: "PATCH",
        body: JSON.stringify({ userId: user.userId, role }),
      });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update role");
    } finally {
      setBusyId(null);
    }
  }

  if (!me) {
    return <div className="p-4 text-sm text-mute">Checking access…</div>;
  }

  if (me.role !== "admin") {
    return (
      <div className="p-4">
        <h1 className="font-display text-4xl leading-none text-paper">Admins only</h1>
        <p className="mt-2 text-sm text-mute">
          This page is hidden from regular accounts. Role changes are authorized on the server.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3 p-3 sm:p-4">
      <div>
        <p className="text-[11px] uppercase tracking-[0.16em] text-gold">Admin</p>
        <h1 className="font-display text-4xl leading-none text-paper sm:text-5xl">Users</h1>
        <p className="mt-2 text-sm text-mute">
          Promote or demote accounts. At least one admin always remains.
        </p>
      </div>
      {error ? <p className="text-sm text-blaze">{error}</p> : null}
      {users.map((user) => {
        const lastAdmin = user.role === "admin" && adminCount <= 1;
        const busy = busyId === user.userId;
        return (
          <article
            key={user.userId}
            className="rounded-2xl border border-line bg-panel p-4 sm:rounded-3xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate font-display text-2xl leading-none">{user.displayName}</div>
                <p className="mt-1 truncate text-xs text-mute">{user.email || "No email on file"}</p>
              </div>
              <span
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] uppercase tracking-[0.14em] ${
                  user.role === "admin" ? "bg-blaze text-ink" : "bg-elev text-mute"
                }`}
              >
                {user.role}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {user.isYou ? (
                <span className="text-[11px] uppercase tracking-[0.14em] text-gold">You</span>
              ) : null}
              {user.role === "user" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setRole(user, "admin")}
                  className="min-h-11 rounded-full bg-paper px-4 text-sm text-ink disabled:opacity-60"
                >
                  {busy ? "Saving…" : "Promote to admin"}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy || lastAdmin}
                  onClick={() => setRole(user, "user")}
                  className="min-h-11 rounded-full border border-line px-4 text-sm disabled:opacity-60"
                >
                  {busy ? "Saving…" : "Demote to user"}
                </button>
              )}
              {lastAdmin ? (
                <span className="text-xs text-mute">Last admin cannot be demoted.</span>
              ) : null}
            </div>
          </article>
        );
      })}
      {users.length === 0 ? (
        <div className="flex items-center gap-2 rounded-2xl border border-dashed border-line p-5 text-sm text-mute">
          <Shield size={16} />
          No users yet.
        </div>
      ) : null}
    </div>
  );
}
