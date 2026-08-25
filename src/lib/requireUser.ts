import { getCurrentUser } from "@/lib/session";
import { getViewer, type Viewer } from "@/lib/permissions";

/** API-route helper: resolves the caller to a Viewer, or null if unauthenticated. */
export async function requireViewer(): Promise<Viewer | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  return getViewer(user.id);
}
