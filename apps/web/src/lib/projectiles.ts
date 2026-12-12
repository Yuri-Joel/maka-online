/**
 * Projécteis vistos no cliente. O servidor manda spawn (origem, direcção, velocidade, alcance) e o cliente anda
 * sozinho em linha recta até chegar hit, blocked ou land; bounce recomeça de outro ponto noutra direcção.
 */
import type { ItemKind, ProjectileMessage } from "@maka/shared";

export interface FlyingItem {
  id: number;
  item: ItemKind;
  ownerId: string;
  x0: number;
  z0: number;
  dx: number;
  dz: number;
  speed: number;
  range: number;
  /** performance.now() do último spawn/bounce */
  t0: number;
  /** já tinha ressaltado (o bidão anda baixo depois) */
  bounced: boolean;
}

const flying = new Map<number, FlyingItem>();
const listeners = new Set<() => void>();
let ids: number[] = [];

function changed() {
  ids = [...flying.keys()];
  for (const l of listeners) l();
}

export const projectileStore = {
  get(id: number) {
    return flying.get(id);
  },
  ids() {
    return ids;
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  /** Aplica uma mensagem do servidor. Devolve o objecto (antes de acabar), para os efeitos. */
  apply(m: ProjectileMessage): FlyingItem | undefined {
    const now = performance.now();
    if (m.type === "spawn") {
      const f: FlyingItem = { id: m.id, item: m.item, ownerId: m.ownerId, x0: m.x, z0: m.z, dx: m.dx, dz: m.dz, speed: m.speed, range: m.range, t0: now, bounced: false };
      flying.set(m.id, f);
      changed();
      return f;
    }
    const f = flying.get(m.id);
    if (!f) return undefined;
    if (m.type === "bounce") {
      Object.assign(f, { x0: m.x, z0: m.z, dx: m.dx, dz: m.dz, speed: m.speed, range: m.range, t0: now, bounced: true });
      return f;
    }
    flying.delete(m.id);
    changed();
    return f;
  },
  clear() {
    flying.clear();
    changed();
  },
};

/** Posição actual (andada, sem passar do alcance) e fracção do caminho. */
export function flyingPos(f: FlyingItem, now: number): { x: number; z: number; frac: number } {
  const d = Math.min(f.range, ((now - f.t0) / 1000) * f.speed);
  return { x: f.x0 + f.dx * d, z: f.z0 + f.dz * d, frac: f.range > 0 ? d / f.range : 1 };
}
