module.exports = [
  { ignores: ["coverage/**"] },
  {
    files: ["**/*.{js,cjs}"],
    languageOptions: { sourceType: "commonjs" },
    rules: { "no-unreachable": "error", "no-dupe-keys": "error", "no-constant-condition": "error" },
  },
];
