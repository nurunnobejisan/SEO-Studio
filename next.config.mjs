import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const pkg = require("./package.json");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: {
    BUILD_TIMESTAMP: process.env.BUILD_TIMESTAMP || new Date().toISOString(),
    NEXT_PUBLIC_APP_VERSION: pkg.version,
  },
};
export default nextConfig;
