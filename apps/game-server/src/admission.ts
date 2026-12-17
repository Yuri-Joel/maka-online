/**
 * Porta de entrada do servidor de jogo: quando está cheio, quem chega fica numa fila (regras e mensagens em
 * packages/shared/src/queue.ts). Os jogadores que já estão a jogar nunca são afectados (as reconexões não passam aqui).
 *
 * "Cheio" (LoadMonitor, medido a cada segundo):
 *  - processador: o tempo ocupado do processo (event loop) acima de maxElu, em média nos últimos 5 s;
 *  - memória do processo (RSS) acima de maxRssMb, ou memória livre da máquina abaixo de minFreeMemMb;
 *  - Redis acima de maxRedisRatio do seu limite (maxmemory);
 *  - lotação: maxRooms salas ou maxPlayers jogadores (pessoas; bots e figurantes não contam).
 * Para não andar a ligar e desligar, só deixa de estar cheio com folga (resumeElu, 90% da memória…).
 *
 * A fila (AdmissionQueue) é por ordem de chegada. Com o servidor livre e a fila vazia entra-se logo; com fila,
 * entram no máximo admitPerWindow a cada admitWindowMs (sem enxurrada logo a seguir a abrir). Quem é admitido
 * recebe passe por PASS_MS (a entrada rápida faz até 3 pedidos seguidos: procurar sala, outra, criar).
 */
import { performance } from "node:perf_hooks";
import os from "node:os";
import { QUEUE_STALE_MS, type QueueStatus } from "@maka/shared";

export interface LoadLimits {
  maxElu: number;
  resumeElu: number;
  maxRssMb: number;
  minFreeMemMb: number;
  maxRedisRatio: number;
  maxRooms: number;
  maxPlayers: number;
  admitPerWindow: number;
  admitWindowMs: number;
}

export interface Load {
  /** 0..1, tempo ocupado do event loop (média dos últimos segundos) */
  elu: number;
  rssMb: number;
  freeMemMb: number;
  /** memória usada / maxmemory do Redis; null sem Redis ou sem limite */
  redisRatio: number | null;
  rooms: number;
  players: number;
}

export const DEFAULT_LIMITS: LoadLimits = {
  maxElu: 0.85,
  resumeElu: 0.7,
  maxRssMb: 900,
  minFreeMemMb: 150,
  maxRedisRatio: 0.9,
  maxRooms: 60,
  maxPlayers: 300,
  admitPerWindow: 4,
  admitWindowMs: 2_000,
};

const PASS_MS = 30_000;
/** nunca guardar mais do que isto na fila (memória) */
const MAX_QUEUE = 5_000;

/** Porque está cheio (null = não está). `wasBusy`: já estava; para sair é preciso folga. */
export function overloadReason(l: Load, lim: LoadLimits, wasBusy: boolean): string | null {
  const k = wasBusy ? 0.9 : 1;
  if (l.elu > (wasBusy ? lim.resumeElu : lim.maxElu)) return `processador ${(l.elu * 100).toFixed(0)}%`;
  if (l.rssMb > lim.maxRssMb * k) return `memória do jogo ${l.rssMb.toFixed(0)} MB`;
  if (l.freeMemMb < lim.minFreeMemMb * (wasBusy ? 1.25 : 1)) return `memória livre ${l.freeMemMb.toFixed(0)} MB`;
  if (l.redisRatio !== null && l.redisRatio > lim.maxRedisRatio - (wasBusy ? 0.05 : 0))
    return `Redis ${(l.redisRatio * 100).toFixed(0)}%`;
  if (l.rooms >= lim.maxRooms) return `${l.rooms} salas`;
  if (l.players >= lim.maxPlayers) return `${l.players} jogadores`;
  return null;
}

export type Decision = { ok: true } | { ok: false; status: QueueStatus };

export class AdmissionQueue {
  /** por ordem de chegada (o Map guarda a ordem): queueId → conta e últimas vezes */
  private entries = new Map<string, { uid: string; seen: number }>();
  private passes = new Map<string, number>();
  private admits: number[] = [];

  constructor(private limits: LoadLimits) {}

  get size() {
    return this.entries.size;
  }

  decide(queueId: string | undefined, uid: string, busy: boolean, now = Date.now()): Decision {
    this.prune(now);
    if (queueId && (this.passes.get(queueId) ?? 0) > now) return { ok: true };

    // livre e ninguém à espera: entra logo
    if (!busy && this.entries.size === 0) {
      if (queueId) this.passes.set(queueId, now + PASS_MS);
      return { ok: true };
    }

    if (queueId) this.touch(queueId, uid, now);
    const position = queueId ? this.positionOf(queueId) : this.entries.size + 1;
    if (!busy && position <= this.limits.admitPerWindow - this.admits.length) {
      if (queueId) {
        this.entries.delete(queueId);
        this.passes.set(queueId, now + PASS_MS);
      }
      this.admits.push(now);
      return { ok: true };
    }
    return { ok: false, status: { position, total: Math.max(position, this.entries.size) } };
  }

  private touch(queueId: string, uid: string, now: number) {
    const cur = this.entries.get(queueId);
    if (cur) {
      cur.seen = now;
      return;
    }
    // uma vez por conta: um separador novo substitui o lugar do antigo (fica no fim)
    for (const [id, e] of this.entries) if (e.uid === uid) this.entries.delete(id);
    if (this.entries.size >= MAX_QUEUE) return;
    this.entries.set(queueId, { uid, seen: now });
  }

  private positionOf(queueId: string): number {
    let i = 1;
    for (const id of this.entries.keys()) {
      if (id === queueId) return i;
      i++;
    }
    return this.entries.size + 1;
  }

  private prune(now: number) {
    for (const [id, e] of this.entries) if (now - e.seen > QUEUE_STALE_MS) this.entries.delete(id);
    for (const [id, t] of this.passes) if (t <= now) this.passes.delete(id);
    while (this.admits.length && now - this.admits[0]! > this.limits.admitWindowMs) this.admits.shift();
  }
}

/** Contagem de salas e pessoas neste processo (a StreetRoom avisa). */
export const occupancy = { rooms: 0, players: 0, byUid: new Map<string, number>() };

export function countIn(uid: string) {
  occupancy.players++;
  occupancy.byUid.set(uid, (occupancy.byUid.get(uid) ?? 0) + 1);
}

export function countOut(uid: string) {
  occupancy.players--;
  const n = (occupancy.byUid.get(uid) ?? 1) - 1;
  if (n > 0) occupancy.byUid.set(uid, n);
  else occupancy.byUid.delete(uid);
}

/**
 * Mede a carga a cada segundo e diz se está cheio. `redisRatio` vem de fora (o presence.ts tem o cliente Redis).
 */
export class LoadMonitor {
  busy = false;
  reason: string | null = null;
  last: Load = { elu: 0, rssMb: 0, freeMemMb: Infinity, redisRatio: null, rooms: 0, players: 0 };
  private timer: NodeJS.Timeout | null = null;
  private eluSamples: number[] = [];
  private prevElu = performance.eventLoopUtilization();
  private redisRatio: number | null = null;
  private ticks = 0;

  constructor(
    private limits: LoadLimits,
    private readRedisRatio: () => Promise<number | null> = async () => null,
  ) {}

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.sample(), 1_000);
    this.timer.unref();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private sample() {
    const now = performance.eventLoopUtilization();
    const delta = performance.eventLoopUtilization(now, this.prevElu);
    this.prevElu = now;
    this.eluSamples.push(delta.utilization);
    if (this.eluSamples.length > 5) this.eluSamples.shift();
    // o Redis a cada 5 s chega (é um pedido pela rede)
    if (this.ticks++ % 5 === 0) {
      void this.readRedisRatio()
        .then((r) => (this.redisRatio = r))
        .catch(() => (this.redisRatio = null));
    }
    this.last = {
      elu: this.eluSamples.reduce((a, b) => a + b, 0) / this.eluSamples.length,
      rssMb: process.memoryUsage.rss() / 1048576,
      freeMemMb: os.freemem() / 1048576,
      redisRatio: this.redisRatio,
      rooms: occupancy.rooms,
      players: occupancy.players,
    };
    const reason = overloadReason(this.last, this.limits, this.busy);
    if (!!reason !== this.busy) {
      if (reason) console.warn(`[fila] servidor cheio (${reason}): quem chega fica na fila`);
      else console.info(`[fila] servidor com folga outra vez (era: ${this.reason}): a fila anda`);
    }
    this.busy = !!reason;
    this.reason = reason;
  }
}
