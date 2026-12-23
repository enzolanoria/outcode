"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { profileSchema, type ProfileInput } from "@/config/profile";
import { getPrisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { AvatarUploadError, removeAvatar, storeAvatar } from "@/lib/avatar-storage";

export type ProfileFormState = {
  errors?: Partial<Record<keyof ProfileInput, string[]>>;
  message?: string;
};

export async function saveProfile(
  _state: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const session = await requireSession();
  if (
    ["skillClassification", "skill", "experience", "userId", "avatarFile"].some((field) =>
      formData.has(field),
    )
  ) {
    return { message: "Only your editable profile details can be updated." };
  }
  const parsed = profileSchema.safeParse({
    username: formData.get("username"),
    displayName: formData.get("displayName"),
    avatar: formData.get("avatar"),
    language: formData.get("language"),
  });
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors };

  const upload = formData.get("avatarUpload");
  if (upload !== null && (!(upload instanceof File) || parsed.data.avatar !== "custom")) {
    return { errors: { avatar: ["Choose a valid custom image."] } };
  }
  const prisma = getPrisma();
  let uploadedFile: string | null = null;
  try {
    if (upload instanceof File) uploadedFile = await storeAvatar(upload);
    const obsoleteFile = await prisma.$transaction(async (tx) => {
      // Serialize saves of the same player's profile, including initial onboarding.
      await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${session.user.id} FOR UPDATE`;
      const current = await tx.playerProfile.findUnique({ where: { userId: session.user.id } });
      const avatarFile =
        parsed.data.avatar === "custom" ? (uploadedFile ?? current?.avatarFile ?? null) : null;
      if (parsed.data.avatar === "custom" && !avatarFile) {
        throw new AvatarUploadError("Choose an image to use a custom avatar.");
      }
      await tx.playerProfile.upsert({
        where: { userId: session.user.id },
        create: { userId: session.user.id, ...parsed.data, avatarFile },
        update: { ...parsed.data, avatarFile },
      });
      return current?.avatarFile !== avatarFile ? current?.avatarFile : null;
    });
    if (obsoleteFile) await removeAvatar(obsoleteFile);
  } catch (error) {
    if (uploadedFile) {
      // If the database outcome is uncertain, retain the file rather than delete a live avatar.
      try {
        if (!(await prisma.playerProfile.findUnique({ where: { avatarFile: uploadedFile } }))) {
          await removeAvatar(uploadedFile);
        }
      } catch {
        console.warn("Could not verify whether an uploaded avatar can be removed.");
      }
    }
    if (error instanceof AvatarUploadError) return { errors: { avatar: [error.message] } };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { errors: { username: ["That username is already taken."] } };
    }
    return { message: "Couldn’t save your profile. Please try again." };
  }

  redirect("/dashboard");
}
