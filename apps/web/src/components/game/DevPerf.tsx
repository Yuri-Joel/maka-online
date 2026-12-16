"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";

export interface PerfStats {
  fps: number;
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  /** ms por frame nos useFrame (lógica), no gl.render (CPU do three) e fora do frame (React, rede, GC) */
  logicMs: number;
  renderMs: number;
  otherMs: number;
}

export function DevPerfCollector({
  onUpdate,
}: {
  onUpdate?: (stats: PerfStats) => void;
}) {
  const { gl, scene } = useThree();
  const get = useThree((st) => st.get);
  // só em dev: para experimentar na consola (window.__maka.gl / scene)
  useEffect(() => {
    (window as unknown as { __maka?: unknown }).__maka = { gl, scene };
  }, [gl, scene]);
  const frames = useRef(0);
  const lastTime = useRef(0);
  const acc = useRef({ frameStart: 0, logic: 0, render: 0 });

  // mede o tempo do gl.render (a lógica é o que vai do início do frame até ao render)
  useEffect(() => {
    const renderer = get().gl;
    const orig = renderer.render;
    const a = acc.current;
    renderer.render = function (sc, cam) {
      const t = performance.now();
      a.logic += t - a.frameStart;
      orig.call(renderer, sc, cam);
      a.render += performance.now() - t;
    };
    return () => {
      renderer.render = orig;
    };
  }, [get]);

  // prioridade negativa: corre antes de todos os outros useFrame (sem tirar o render automático)
  useFrame(() => {
    acc.current.frameStart = performance.now();
    frames.current += 1;
    const now = acc.current.frameStart;
    if (lastTime.current === 0) lastTime.current = now;
    const elapsed = now - lastTime.current;
    if (elapsed >= 500) {
      const n = frames.current;
      const logicMs = acc.current.logic / n;
      const renderMs = acc.current.render / n;
      const stats: PerfStats = {
        fps: Math.round((n * 1000) / elapsed),
        calls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
        logicMs: Math.round(logicMs * 10) / 10,
        renderMs: Math.round(renderMs * 10) / 10,
        otherMs: Math.round(Math.max(0, elapsed / n - logicMs - renderMs) * 10) / 10,
      };
      (window as unknown as { __makaPerf?: PerfStats }).__makaPerf = stats;
      onUpdate?.(stats);
      frames.current = 0;
      lastTime.current = now;
      acc.current.logic = 0;
      acc.current.render = 0;
    }
  }, -1000);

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
      <div>
        ms/frame: lógica {stats.logicMs} | render {stats.renderMs} | resto {stats.otherMs}
      </div>
    </div>
  );
}
