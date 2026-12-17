import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  transpilePackages: ["@maka/shared"],
  poweredByHeader: false,
  // segurança básica em todas as páginas: não se mete o jogo dentro de outro site (cliques enganados),
  // o browser não adivinha tipos de ficheiro, e o site não pede câmara, microfone nem localização
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
        ],
      },
    ];
  },
  // o indicador do Next (só em dev) tapava o HUD no canto de cima
  devIndicators: { position: "bottom-right" },
  allowedDevOrigins: ["192.168.*.*", "192.168.8.2", 'makaonline.ao'],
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
  //llll
  output: "export",
images: { unoptimized: true },
};

export default nextConfig;
