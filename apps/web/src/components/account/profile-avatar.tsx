"use client";

import Image from "next/image";
import { useState } from "react";
import { PlayerAvatar } from "@/components/landing/player-avatar";
import type { ProfileInput } from "@/config/profile";

export function ProfileAvatar({
  avatar,
  displayName,
  imageSrc,
}: {
  avatar: ProfileInput["avatar"];
  displayName: string;
  imageSrc?: string | null;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (avatar === "robot" || avatar === "fox") return <PlayerAvatar rival={avatar === "fox"} />;

  if (avatar === "custom" && imageSrc && imageSrc !== failedSrc) {
    return (
      <Image
        src={imageSrc}
        width={64}
        height={64}
        className="avatar profile-picture"
        alt=""
        unoptimized
        onError={() => setFailedSrc(imageSrc)}
      />
    );
  }

  const initials = displayName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join("")
    .toUpperCase();
  return (
    <span className="avatar profile-initials" aria-hidden="true">
      {initials || "?"}
    </span>
  );
}
