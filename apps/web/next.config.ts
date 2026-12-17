import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@maka/shared"],
  poweredByHeader: false,
  output: "export",
  images: { unoptimized: true },
  devIndicators: { position: "bottom-right" },
  allowedDevOrigins: ["192.168.*.*", "192.168.8.2", "makaonline.ao"],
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