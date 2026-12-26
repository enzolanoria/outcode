# Phase 3A Browser C++17 Execution Proof of Concept (Isolated & Reversible)

Standalone, workspace-isolated proof of concept validating browser-based C++17 WebAssembly execution (`@live-codes/clang-wasm@0.3.0`) against all **73 CC101 problems** (**163 public test cases**, **0 hidden test cases**).

- **Retained in Git:** Benchmark scripts (`extract-cc101-public.mjs`, `run-browser-poc.mjs`, `verify-cache-memory-membomb.mjs`), `cc101-solutions.mjs`, `package.json`, and measured results (`poc-results.json`, `poc-cache-memory-results.json`).
- **Excluded from Git (`.gitignore`):** `node_modules/`, `pnpm-lock.yaml`, generated `cc101-public.json`, `cc101-solvers-ref.txt`, and any downloaded `.wasm`/`.gz` binaries.

## Re-Running Locally

```powershell
pnpm --dir experiments/phase-3a-browser-cpp-poc install --ignore-workspace
node experiments/phase-3a-browser-cpp-poc/extract-cc101-public.mjs
node experiments/phase-3a-browser-cpp-poc/run-browser-poc.mjs
node experiments/phase-3a-browser-cpp-poc/verify-cache-memory-membomb.mjs
```

## Complete Removal

```powershell
Remove-Item -Recurse -Force experiments/phase-3a-browser-cpp-poc
```
