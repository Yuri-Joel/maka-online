import path from "node:path";
import type { NextConfig } from "next";

/**
 * MAKA_STANDALONE=1 (a imagem deploy/web.Dockerfile, no EC2): gera um servidor Node que corre sozinho
 * (.next/standalone), com o packages/shared incluído (por isso a raiz do monorepo). Sem isso: build normal.
 */
const standalone = process.env.MAKA_STANDALONE === "1";

const nextConfig: NextConfig = {
  ...(standalone ? { output: "standalone" as const, outputFileTracingRoot: path.join(import.meta.dirname, "../..") } : {}),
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
  
};

export default nextConfig;
