import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { AVATAR_MAX_BYTES } from "@/config/profile";

const MAX_DIMENSION = 8192;
const MAX_PIXELS = 32_000_000;
const filenamePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

export class AvatarUploadError extends Error {}

function storageDirectory() {
  // Avatar files are private runtime data and must stay outside the build trace.
  return path.resolve(
    /*turbopackIgnore: true*/ process.cwd(),
    process.env.OUTCODE_AVATAR_DIR || "storage/avatars",
  );
}

function avatarPath(filename: string) {
  if (!filenamePattern.test(filename)) return null;
  return path.join(storageDirectory(), filename);
}

function imageFormat(buffer: Buffer) {
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "jpeg";
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "png";
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP")
    return "webp";
  return null;
}

export async function storeAvatar(file: File) {
  if (file.size === 0) throw new AvatarUploadError("Choose a valid image file.");
  if (file.size > AVATAR_MAX_BYTES)
    throw new AvatarUploadError("Your image must be 5 MB or smaller.");

  const input = Buffer.from(await file.arrayBuffer());
  const format = imageFormat(input);
  if (!format) throw new AvatarUploadError("Choose a JPEG, PNG or WebP image.");

  let image: Buffer;
  try {
    const source = sharp(input, { failOn: "warning", limitInputPixels: MAX_PIXELS });
    const metadata = await source.metadata();
    if (metadata.format !== format || !metadata.width || !metadata.height) {
      throw new AvatarUploadError("Choose a valid JPEG, PNG or WebP image.");
    }
    if (
      metadata.width > MAX_DIMENSION ||
      metadata.height > MAX_DIMENSION ||
      metadata.width * metadata.height > MAX_PIXELS
    ) {
      throw new AvatarUploadError(
        "Image dimensions are too large. Use an image up to 8,192 pixels per side and 32 megapixels.",
      );
    }
    if ((metadata.pages ?? 1) > 1)
      throw new AvatarUploadError("Choose a still image rather than an animated image.");

    // A fresh WebP encoding strips EXIF, GPS and other input metadata by default.
    image = await source
      .autoOrient()
      .resize(256, 256, { fit: "cover", position: "centre" })
      .webp({ quality: 85 })
      .toBuffer();
  } catch (error) {
    if (error instanceof AvatarUploadError) throw error;
    throw new AvatarUploadError(
      "This image is damaged or exceeds the supported dimensions. Choose another image.",
    );
  }

  const filename = `${randomUUID()}.webp`;
  try {
    await mkdir(storageDirectory(), { recursive: true });
    const handle = await open(path.join(storageDirectory(), filename), "wx");
    try {
      await handle.writeFile(image);
      await handle.close();
    } catch (error) {
      await handle.close().catch(() => {});
      await removeAvatar(filename);
      throw error;
    }
  } catch {
    throw new AvatarUploadError("Couldn’t store your image. Please try again.");
  }
  return filename;
}

export async function readAvatar(filename: string) {
  const file = avatarPath(filename);
  if (!file) return null;
  try {
    return await readFile(/*turbopackIgnore: true*/ file);
  } catch {
    return null;
  }
}

export async function removeAvatar(filename: string) {
  const file = avatarPath(filename);
  if (!file) return;
  // On Windows, an image read or a filesystem scanner can briefly hold the file open.
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await unlink(/*turbopackIgnore: true*/ file);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return;
      if (attempt < 4 && ["EPERM", "EACCES", "EBUSY"].includes(code ?? "")) {
        await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)));
        continue;
      }
      console.warn("Could not remove an obsolete avatar file.", code);
      return;
    }
  }
}
