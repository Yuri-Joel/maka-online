"use client";

import type { ReactNode } from "react";

interface StudioBottomBarProps {
  left?: ReactNode;
  right?: ReactNode;
}

export function StudioBottomBar({ left, right }: StudioBottomBarProps) {
  return (
    <footer className="relative z-20 mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 pb-3.5 pt-2 sm:px-8 sm:pb-4">
      <div className="flex flex-wrap items-center gap-2 rounded-full bg-[#020B24]/75 px-3.5 py-1.5 text-xs font-bold text-candongueiro-white/90 backdrop-blur-md">
        {left}
      </div>
      {right && (
        <div className="flex flex-wrap items-center gap-2 rounded-full bg-[#020B24]/75 px-3.5 py-1.5 text-xs font-bold text-candongueiro-white/90 backdrop-blur-md">
          {right}
        </div>
      )}
    </footer>
  );
}
