import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "public/ffmpeg/**",
    "output/**",
    ".tmp/**",
    ".tmp-sprecher/**",
    "tmp/**",
    ".venv/**",
    ".tmp-*.mjs",
    "fix-*.mjs",
    "migrate-*.mjs",
    "reset-superadmin.mjs",
    "scan-orphaned-usernames.mjs",
    "regenerate-pptx.mjs",
    "upload-musik.mjs",
  ]),
]);
