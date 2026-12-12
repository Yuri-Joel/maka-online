"use client";

import dynamic from "next/dynamic";

const FighterEditor = dynamic(() => import("@/components/profile/FighterEditor"), {
  ssr: false,
  loading: () => (
    <div className="flex h-screen w-screen items-center justify-center bg-candongueiro-navy font-display text-xl text-accent-yellow">
      A ABRIR O BALNEÁRIO...
    </div>
  ),
});

export default function LutadorLoader() {
  return <FighterEditor />;
}
