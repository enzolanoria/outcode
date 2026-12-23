import { z } from "zod";

export const avatars = {
  robot: "Cherry Bot",
  fox: "Pixel Fox",
  initials: "Initials",
  custom: "Custom image",
} as const;

export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const avatarMimeTypes = ["image/jpeg", "image/png", "image/webp"];
export const languages = {
  cpp: "C++",
  python: "Python",
  javascript: "JavaScript",
  typescript: "TypeScript",
  java: "Java",
  csharp: "C#",
  other: "Other",
} as const;
export const skills = {
  unranked: "Unranked",
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
  expert: "Expert",
} as const;

export const profileSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,20}$/, "Use 3–20 letters, numbers, or underscores."),
  displayName: z
    .string()
    .trim()
    .min(1, "Enter a display name.")
    .max(40, "Use at most 40 characters."),
  avatar: z.enum(["robot", "fox", "initials", "custom"], { error: "Choose an avatar." }),
  language: z.enum(["cpp", "python", "javascript", "typescript", "java", "csharp", "other"], {
    error: "Choose a preferred language.",
  }),
});

export type ProfileInput = z.infer<typeof profileSchema>;
export type ProfileView = ProfileInput & {
  avatarFile: string | null;
  skillClassification: keyof typeof skills;
};
