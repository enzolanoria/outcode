import { isValidRoomCode, normalizeRoomCode } from "@/config/rooms";
import { readAvatar } from "@/lib/avatar-storage";
import { getPrisma } from "@/lib/db";
import { getAuthorizedRoomMemberAvatarFile } from "@/lib/rooms/service";
import { getPlayerProfile, getSession } from "@/lib/session";

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ code: string; userId: string }> },
) {
  const session = await getSession();
  if (!session) return new Response(null, { status: 401, headers: PRIVATE_HEADERS });

  const profile = await getPlayerProfile(session.user.id);
  if (!profile) return new Response(null, { status: 403, headers: PRIVATE_HEADERS });

  const { code: rawCode, userId } = await params;
  const code = normalizeRoomCode(rawCode);
  if (!isValidRoomCode(code) || !userId.trim() || userId.length > 128) {
    return new Response(null, { status: 404, headers: PRIVATE_HEADERS });
  }

  const avatarFile = await getAuthorizedRoomMemberAvatarFile(
    getPrisma(),
    profile.userId,
    code,
    userId,
  );
  if (!avatarFile) return new Response(null, { status: 404, headers: PRIVATE_HEADERS });

  const image = await readAvatar(avatarFile);
  if (!image) return new Response(null, { status: 404, headers: PRIVATE_HEADERS });

  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/webp",
      ...PRIVATE_HEADERS,
    },
  });
}
