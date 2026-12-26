import { defineConfig } from "eslint/config";
import next from "@next/eslint-plugin-next";
import js from "@eslint/js";
import hooks from "eslint-plugin-react-hooks";
import ts from "typescript-eslint";
export default defineConfig(
  {
    ignores: [
      ".next/**",
      "out/**",
      "next-env.d.ts",
      "src/generated/**",
      "public/clang/**",
      "public/pyodide/**",
    ],
  },
  js.configs.recommended,
  ts.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    extends: [hooks.configs.flat.recommended, next.configs["core-web-vitals"]],
  },
);
