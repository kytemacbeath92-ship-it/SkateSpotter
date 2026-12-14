import { errorJson, json } from "@/lib/http";
import { adminCount, listUsers, parseRole, requireAdmin, setUserRole } from "@/lib/roles";
import { requireViewer } from "@/lib/viewer";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireAdmin(await requireViewer(request));
  if (viewer instanceof Response) return viewer;
  const users = await listUsers();
  const admins = await adminCount();
  return json({
    users: users.map((user) => ({
      userId: user.userId,
      displayName: user.displayName,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
      isYou: user.userId === viewer.id,
    })),
    adminCount: admins,
  });
}

export async function PATCH(request: Request) {
  const viewer = await requireAdmin(await requireViewer(request));
  if (viewer instanceof Response) return viewer;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorJson("Invalid JSON");
  }
  if (!body || typeof body !== "object") return errorJson("Invalid JSON");
  const userId =
    "userId" in body && typeof body.userId === "string" ? body.userId.trim() : "";
  const role = parseRole("role" in body ? body.role : null);
  if (!userId) return errorJson("userId is required");
  if (!role) return errorJson("role must be user or admin");
  const result = await setUserRole(userId, role);
  if ("error" in result) return errorJson(result.error, result.status);
  return json({
    user: {
      userId: result.user.userId,
      displayName: result.user.displayName,
      email: result.user.email,
      role: result.user.role,
      createdAt: result.user.createdAt,
      isYou: result.user.userId === viewer.id,
    },
  });
}
