import { readAvatar } from "@/lib/avatar-storage";
import { getPlayerProfile, getSession } from "@/lib/session";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ filename: string }> },
) {
  const session = await getSession();
  if (!session) return new Response(null, { status: 401 });

  const { filename } = await params;
  const profile = await getPlayerProfile(session.user.id);
  if (profile?.avatar !== "custom" || profile.avatarFile !== filename) {
    return new Response(null, { status: 404 });
  }

  const image = await readAvatar(filename);
  if (!image) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
