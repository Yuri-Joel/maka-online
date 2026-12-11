/**
 * Entidades do servidor que não são jogadores (carros, figurantes, zungueira, polícias).
 * Interpola entidades que mudam de rumo (figurantes) e faz dead-reckoning suave
 * por velocidade para carros, evitando saltos quando o intervalo entre patches oscila.
 */

interface Snap {
  x: number;
  z: number;
  dir: number;
  t: number;
}

export interface Sampled {
  x: number;
  z: number;
  dir: number;
}

export class EntityStore<T extends { x: number; z: number; dir: number; speed?: number }> {
  private items = new Map<string, { prev: Snap; cur: Snap; data: T }>();

  /** Actualiza a partir do estado; devolve true se apareceram ou desapareceram entidades. */
  sync(entries: Array<[string, T]>, now = performance.now()): boolean {
    let changed = false;
    const seen = new Set<string>();
    for (const [id, data] of entries) {
      seen.add(id);
      const snap = { x: data.x, z: data.z, dir: data.dir, t: now };
      const it = this.items.get(id);
      if (!it) {
        this.items.set(id, { prev: snap, cur: snap, data });
        changed = true;
      } else {
        if (it.cur.x !== snap.x || it.cur.z !== snap.z || it.cur.dir !== snap.dir) {
          it.prev = it.cur;
          it.cur = snap;
        }
        it.data = data;
      }
    }
    for (const id of [...this.items.keys()]) {
      if (!seen.has(id)) {
        this.items.delete(id);
        changed = true;
      }
    }
    return changed;
  }

  ids(): string[] {
    return [...this.items.keys()];
  }

  data(id: string): T | undefined {
    return this.items.get(id)?.data;
  }

  /**
   * lead = 0: interpola entre o penúltimo e o último patch (ideal para NPCs).
   * lead = 1: dead-reckoning suave pela velocidade real do veículo (máx. 120 ms)
   * para o carro visual bater certo com a colisão do servidor sem saltos.
   */
  sample(id: string, now = performance.now(), lead = 0): Sampled | null {
    const it = this.items.get(id);
    if (!it) return null;
    const { prev, cur, data } = it;

    if (lead > 0 && typeof data.speed === "number") {
      const elapsedS = Math.min(0.12, Math.max(0, (now - cur.t) / 1000));
      return {
        x: cur.x + Math.sin(cur.dir) * data.speed * elapsedS,
        z: cur.z + Math.cos(cur.dir) * data.speed * elapsedS,
        dir: cur.dir,
      };
    }

    const span = cur.t - prev.t;
    if (span <= 1) return { x: cur.x, z: cur.z, dir: cur.dir };
    const f = Math.max(0, Math.min(1.2, (now - cur.t) / span));
    return {
      x: prev.x + (cur.x - prev.x) * f,
      z: prev.z + (cur.z - prev.z) * f,
      dir: lerpAngle(prev.dir, cur.dir, Math.min(1, f)),
    };
  }

  clear() {
    this.items.clear();
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
