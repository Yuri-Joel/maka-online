"use client";

import dynamic from "next/dynamic";

const LockerView = dynamic(
  () => import("@/components/studio/LockerView").then((m) => m.LockerView),
  {
    ssr: false,
    loading: () => (
      <div className="studio-backdrop flex h-screen w-screen items-center justify-center font-display text-xl italic text-accent-yellow">
        A ABRIR O BALNEÁRIO...
      </div>
    ),
  },
);

export default function LutadorLoader() {
  return <LockerView />;
}
