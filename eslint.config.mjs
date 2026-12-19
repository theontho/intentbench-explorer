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
    files: ["*.mjs", "*.js", "eval/**/*.{js,mjs}", "detector/**/*.{js,mjs}"],
    ...js.configs.recommended,
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.node, Bun: "readonly" },
    },
  },
];
