import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const pkg = require("./package.json");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async redirects() {
    return [
      { source: "/research/keywords", destination: "/keywords", permanent: false },
      { source: "/ai-visibility/prompt-research", destination: "/geo", permanent: false },
      { source: "/ai-visibility/prompt-explorer", destination: "/geo/visibility", permanent: false },
      { source: "/my-site/site-audit", destination: "/audit", permanent: false },
      { source: "/ai-tools/reports", destination: "/reports", permanent: false },
    ];
  },
  env: {
    BUILD_TIMESTAMP: process.env.BUILD_TIMESTAMP || new Date().toISOString(),
    NEXT_PUBLIC_APP_VERSION: pkg.version,
  },
  webpack: (config, { isServer, webpack }) => {
    if (!isServer) {
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/^node:/, (resource) => {
          resource.request = resource.request.replace(/^node:/, "");
        })
      );
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        https: false,
        http: false,
      };
    }
    return config;
  },
};
export default nextConfig;
