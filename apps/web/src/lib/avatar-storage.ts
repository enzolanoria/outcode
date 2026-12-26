import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { AVATAR_MAX_BYTES } from "@/config/profile";

const MAX_DIMENSION = 8192;
const MAX_PIXELS = 32_000_000;
const MAX_STORED_AVATAR_BYTES = 524_288; // 512 KiB ceiling for a 256x256 WebP avatar
const SUPABASE_REQUEST_TIMEOUT_MS = 10_000;
const filenamePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;
const bucketPattern = /^[a-z0-9][a-z0-9_-]{0,62}$/;
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

export type AvatarStorageDriver = "local" | "supabase";

export type AvatarStorageConfig =
  | {
      driver: "local";
    }
  | {
      driver: "supabase";
      baseUrl: string;
      serviceRoleKey: string;
      bucket: string;
    };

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

export function isValidAvatarFilename(filename: string): boolean {
  return filenamePattern.test(filename);
}

export function resolveAvatarStorageConfig(
  env: Record<string, string | undefined> = process.env,
): AvatarStorageConfig {
  const rawDriver = (env.AVATAR_STORAGE_DRIVER ?? "local").trim().toLowerCase();
  if (rawDriver !== "local" && rawDriver !== "supabase") {
    throw new Error(`Unsupported AVATAR_STORAGE_DRIVER "${rawDriver}". Use "local" or "supabase".`);
  }

  const isVercelProduction =
    env.VERCEL === "1" && (env.NODE_ENV ?? "").trim().toLowerCase() === "production";
  if (isVercelProduction && rawDriver !== "supabase") {
    throw new Error(
      "AVATAR_STORAGE_DRIVER=supabase is required in Vercel production because local disk storage is ephemeral.",
    );
  }

  if (rawDriver === "local") {
    return { driver: "local" };
  }

  const rawUrl = env.SUPABASE_URL?.trim();
  if (!rawUrl) {
    throw new Error("SUPABASE_URL is required when AVATAR_STORAGE_DRIVER=supabase.");
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new Error("SUPABASE_URL must be a valid URL.");
  }

  const isLoopbackHttpAllowed =
    (env.NODE_ENV ?? "").trim().toLowerCase() !== "production" &&
    parsedUrl.protocol === "http:" &&
    LOOPBACK_HOSTS.has(parsedUrl.hostname.toLowerCase());

  if (parsedUrl.protocol !== "https:" && !isLoopbackHttpAllowed) {
    throw new Error("SUPABASE_URL must use https://.");
  }
  if (parsedUrl.pathname !== "/" || parsedUrl.search || parsedUrl.hash) {
    throw new Error("SUPABASE_URL must be an origin without path, query, or fragment.");
  }

  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  if (serviceRoleKey.length < 32) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY (at least 32 characters) is required when AVATAR_STORAGE_DRIVER=supabase.",
    );
  }

  const bucket = (env.SUPABASE_AVATAR_BUCKET ?? "avatars").trim();
  if (!bucketPattern.test(bucket)) {
    throw new Error("SUPABASE_AVATAR_BUCKET contains invalid characters.");
  }

  return {
    driver: "supabase",
    baseUrl: parsedUrl.origin,
    serviceRoleKey,
    bucket,
  };
}

function imageFormat(buffer: Buffer) {
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "jpeg";
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "png";
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP")
    return "webp";
  return null;
}

function supabaseObjectUrl(
  config: Extract<AvatarStorageConfig, { driver: "supabase" }>,
  filename: string,
): string {
  return `${config.baseUrl}/storage/v1/object/${encodeURIComponent(config.bucket)}/${encodeURIComponent(filename)}`;
}

async function readBoundedResponseBuffer(res: Response, maxBytes: number): Promise<Buffer | null> {
  const contentLength = Number(res.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return null;
  }

  if (!res.body) {
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length <= maxBytes ? buf : null;
  }

  const reader = res.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

function storageHeaders(key: string): Record<string, string> {
  // Modern Supabase secret keys are opaque. Only legacy service-role JWTs use Bearer.
  return key.startsWith("sb_secret_")
    ? { apikey: key }
    : { apikey: key, Authorization: `Bearer ${key}` };
}

async function supabaseUploadAvatar(
  config: Extract<AvatarStorageConfig, { driver: "supabase" }>,
  filename: string,
  image: Buffer,
  fetchImpl: typeof globalThis.fetch = globalThis.fetch,
): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SUPABASE_REQUEST_TIMEOUT_MS);
  timer.unref();

  try {
    const res = await fetchImpl(supabaseObjectUrl(config, filename), {
      method: "POST",
      headers: {
        ...storageHeaders(config.serviceRoleKey),
        "Content-Type": "image/webp",
        "x-upsert": "false",
      },
      body: new Uint8Array(image),
      redirect: "error",
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Supabase avatar upload rejected with HTTP ${res.status}.`);
    }
  } finally {
    clearTimeout(timer);
  }
}

async function supabaseReadAvatar(
  config: Extract<AvatarStorageConfig, { driver: "supabase" }>,
  filename: string,
  fetchImpl: typeof globalThis.fetch = globalThis.fetch,
): Promise<Buffer | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SUPABASE_REQUEST_TIMEOUT_MS);
  timer.unref();

  try {
    const res = await fetchImpl(supabaseObjectUrl(config, filename), {
      method: "GET",
      headers: storageHeaders(config.serviceRoleKey),
      redirect: "error",
      signal: controller.signal,
    });
    if (!res.ok) return null;

    const buf = await readBoundedResponseBuffer(res, MAX_STORED_AVATAR_BYTES);
    if (!buf || imageFormat(buf) !== "webp") return null;
    return buf;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function supabaseRemoveAvatar(
  config: Extract<AvatarStorageConfig, { driver: "supabase" }>,
  filename: string,
  fetchImpl: typeof globalThis.fetch = globalThis.fetch,
): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SUPABASE_REQUEST_TIMEOUT_MS);
  timer.unref();

  try {
    const res = await fetchImpl(supabaseObjectUrl(config, filename), {
      method: "DELETE",
      headers: storageHeaders(config.serviceRoleKey),
      redirect: "error",
      signal: controller.signal,
    });
    if (!res.ok && res.status !== 404) {
      console.warn("Could not remove an obsolete avatar object from Supabase Storage.", res.status);
    }
  } catch {
    console.warn("Could not remove an obsolete avatar object from Supabase Storage.");
  } finally {
    clearTimeout(timer);
  }
}

export async function encodeValidatedAvatar(file: File): Promise<Buffer> {
  if (file.size === 0) throw new AvatarUploadError("Choose a valid image file.");
  if (file.size > AVATAR_MAX_BYTES)
    throw new AvatarUploadError("Your image must be 5 MB or smaller.");

  const input = Buffer.from(await file.arrayBuffer());
  const format = imageFormat(input);
  if (!format) throw new AvatarUploadError("Choose a JPEG, PNG or WebP image.");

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
    return await source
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
}

export async function storeAvatar(
  file: File,
  options?: { env?: Record<string, string | undefined>; fetchImpl?: typeof globalThis.fetch },
) {
  const image = await encodeValidatedAvatar(file);
  const filename = `${randomUUID()}.webp`;

  let config: AvatarStorageConfig;
  try {
    config = resolveAvatarStorageConfig(options?.env);
  } catch {
    throw new AvatarUploadError("Couldn’t store your image. Please try again.");
  }

  if (config.driver === "supabase") {
    try {
      await supabaseUploadAvatar(config, filename, image, options?.fetchImpl);
      return filename;
    } catch {
      throw new AvatarUploadError("Couldn’t store your image. Please try again.");
    }
  }

  try {
    await mkdir(storageDirectory(), { recursive: true });
    const handle = await open(path.join(storageDirectory(), filename), "wx");
    try {
      await handle.writeFile(image);
      await handle.close();
    } catch (error) {
      await handle.close().catch(() => {});
      await removeAvatar(filename, options);
      throw error;
    }
  } catch {
    throw new AvatarUploadError("Couldn’t store your image. Please try again.");
  }
  return filename;
}

export async function readAvatar(
  filename: string,
  options?: { env?: Record<string, string | undefined>; fetchImpl?: typeof globalThis.fetch },
) {
  if (!filenamePattern.test(filename)) return null;

  let config: AvatarStorageConfig;
  try {
    config = resolveAvatarStorageConfig(options?.env);
  } catch {
    return null;
  }

  if (config.driver === "supabase") {
    return supabaseReadAvatar(config, filename, options?.fetchImpl);
  }

  const file = avatarPath(filename);
  if (!file) return null;
  try {
    return await readFile(/*turbopackIgnore: true*/ file);
  } catch {
    return null;
  }
}

export async function removeAvatar(
  filename: string,
  options?: { env?: Record<string, string | undefined>; fetchImpl?: typeof globalThis.fetch },
) {
  if (!filenamePattern.test(filename)) return;

  let config: AvatarStorageConfig;
  try {
    config = resolveAvatarStorageConfig(options?.env);
  } catch {
    return;
  }

  if (config.driver === "supabase") {
    await supabaseRemoveAvatar(config, filename, options?.fetchImpl);
    return;
  }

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
