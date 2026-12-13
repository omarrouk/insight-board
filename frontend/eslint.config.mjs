import next from "eslint-config-next/core-web-vitals";

export default [
  { ignores: [".next/**", "out/**", "next-env.d.ts"] },
  ...next,
];
