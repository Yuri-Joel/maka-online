import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Bungee } from "next/font/google";
import { ServiceWorker } from "@/components/pwa/ServiceWorker";
import { SocialToasts } from "@/components/social/SocialToasts";
import { SplashScreen } from "@/components/ui/SplashScreen";
import "./globals.css";

const bungee = Bungee({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-bungee",
  display: "swap",
});

const barlowCondensed = Barlow_Condensed({
  weight: ["400", "500", "600", "700", "800"],
  subsets: ["latin"],
  variable: "--font-barlow-condensed",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Maka Online",
  description: "Jogo multiplayer 3D angolano: junta o teu grupo e sobrevive à maka!",
  applicationName: "Maka Online",
  appleWebApp: { capable: true, title: "Maka", statusBarStyle: "black-translucent" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  // ocupa também a zona do entalhe (os botões do jogo usam env(safe-area-inset-*))
  viewportFit: "cover",
  themeColor: "#0057B8",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-AO"
      className={`${bungee.variable} ${barlowCondensed.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-surface-bg text-text-primary font-sans selection:bg-accent-yellow selection:text-text-dark">
        {children}
        <SocialToasts />
        <ServiceWorker />
        <SplashScreen />
      </body>
    </html>
  );
}
