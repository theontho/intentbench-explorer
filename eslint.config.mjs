import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["IntentBench/**", "node_modules/**", ".venv/**"] },
  {
    files: ["web/*.js"],
    ...js.configs.recommended,
    languageOptions: {
      sourceType: "script",
      globals: globals.browser,
    },
  },
  {
    files: ["*.mjs", "*.js", "detector/**/*.mjs", "detector/**/*.js"],
    ...js.configs.recommended,
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.node, Bun: "readonly" },
    },
  },
];
