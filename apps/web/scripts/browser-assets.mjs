import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createHash } from "node:crypto";

// Generate versioned static URLs. No server module imports a toolchain or reads public/.
function stage(pkg, folder, paths, notices = []) {
  const root = "node_modules/" + pkg + "/";
  const { version } = JSON.parse(readFileSync(root + "package.json", "utf8"));
  const prefix = folder + "/" + version + "/";
  const manifest = [];
  for (const path of [...paths, ...notices]) {
    const name = path.replace(/^(assets|dist)\//, "");
    const dest = "public/" + prefix + name;
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(root + path, dest);
    if (paths.includes(path))
      manifest.push({
        name,
        url: "/" + prefix + name,
        size: statSync(dest).size,
        integrity: "sha256-" + createHash("sha256").update(readFileSync(dest)).digest("base64"),
      });
  }
  return manifest;
}

const assets = {
  javascript: [],
  cpp: stage(
    "@live-codes/clang-wasm",
    "clang",
    [
      "dist/clang-wasm-toolchain.global.js",
      "assets/runtime-manifest.v1.json",
      ...["memfs.wasm.gz", "clang.wasm.gz", "lld.wasm.gz", "sysroot.tar.gz"].map(
        (name) => "assets/bin/" + name,
      ),
    ],
    ["LICENSE", "THIRD-PARTY-NOTICES.md"],
  ),
  python: stage("pyodide", "pyodide", [
    "pyodide.js",
    "pyodide.asm.js",
    "pyodide.asm.wasm",
    "python_stdlib.zip",
    "pyodide-lock.json",
  ]),
};

// Keep classic scripts intact across minification. Only trusted sources enter srcdoc.
const script = (name) => readFileSync("src/lib/execution/browser-runner/" + name + ".js", "utf8");
const frame =
  "(" +
  script("frame")
    .replace(/^export default /, "")
    .trim() +
  ")(" +
  JSON.stringify(script("worker")) +
  ");";
mkdirSync("src/generated", { recursive: true });
writeFileSync(
  "src/generated/browser-assets.ts",
  "export const assets = " +
    JSON.stringify(assets) +
    ";\nexport const frame = " +
    JSON.stringify(frame) +
    ";\n",
);
