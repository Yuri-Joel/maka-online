import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  transpilePackages: ["@maka/shared"],
  // o indicador do Next (só em dev) tapava o HUD no canto de cima
  devIndicators: { position: "bottom-right" },
  allowedDevOrigins: ["192.168.*.*", "192.168.8.2"],
  experimental: {
    turbopackPluginRuntimeStrategy: "forceWorkerThreads",
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
