import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import security from "eslint-plugin-security";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores(["dist/", "coverage/"]),
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  security.configs.recommended,
  {
    languageOptions: {
      parserOptions: { projectService: { allowDefaultProject: ["eslint.config.js"] } },
    },
    rules: {
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        {
          allowNumber: true,
          allowNullish: false,
          allowAny: false,
          allowBoolean: false,
          allowRegExp: false,
          allowNever: false,
        },
      ],
      // "" must fall through in messages and output, so `||` on strings is intended.
      "@typescript-eslint/prefer-nullish-coalescing": ["error", { ignorePrimitives: { string: true } }],
      // node:test's test() returns a promise the runner tracks itself.
      "@typescript-eslint/no-floating-promises": [
        "error",
        { allowForKnownSafeCalls: [{ from: "package", package: "node:test", name: ["test", "describe", "it"] }] },
      ],
      // Reading arbitrary paths inside the audited repository is the purpose of this tool.
      "security/detect-non-literal-fs-filename": "off",
      // Index keys are typed unions or Map lookups; TypeScript already guards them.
      "security/detect-object-injection": "off",
      // Dynamic patterns are built only from internal constants, never from audited content.
      "security/detect-non-literal-regexp": "off",
    },
  },
  prettier,
]);
