"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useRef } from "react";

export interface PerfStats {
  fps: number;
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

export function DevPerfCollector({
  onUpdate,
}: {
  onUpdate: (stats: PerfStats) => void;
}) {
  const { gl } = useThree();
  const frames = useRef(0);
  const lastTime = useRef(performance.now());

  useFrame(() => {
    frames.current += 1;
    const now = performance.now();
    const elapsed = now - lastTime.current;
    if (elapsed >= 500) {
      const fps = Math.round((frames.current * 1000) / elapsed);
      onUpdate({
        fps,
        calls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
      });
      frames.current = 0;
      lastTime.current = now;
    }
  });

  return null;
}

export function DevPerfOverlay({ stats }: { stats: PerfStats | null }) {
  if (!stats) return null;

  const fpsColor =
    stats.fps >= 50
      ? "text-emerald-400"
      : stats.fps >= 30
        ? "text-accent-yellow"
        : "text-accent-red";

  return (
    <div className="pointer-events-none fixed bottom-2 left-2 z-30 hidden rounded-lg border border-white/20 bg-black/75 px-2.5 py-1.5 font-mono text-[11px] leading-tight text-slate-200 sm:block">
      <div>
        FPS: <span className={`font-bold ${fpsColor}`}>{stats.fps}</span> |
        Calls: <span className="font-bold">{stats.calls}</span>
      </div>
      <div>
        Tris: <span className="font-bold">{stats.triangles}</span> | Geo:{" "}
        <span className="font-bold">{stats.geometries}</span> | Tex:{" "}
        <span className="font-bold">{stats.textures}</span>
      </div>
    </div>
  );
}
