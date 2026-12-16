import type { MetadataRoute } from "next";

/** PWA: instalar no telemóvel ("Adicionar ao ecrã principal"), abre em ecrã inteiro e deitado. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Maka Online",
    short_name: "Maka",
    description: "Porrada de rua 3D em Luanda. Joga com o teu grupo!",
    id: "/",
    start_url: "/?app=1",
    scope: "/",
    display: "fullscreen",
    display_override: ["fullscreen", "standalone"],
    orientation: "landscape",
    background_color: "#041744",
    theme_color: "#0057B8",
    lang: "pt-AO",
    categories: ["games"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
