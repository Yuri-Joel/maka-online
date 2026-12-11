import {
  type InputMessage,
  type PlayerState,
} from "@maka/shared";

export const INTERPOLATION_BUFFER_MS = 100;
const RECONCILE_THRESHOLD = 0.08;

export interface TimedSnapshot {
  timestamp: number;
  state: PlayerState;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class RemoteInterpolationBuffer {
  private buffers = new Map<string, TimedSnapshot[]>();

  push(snapshot: PlayerState, timestamp: number = Date.now()): void {
    let list = this.buffers.get(snapshot.id);
    if (!list) {
      list = [];
      this.buffers.set(snapshot.id, list);
    }
    list.push({ timestamp, state: { ...snapshot } });
    if (list.length > 20) {
      list.shift();
    }
  }

  remove(playerId: string): void {
    this.buffers.delete(playerId);
  }

  clear(): void {
    this.buffers.clear();
  }

  sample(playerId: string, now: number = Date.now()): PlayerState | null {
    const list = this.buffers.get(playerId);
    if (!list || list.length === 0) return null;

    const renderTime = now - INTERPOLATION_BUFFER_MS;

    if (renderTime <= list[0].timestamp) {
      return list[0].state;
    }

    const last = list[list.length - 1];
    if (renderTime >= last.timestamp) {
      return last.state;
    }

    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i];
      const b = list[i + 1];
      if (renderTime >= a.timestamp && renderTime <= b.timestamp) {
        const span = b.timestamp - a.timestamp;
        const t = span > 0 ? (renderTime - a.timestamp) / span : 0;
        return {
          ...b.state,
          x: a.state.x + (b.state.x - a.state.x) * t,
          z: a.state.z + (b.state.z - a.state.z) * t,
          dir: lerpAngle(a.state.dir, b.state.dir, t),
          anim: b.state.anim,
        };
      }
    }

    return last.state;
  }
}

/** Um passo da previsão: o mesmo que o servidor faz com este input (mapa, lama, factor da animação, corpos). */
export type PredictStep = (pos: { x: number; z: number }, input: InputMessage, speedFactor: number) => { x: number; z: number };

export class PendingInputQueue {
  /** inputs enviados e ainda não confirmados, com o factor de velocidade com que foram previstos */
  private pending: Array<{ input: InputMessage; factor: number }> = [];

  enqueue(input: InputMessage, factor = 1): void {
    this.pending.push({ input, factor });
    if (this.pending.length > 120) {
      this.pending.shift();
    }
  }

  /**
   * O servidor confirmou até lastSeq e pôs-nos em (serverX, serverZ): volta a aplicar os inputs que faltam
   * com o mesmo passo da previsão. Erros pequenos corrigem-se aos poucos; grandes (empurrão, renascer) de uma vez.
   */
  reconcile(
    serverX: number,
    serverZ: number,
    lastSeq: number,
    currentX: number,
    currentZ: number,
    step: PredictStep,
  ): { x: number; z: number } {
    this.pending = this.pending.filter((p) => p.input.seq > lastSeq);

    let pos = { x: serverX, z: serverZ };
    for (const p of this.pending) pos = step(pos, p.input, p.factor);

    const err = Math.hypot(pos.x - currentX, pos.z - currentZ);
    if (err > 2.0) return pos;
    if (err > RECONCILE_THRESHOLD) {
      return {
        x: currentX + (pos.x - currentX) * 0.35,
        z: currentZ + (pos.z - currentZ) * 0.35,
      };
    }
    return { x: currentX, z: currentZ };
  }

  clear(): void {
    this.pending = [];
  }
}
