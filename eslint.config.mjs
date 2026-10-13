import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Salidas de la web pública (feature #728, `npm run build:web-publica`).
    ".next-web-publica/**",
    "dist-web-publica/**",
  ]),
  {
    // Techdebt #760: un parámetro o variable con "_" delante es "no usado a
    // propósito" (p. ej. la firma completa de un adaptador de
    // CompetitionProvider), y quitar un campo con `const { x, ...resto }`
    // no cuenta como variable sin usar.
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true },
      ],
    },
  },
]);

export default eslintConfig;
