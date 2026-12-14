const PUBLIC_EXACT = new Set([
  "/login",
  "/signup",
  "/auth/callback",
  "/api/auth/login",
  "/api/auth/signup",
  "/api/auth/logout",
  "/api/auth/config",
  "/api/auth/google",
]);

export function isPublicPath(pathname: string): boolean {
  if (PUBLIC_EXACT.has(pathname)) return true;
  if (pathname.startsWith("/auth/")) return true;
  if (pathname.startsWith("/api/auth/")) return true;
  return false;
}

export function isAuthPage(pathname: string): boolean {
  return pathname === "/login" || pathname === "/signup";
}

export function isApiPath(pathname: string): boolean {
  return pathname.startsWith("/api/");
}

export const SESSION_COOKIE = "skatespotter_session";
