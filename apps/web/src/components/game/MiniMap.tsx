"use client";

import type { MapDef, NpcState, PoliceState, Team, VehicleState } from "@maka/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CameraViewMode } from "@/components/game/CameraRig";
import type { CharacterVisualState } from "@/components/game/PlayerCharacter";
import type { EntityStore } from "@/lib/entityStore";

interface MiniMapMeta {
  team: Team;
  police: boolean;
  npc: boolean;
  npcRole: string;
  out: boolean;
}

interface MiniMapProps {
  map: MapDef;
  localRef: React.RefObject<CharacterVisualState>;
  remoteRefs: React.RefObject<Map<string, React.RefObject<CharacterVisualState | null>>>;
  metaRef: React.RefObject<Record<string, MiniMapMeta>>;
  policeStore: EntityStore<PoliceState>;
  vehicleStore: EntityStore<VehicleState>;
  npcStore: EntityStore<NpcState>;
  weaponDropsRef: React.RefObject<readonly { x: number; z: number; kind?: string }[]>;
  cameraMode: CameraViewMode;
  myTeam: Team;
  visible: boolean;
  onClose: () => void;
}

const COMPACT_W = 152;
const COMPACT_H = 114;
const LARGE_W = 264;
const LARGE_H = 198;

export function MiniMap({
  map,
  localRef,
  remoteRefs,
  metaRef,
  policeStore,
  vehicleStore,
  npcStore,
  weaponDropsRef,
  cameraMode,
  myTeam,
  visible,
  onClose,
}: MiniMapProps) {
  const [expanded, setExpanded] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const w = expanded ? LARGE_W : COMPACT_W;
  const h = expanded ? LARGE_H : COMPACT_H;

  // Desenho estático do mapa em cache (só recalcula se mudar de mapa ou tamanho)
  const baseCanvas = useMemo(() => {
    if (typeof document === "undefined") return null;
    const off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    const ctx = off.getContext("2d");
    if (!ctx) return null;

    const b = map.bounds;
    const spanX = b.maxX - b.minX || 1;
    const spanZ = b.maxZ - b.minZ || 1;
    const tx = (x: number) => ((x - b.minX) / spanX) * w;
    const tz = (z: number) => ((z - b.minZ) / spanZ) * h;
    const sw = (v: number) => (v / spanX) * w;
    const sh = (v: number) => (v / spanZ) * h;

    // Fundo do terreno
    ctx.fillStyle =
      map.id === "ilha" ? "#d6b98c" : map.id === "talatona" ? "#3f4650" : "#7c4727";
    ctx.fillRect(0, 0, w, h);

    // Zonas lentas (mar na Ilha / valas no Golf 2)
    for (const s of map.slowZones ?? []) {
      ctx.fillStyle = s.id.startsWith("agua") ? "#0284c7" : "#4a331e";
      ctx.fillRect(tx(s.x - s.width / 2), tz(s.z - s.depth / 2), sw(s.width), sh(s.depth));
    }

    // Ruas e avenidas
    for (const s of map.streets) {
      ctx.fillStyle = s.surface === "asphalt" ? "#262c36" : "#a1643d";
      ctx.fillRect(tx(s.x - s.width / 2), tz(s.z - s.depth / 2), sw(s.width), sh(s.depth));
    }

    // Praça
    if (map.plaza) {
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(
        tx(map.plaza.x - map.plaza.width / 2),
        tz(map.plaza.z - map.plaza.depth / 2),
        sw(map.plaza.width),
        sh(map.plaza.depth),
      );
    }

    // Poças de lama
    ctx.fillStyle = "#4b2c17";
    for (const m of map.mud) {
      ctx.fillRect(tx(m.x - m.width / 2), tz(m.z - m.depth / 2), Math.max(2, sw(m.width)), Math.max(2, sh(m.depth)));
    }

    // Obstáculos (casas, barracas, árvores, candongueiros)
    for (const o of map.obstacles) {
      const rx = tx(o.x - o.width / 2);
      const rz = tz(o.z - o.depth / 2);
      const rw = Math.max(2, sw(o.width));
      const rd = Math.max(2, sh(o.depth));
      if (o.kind === "tree") {
        ctx.fillStyle = "#16a34a";
        ctx.beginPath();
        ctx.arc(tx(o.x), tz(o.z), Math.max(2, rw * 0.6), 0, Math.PI * 2);
        ctx.fill();
      } else if (o.kind === "candongueiro") {
        ctx.fillStyle = "#0057B8";
        ctx.fillRect(rx, rz, rw, rd);
      } else {
        ctx.fillStyle = o.kind === "wall" ? "#64748b" : "#e2d9cb";
        ctx.fillRect(rx, rz, rw, rd);
        ctx.strokeStyle = "rgba(5,16,36,0.55)";
        ctx.lineWidth = 0.7;
        ctx.strokeRect(rx, rz, rw, rd);
      }
    }

    return off;
  }, [map, w, h]);

  // Atualização em tempo real a 10 Hz sem mexer em estado React
  useEffect(() => {
    if (!visible || !baseCanvas) return;

    const b = map.bounds;
    const spanX = b.maxX - b.minX || 1;
    const spanZ = b.maxZ - b.minZ || 1;
    const tx = (x: number) => ((x - b.minX) / spanX) * w;
    const tz = (z: number) => ((z - b.minZ) / spanZ) * h;

    const draw = () => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!ctx) return;

      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(baseCanvas, 0, 0);

      // Armas no chão
      ctx.fillStyle = "#FFD100";
      for (const drop of weaponDropsRef.current) {
        if (drop.kind === "pistola" || drop.kind === "ak") continue;
        ctx.fillRect(tx(drop.x) - 1.5, tz(drop.z) - 1.5, 3, 3);
      }
      // armas de fogo: ponto grande a piscar (38 vermelho, AK laranja)
      const blink = 0.55 + 0.45 * Math.sin(performance.now() / 160);
      for (const drop of weaponDropsRef.current) {
        if (drop.kind !== "pistola" && drop.kind !== "ak") continue;
        ctx.globalAlpha = blink;
        ctx.fillStyle = drop.kind === "ak" ? "#ff8a00" : "#ff3b30";
        ctx.beginPath();
        ctx.arc(tx(drop.x), tz(drop.z), 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Trânsito / carro da polícia
      for (const vid of vehicleStore.ids()) {
        const v = vehicleStore.data(vid);
        if (!v) continue;
        const vx = tx(v.x);
        const vz = tz(v.z);
        ctx.save();
        ctx.translate(vx, vz);
        ctx.rotate(-v.dir);
        ctx.fillStyle = v.kind === "police" ? "#3b82f6" : v.kind === "candongueiro" ? "#0ea5e9" : "#94a3b8";
        ctx.fillRect(-2.5, -4, 5, 8);
        ctx.restore();
      }

      // Zungueira
      for (const nid of npcStore.ids()) {
        const n = npcStore.data(nid);
        if (!n || n.kind !== "zungueira" || n.stock <= 0) continue;
        ctx.fillStyle = "#38bdf8";
        ctx.beginPath();
        ctx.arc(tx(n.x), tz(n.z), 3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Outros jogadores + polícia
      const flashBlue = Math.floor(performance.now() / 220) % 2 === 0;
      const meta = metaRef.current;
      for (const [id, ref] of remoteRefs.current) {
        const s = ref.current;
        const m = meta[id];
        if (!s || m?.out) continue;
        const px = tx(s.x);
        const pz = tz(s.z);
        if (m?.police) {
          ctx.fillStyle = flashBlue ? "#3b82f6" : "#ef4444";
          ctx.beginPath();
          ctx.arc(px, pz, 3.2, 0, Math.PI * 2);
          ctx.fill();
        } else if (m?.npc) {
          ctx.fillStyle = m.npcRole === "brawler" || m.npcRole === "thrower" ? "#fb923c" : "rgba(255,255,255,0.45)";
          ctx.beginPath();
          ctx.arc(px, pz, 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = m?.team === myTeam ? "#38bdf8" : "#f43f5e";
          ctx.beginPath();
          ctx.arc(px, pz, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Polícia no modo Demo
      for (const pid of policeStore.ids()) {
        const p = policeStore.data(pid);
        if (!p) continue;
        ctx.fillStyle = flashBlue ? "#3b82f6" : "#ef4444";
        ctx.beginPath();
        ctx.arc(tx(p.x), tz(p.z), 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Jogador local: seta direcional amarela + cone de visão em 1ª/2ª pessoa
      const me = localRef.current;
      if (me) {
        const mx = tx(me.x);
        const mz = tz(me.z);
        ctx.save();
        ctx.translate(mx, mz);
        // No mundo XZ: dir = 0 aponta para +Z (para baixo no minimapa) e +dir roda anti-horário para +X
        ctx.rotate(-me.dir);

        if (cameraMode !== "iso") {
          ctx.fillStyle = "rgba(255, 209, 0, 0.25)";
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-9, 18);
          ctx.lineTo(9, 18);
          ctx.closePath();
          ctx.fill();
        }

        ctx.fillStyle = "#FFD100";
        ctx.strokeStyle = "#051024";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, 5.5);
        ctx.lineTo(-4, -4);
        ctx.lineTo(0, -2);
        ctx.lineTo(4, -4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    };

    draw();
    const timer = setInterval(draw, 100);
    return () => clearInterval(timer);
  }, [visible, baseCanvas, map, w, h, localRef, remoteRefs, metaRef, policeStore, vehicleStore, npcStore, weaponDropsRef, cameraMode, myTeam]);

  if (!visible) return null;

  return (
    <div className="pointer-events-auto fixed right-3 top-[6.8rem] z-20 overflow-hidden rounded-xl border-2 border-accent-yellow/80 bg-[#051024]/90 shadow-2xl backdrop-blur-md sm:top-[7.4rem]">
      <div className="flex items-center justify-between gap-2 border-b border-white/15 bg-black/35 px-2 py-1">
        <span className="truncate font-display text-[10px] tracking-wider text-accent-yellow uppercase">
          {map.name}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? "Reduzir mapa" : "Ampliar mapa"}
            className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-extrabold text-white hover:bg-white/25"
          >
            {expanded ? "−" : "+"}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar pré-visualização do mapa"
            className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-extrabold text-white/80 hover:bg-accent-red hover:text-white"
          >
            ×
          </button>
        </div>
      </div>
      <canvas ref={canvasRef} width={w} height={h} className="block" />
    </div>
  );
}
