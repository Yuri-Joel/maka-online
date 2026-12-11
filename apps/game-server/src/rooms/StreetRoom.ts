import { Room, type Client } from "@colyseus/core";
import {
  AUTH_COOKIE,
  DEFAULT_MAP_ID,
  InputMessageSchema,
  MAPS,
  HEAT_DECAY_PER_S,
  HEAT_MAX,
  HEAT_PER_HIT,
  JoinOptionsSchema,
  MAX_PLAYERS,
  MAX_PLAYERS_PER_TEAM,
  MSG,
  PingMessageSchema,
  RECONNECT_TIMEOUT_S,
  TEAMS,
  TICK_MS,
  randomRoomCode,
  type MatchEndedMessage,
  type TeamOrDraw,
  type Team,
  type TokenClaims,
} from "@maka/shared";
import { readCookie, verifyPlayerToken } from "@maka/shared/server";
import { env } from "../config";
import { Player, StreetState } from "./StreetState";
import {
  enqueueInput,
  newRuntime,
  pickSpawn,
  teamStanding,
  tickWorld,
  winnerOnTime,
  type PlayerRuntime,
  type World,
} from "./sim";
import { createAmbient, tickAmbient, type Ambient } from "./ambient";
import { createArsenal, tickArsenal, type Arsenal } from "./arsenal";

/** Registo do jogo (golpes, vidas perdidas, armas) no terminal; desligado nos testes e em produção. */
const GAME_LOG = process.env.MAKA_GAME_LOG === "1" || (process.env.NODE_ENV === "development" && !process.env.VITEST);

/** Tempo que a sala espera depois do fim antes de fechar. */
const END_LINGER_MS = 10_000;

export class StreetRoom extends Room<{ state: StreetState; client: Client<{ auth: TokenClaims }> }> {
  maxClients = MAX_PLAYERS;
  state = new StreetState();

  private runtime = new Map<string, PlayerRuntime>();
  private world!: World;
  private ambient!: Ambient;
  private arsenal!: Arsenal;
  /** MAKA com casas decimais (o estado leva só o inteiro) */
  private heat = 0;
  /** equipas que já tiveram jogadores nesta partida (o fim por eliminação só conta com as duas presentes) */
  private teamsSeen = new Set<Team>();
  /** Reconexões pendentes (sessão que caiu e ainda está nos 10 s de espera). */
  private pendingReconnects = new Map<string, { reject: Function }>();
  private nowMs = 0;

  /**
   * Corre antes do onJoin, no pedido de matchmaking. O token vem:
   *  - do cookie httpOnly (browser, a api e o game-server no mesmo site), ou
   *  - de client.auth.token (Authorization: Bearer), usado pelos bots e testes.
   */
  static async onAuth(token: string | undefined, _options: unknown, context: { headers?: Headers | Record<string, unknown> }) {
    const raw = token || readCookie(headerValue(context?.headers, "cookie"), AUTH_COOKIE);
    if (!raw) throw new Error("unauthorized");
    const claims = await verifyPlayerToken(raw, env().JWT_SECRET);
    if (!claims) throw new Error("unauthorized");
    return claims;
  }

  onCreate(rawOptions: unknown) {
    // o mapa é escolhido por quem cria a sala
    const options = JoinOptionsSchema.safeParse(rawOptions ?? {});
    const map = MAPS[(options.success && options.data.mapId) || DEFAULT_MAP_ID];
    this.state.mapId = map.id;
    const log = GAME_LOG ? (msg: string) => console.info(`[sala ${this.roomId}] ${msg}`) : undefined;
    this.world = { players: this.state.players, runtime: this.runtime, nowMs: 0, events: [], map, log };
    this.ambient = createAmbient(map, this.state.npcs, this.state.vehicles, 0);
    this.arsenal = createArsenal(map, this.state.weapons);

    this.onMessage(MSG.input, (client, payload) => {
      const parsed = InputMessageSchema.safeParse(payload);
      if (!parsed.success) return; // input inválido: ignorado em silêncio
      const player = this.state.players.get(client.sessionId);
      const rt = this.runtime.get(client.sessionId);
      if (!player || !rt || this.state.phase !== "playing") return;
      enqueueInput(player, rt, parsed.data);
    });

    this.onMessage(MSG.ping, (client, payload) => {
      const parsed = PingMessageSchema.safeParse(payload);
      if (parsed.success) client.send(MSG.pong, parsed.data);
    });

    this.setPatchRate(TICK_MS);
    this.setSimulationInterval((dt) => this.update(dt), TICK_MS);
  }

  onJoin(client: Client, rawOptions: unknown, auth: TokenClaims) {
    // Mesma conta já presente (recarregou a página ou abriu outro separador): a última ligação ganha.
    for (const [oldId, rt] of this.runtime) {
      if (rt.userId === auth.sub) this.evict(oldId);
    }
    const options = JoinOptionsSchema.safeParse(rawOptions ?? {});
    const team = this.pickTeam(options.success ? options.data.team : undefined);

    const spawn = pickSpawn(this.state.players.values(), this.world.map);
    const player = new Player();
    player.id = client.sessionId;
    player.name = auth.nickname;
    player.team = team;
    player.x = spawn.x;
    player.z = spawn.z;
    player.dir = 0;

    this.state.players.set(client.sessionId, player);
    this.teamsSeen.add(team);
    this.runtime.set(client.sessionId, newRuntime(auth.sub));
  }

  /** Ligação caiu sem querer: guarda o lugar durante RECONNECT_TIMEOUT_S. */
  async onDrop(client: Client) {
    const player = this.state.players.get(client.sessionId);
    if (player) player.connected = false;
    const rt = this.runtime.get(client.sessionId);
    if (rt) rt.queue.length = 0;
    const pending = this.allowReconnection(client, RECONNECT_TIMEOUT_S);
    this.pendingReconnects.set(client.sessionId, pending);
    try {
      await pending;
    } catch {
      // expirou, foi substituída ou a sala está a fechar: o onLeave trata da saída
    } finally {
      this.pendingReconnects.delete(client.sessionId);
    }
  }

  onReconnect(client: Client) {
    const player = this.state.players.get(client.sessionId);
    if (player) player.connected = true;
  }

  /** Saída definitiva (voluntária ou depois de expirar a reconexão). */
  onLeave(client: Client) {
    this.state.players.delete(client.sessionId);
    this.runtime.delete(client.sessionId);
  }

  /** Tira uma sessão antiga da mesma conta: cancela a reconexão pendente ou desliga o cliente. */
  private evict(sessionId: string) {
    this.state.players.delete(sessionId);
    this.runtime.delete(sessionId);
    const pending = this.pendingReconnects.get(sessionId);
    if (pending) {
      pending.reject(new Error("replaced"));
      return;
    }
    this.clients.find((c) => c.sessionId === sessionId)?.leave(4001, "replaced");
  }

  private update(dtMs: number) {
    this.nowMs += dtMs;
    if (this.state.phase !== "playing") return;

    this.world.nowMs = this.nowMs;
    tickWorld(this.world);
    tickArsenal(this.world, this.arsenal);
    tickAmbient(this.world, this.ambient);

    // MAKA: cada golpe entre jogadores que acerta aumenta a confusão; desce devagar
    let fightHits = 0;
    for (const ev of this.world.events) {
      if (ev.kind === "car") continue;
      fightHits++;
      this.world.log?.(
        `golpe ${ev.kind}${ev.weapon ? ` (${ev.weapon}${ev.weaponBroke ? ", partiu-se" : ""})` : ""} ` +
          `${this.state.players.get(ev.attackerId)?.name} → ${this.state.players.get(ev.targetId)?.name}: ` +
          `${ev.damage}${ev.blocked ? " (defendido)" : ""}${ev.lifeLost ? ", perdeu uma vida" : ""}`,
      );
    }
    this.heat = Math.max(0, Math.min(HEAT_MAX, this.heat + fightHits * HEAT_PER_HIT - HEAT_DECAY_PER_S * (dtMs / 1000)));
    this.state.heat = Math.round(this.heat);

    for (const ev of this.world.events) this.broadcast(MSG.hit, ev);
    this.world.events.length = 0;
    for (const w of this.ambient.water) this.broadcast(MSG.water, w);
    this.ambient.water.length = 0;

    // fim por eliminação: as duas equipas jogaram e uma ficou sem ninguém de pé
    if (this.teamsSeen.size === 2) {
      const s = teamStanding(this.state.players.values());
      if (s.red.alive === 0 || s.blue.alive === 0) {
        const winner: TeamOrDraw = s.red.alive > 0 ? "red" : s.blue.alive > 0 ? "blue" : "draw";
        return this.endMatch("team_eliminated", winner);
      }
    }

    this.state.timeLeftMs = Math.max(0, this.state.timeLeftMs - dtMs);
    if (this.state.timeLeftMs === 0) this.endMatch("time_up", winnerOnTime(this.state.players.values()));
  }

  private endMatch(reason: MatchEndedMessage["reason"], winner: TeamOrDraw) {
    this.state.phase = "ended";
    this.state.winner = winner;
    for (const p of this.state.players.values()) if (!p.out) p.anim = "idle";
    const msg: MatchEndedMessage = { reason, winner, nextRoomCode: randomRoomCode() };
    this.broadcast(MSG.matchEnded, msg);
    void this.lock();
    this.clock.setTimeout(() => void this.disconnect(), END_LINGER_MS);
  }

  private pickTeam(wanted: Team | undefined): Team {
    const count = (t: Team) => [...this.state.players.values()].filter((p) => p.team === t).length;
    // a equipa pedida só se não desequilibrar: com 1 contra 0, o seguinte vai para a outra (senão ninguém luta)
    if (wanted && count(wanted) < MAX_PLAYERS_PER_TEAM) {
      const other = TEAMS.find((t) => t !== wanted)!;
      if (count(wanted) <= count(other)) return wanted;
    }
    return [...TEAMS].sort((a, b) => count(a) - count(b))[0]!;
  }
}

function headerValue(headers: Headers | Record<string, unknown> | undefined, name: string): string | undefined {
  if (!headers) return undefined;
  if (typeof (headers as Headers).get === "function") return (headers as Headers).get(name) ?? undefined;
  const v = (headers as Record<string, unknown>)[name];
  return typeof v === "string" ? v : Array.isArray(v) ? v.join("; ") : undefined;
}
