import "server-only";
import { sql } from "./db";
import { errorJson } from "./http";
import type { Viewer } from "./viewer";

export type Role = "user" | "admin";

export type UserRecord = {
  userId: string;
  displayName: string;
  email: string;
  role: Role;
  createdAt: string;
};

type UserRow = {
  id: string;
  display_name: string;
  email: string;
  role: Role;
  created_at: string | Date;
};

/** Initial SkateSpotter admin. Extra addresses can be added with ADMIN_EMAIL. */
const INITIAL_ADMIN_EMAIL = "kytemacbeath92@gmail.com";

export function bootstrapAdminEmails(): string[] {
  const emails = new Set<string>([INITIAL_ADMIN_EMAIL]);
  for (const part of (process.env.ADMIN_EMAIL ?? "").split(",")) {
    const email = part.trim().toLowerCase();
    if (email) emails.add(email);
  }
  return [...emails];
}

export function parseRole(value: unknown): Role | null {
  return value === "user" || value === "admin" ? value : null;
}

function serialize(row: UserRow): UserRecord {
  return {
    userId: row.id,
    displayName: row.display_name,
    email: row.email,
    role: row.role,
    createdAt: typeof row.created_at === "string" ? row.created_at : row.created_at.toISOString(),
  };
}

export async function ensureUser(input: {
  userId: string;
  name: string;
  email: string;
}): Promise<UserRecord> {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim() || email.split("@")[0] || "Skater";
  await sql(
    `insert into users (id, email, display_name, role, created_at, updated_at)
     values ($1, $2, $3, 'user', now(), now())
     on conflict (id) do update set
       email = case when excluded.email <> '' then excluded.email else users.email end,
       updated_at = now()`,
    [input.userId, email, name],
  );
  await promoteMatchingAdminEmails();
  await promoteFirstUserIfNoAdmin();
  const user = await getUser(input.userId);
  if (!user) throw new Error("user missing after ensure");
  return user;
}

async function promoteMatchingAdminEmails() {
  const emails = bootstrapAdminEmails();
  await sql(
    `update users
     set role = 'admin'
     where role is distinct from 'admin'
       and email <> ''
       and lower(email) = any($1::text[])`,
    [emails],
  );
}

async function promoteFirstUserIfNoAdmin() {
  await sql(
    `update users
     set role = 'admin'
     where id = (
       select id from users
       order by created_at asc, id asc
       limit 1
     )
     and not exists (select 1 from users where role = 'admin')`,
  );
}

export async function getUser(userId: string): Promise<UserRecord | null> {
  const rows = await sql<UserRow>(
    `select id, display_name, email, role, created_at from users where id = $1`,
    [userId],
  );
  return rows[0] ? serialize(rows[0]) : null;
}

export async function getUserByEmail(email: string): Promise<UserRecord | null> {
  const rows = await sql<UserRow>(
    `select id, display_name, email, role, created_at from users where lower(email) = $1`,
    [email.trim().toLowerCase()],
  );
  return rows[0] ? serialize(rows[0]) : null;
}

export async function listUsers(): Promise<UserRecord[]> {
  const rows = await sql<UserRow>(
    `select id, display_name, email, role, created_at
     from users
     order by case when role = 'admin' then 0 else 1 end, display_name asc, email asc`,
  );
  return rows.map(serialize);
}

export async function adminCount(): Promise<number> {
  const rows = await sql<{ n: string | number }>(
    `select count(*)::int as n from users where role = 'admin'`,
  );
  return Number(rows[0]?.n ?? 0);
}

export async function setUserRole(
  userId: string,
  role: Role,
): Promise<{ user: UserRecord } | { error: string; status: number }> {
  const existing = await getUser(userId);
  if (!existing) return { error: "User not found", status: 404 };
  if (existing.role === role) return { user: existing };

  if (role === "user") {
    if ((await adminCount()) <= 1 && existing.role === "admin") {
      return { error: "Cannot remove the last admin", status: 409 };
    }
    try {
      const rows = await sql<UserRow>(
        `update users
         set role = 'user', updated_at = now()
         where id = $1
           and role = 'admin'
           and (select count(*) from users where role = 'admin') > 1
         returning id, display_name, email, role, created_at`,
        [userId],
      );
      if (!rows[0]) return { error: "Cannot remove the last admin", status: 409 };
      return { user: serialize(rows[0]) };
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (message.includes("cannot remove the last admin")) {
        return { error: "Cannot remove the last admin", status: 409 };
      }
      throw err;
    }
  }

  const rows = await sql<UserRow>(
    `update users
     set role = 'admin', updated_at = now()
     where id = $1
     returning id, display_name, email, role, created_at`,
    [userId],
  );
  if (!rows[0]) return { error: "User not found", status: 404 };
  return { user: serialize(rows[0]) };
}

export async function requireAdmin(viewer: Viewer | Response): Promise<Viewer | Response> {
  if (viewer instanceof Response) return viewer;
  if (viewer.role !== "admin") return errorJson("Forbidden", 403);
  return viewer;
}

export async function setDisplayName(userId: string, name: string) {
  const rows = await sql<UserRow>(
    `update users
     set display_name = $2, updated_at = now()
     where id = $1
     returning id, display_name, email, role, created_at`,
    [userId, name],
  );
  return rows[0] ? serialize(rows[0]).displayName : name;
}
