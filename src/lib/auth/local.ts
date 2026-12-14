import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "../db";
import { hashPassword, verifyPassword } from "./password";
import { SESSION_COOKIE } from "./paths";
import { ensureUser, getUserByEmail, type UserRecord } from "../roles";

const SESSION_DAYS = 30;

export async function createLocalUser(input: {
  email: string;
  password: string;
  name: string;
}): Promise<UserRecord | { error: string; status: number }> {
  const email = input.email.trim().toLowerCase();
  if (await getUserByEmail(email)) {
    return { error: "An account with that email already exists", status: 409 };
  }
  const userId = randomUUID();
  const user = await ensureUser({ userId, email, name: input.name });
  await sql(`insert into local_auth (user_id, password_hash) values ($1, $2)`, [
    user.userId,
    hashPassword(input.password),
  ]);
  return user;
}

export async function verifyLocalLogin(
  email: string,
  password: string,
): Promise<UserRecord | null> {
  const user = await getUserByEmail(email);
  if (!user) return null;
  const rows = await sql<{ password_hash: string }>(
    `select password_hash from local_auth where user_id = $1`,
    [user.userId],
  );
  const stored = rows[0]?.password_hash;
  if (!stored || !verifyPassword(password, stored)) return null;
  return user;
}

export async function createLocalSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await sql(`insert into sessions (token, user_id, expires_at) values ($1, $2, $3)`, [
    token,
    userId,
    expires.toISOString(),
  ]);
  return token;
}

export async function userFromSessionToken(token: string): Promise<UserRecord | null> {
  if (!token) return null;
  await sql(`delete from sessions where expires_at < now()`);
  const rows = await sql<{ user_id: string }>(
    `select user_id from sessions where token = $1 and expires_at > now()`,
    [token],
  );
  const userId = rows[0]?.user_id;
  if (!userId) return null;
  const { getUser } = await import("../roles");
  return getUser(userId);
}

export async function destroyLocalSession(token: string) {
  if (!token) return;
  await sql(`delete from sessions where token = $1`, [token]);
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  };
}

export { SESSION_COOKIE };
