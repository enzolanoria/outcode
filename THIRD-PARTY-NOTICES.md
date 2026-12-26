# Outcode browser practice runtimes

The web build copies unmodified runtime files from the versions pinned in
`pnpm-lock.yaml`. These files run locally in the browser. The following notices
apply to the runtimes and their bundled dependencies.

## C++17

- [@live-codes/clang-wasm 0.3.0](https://www.npmjs.com/package/@live-codes/clang-wasm/v/0.3.0), MIT, copyright © 2026 the clang-wasm authors. The build includes its complete license and upstream notices at `/clang/0.3.0/LICENSE` and `/clang/0.3.0/THIRD-PARTY-NOTICES.md`, including the upstream memfs modification notice and component provenance.
- LLVM, Clang 22, LLD, libc++ and the LLVM-derived parts of memfs and wasi-libc use [Apache 2.0 with the LLVM exception](https://github.com/llvm/llvm-project/blob/llvmorg-22.1.8/llvm/LICENSE.TXT). [wasi-libc](https://github.com/WebAssembly/wasi-libc) also includes Apache-2.0, MIT, BSD-2-Clause, BSD-3-Clause and CC0 components. The upstream notice lists the individual terms for the sysroot and stb.
- The classic worker bundle retains the notices for @wasm-idle/llvm-core (MIT and Apache-2.0 with LLVM exception), [@bjorn3/browser_wasi_shim](https://github.com/bjorn3/browser_wasi_shim) (MIT or Apache-2.0) and fflate (MIT).

## Python 3

[Pyodide 0.29.3](https://github.com/pyodide/pyodide/tree/0.29.3) is distributed under the [Mozilla Public License 2.0](https://www.mozilla.org/MPL/2.0/). The corresponding source and build instructions are available from that versioned source tree. The bundled Python interpreter and standard library retain the [Python Software Foundation license and notices](https://docs.python.org/3/license.html).
