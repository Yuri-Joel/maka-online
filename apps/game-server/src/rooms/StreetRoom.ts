import { Room, ServerError, type Client } from "@colyseus/core";
import {
  AUTH_COOKIE,
  ChatInputSchema,
  type ChatMessage,
  DEFAULT_MAP_ID,
  type MapId,
  BALL_SYNC_HZ,
  newBall,
  randomMapId,
  stepBall,
  type BallState,
  InputMessageSchema,
  MAPS,
  HEAT_DECAY_PER_S,
  HEAT_MAX,
  HEAT_PER_HIT,
  FIREARMS_NOTICE,
  FIREARMS_SPAWNED_NOTICE,
  FIREARM_WAVES_MS,
  FIREARM_WAVE_KINDS,
  SHOT_HEAT,
  NPC_HIT_HEAT,
  NPC_KO_HEAT,
  QualityMessageSchema,
  isFighter,
  ffaSide,
  firearmDropId,
  isFreeForAll,
  crewsLobbyStatus,
  CREWS_MAX_PLAYERS,
  CREWS_START_COUNTDOWN_MS,
  CREW_REQUIRED_ERROR,
  SERVER_BUSY_CODE,
  busyMessage,
  firearmSpots,
  firearmWavesDue,
  wonMatch,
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
  BOT_RESPAWN_MS,
  DEFAULT_MODE,
  FFA_MAX_PLAYERS,
  LOBBY_COUNTDOWN_MS,
  MATCH_DURATION_MS,
  MAX_LIVES,
  HP_PER_LIFE,
  MODE_LABEL,
  OrderMessageSchema,
  SQUAD_SIZE_DEFAULT,
  SQUAD_WAIT_MS,
  SQUAD_MAX_LEADERS,
  SQUAD_START_AFTER_MS,
  DEFAULT_LIVES_MODE,
  POLICE_JAIL_MS,
  crewColor,
  QUICK_FILL_AFTER_MS,
  QUICK_FILL_BOTS,
  TEAM_MIN_PLAYERS,
  TEAM_SIZE_DEFAULT,
  decodeLook,
  encodeLook,
  lobbyFull,
  matchResult,
  matchXp,
  emptyInventory,
  type MatchResultsBody,
  randomAvatar,
  resolveLobby,
  type GameMode,
  type ItemKind,
  type NoticeMessage,
  type ScoreLine,
} from "@maka/shared";
import { readCookie, verifyPlayerToken } from "@maka/shared/server";
import { env } from "../config";
import { Player, StreetState } from "./StreetState";
import {
  enqueueInput,
  newRuntime,
  creditKos,
  spawnFor,
  freeSpotNear,
  teamStanding,
  tickWorld,
  type PlayerRuntime,
  type World,
} from "./sim";
import { createAmbient, tickAmbient, type Ambient } from "./ambient";
import { createCrowd, tickCrowd, type Crowd } from "./crowd";
import { createArsenal, placeFirearm, tickArsenal, type Arsenal } from "./arsenal";
import { createProjectiles, tickProjectiles } from "./projectiles";
import { tickGuns } from "./guns";
import { clearMatch, markInMatch } from "../presence";
import { addBot, createBots, giveOrder, tickBots, type Bots } from "./bots";
import { postMatchResults } from "../results";
import { createPolice, tickPolice, type PoliceForce } from "./police";
import { AdmissionQueue, DEFAULT_LIMITS, countIn, countOut, occupancy, type LoadLimits } from "../admission";

/** sessões de uma conta ao mesmo tempo, em todas as salas */
const MAX_SESSIONS_PER_ACCOUNT = 3;

/** Registo do jogo (golpes, vidas perdidas, armas) no terminal; desligado nos testes e em produção. */
const GAME_LOG = process.env.MAKA_GAME_LOG === "1" || (process.env.NODE_ENV === "development" && !process.env.VITEST);

/** Tempo que a sala espera depois do fim antes de fechar. */
const END_LINGER_MS = 10_000;

export class StreetRoom extends Room<{ state: StreetState; client: Client<{ auth: TokenClaims }> }> {
  maxClients = MAX_PLAYERS;
  /** o browser manda ~21 por segundo (inputs + ping); muito acima disto é abuso e o cliente é desligado */
  maxMessagesPerSecond = 120;
  state = new StreetState();

  private runtime = new Map<string, PlayerRuntime>();
  private world!: World;
  private ambient!: Ambient;
  private arsenal!: Arsenal;
  private projectiles = createProjectiles();
  /** MAKA com casas decimais (o estado leva só o inteiro) */
  private heat = 0;
  /** equipas que já tiveram jogadores nesta partida (o fim por eliminação só conta com as duas presentes) */
  private teamsSeen = new Set<Team>();
  /** Reconexões pendentes (sessão que caiu e ainda está nos 10 s de espera). */
  private pendingReconnects = new Map<string, { reject: Function }>();
  /** valor de presença "em jogo" desta sala: o código, ou "1" se não tem */
  private presenceMarker = "1";
  /** para onde vai o resultado da partida (a api); os testes trocam-no */
  static reportResults: (body: MatchResultsBody) => Promise<void> = postMatchResults;
  private nowMs = 0;
  private mode: GameMode = DEFAULT_MODE;
  private bots = createBots("normal");
  /** próxima cor em todos contra todos */
  private nextSlot = 0;
  /** todos contra todos: quantos chegaram a estar a jogar ao mesmo tempo (o "último de pé" só conta com 2 ou mais) */
  private ffaPeak = 0;
  private police: PoliceForce = createPolice();
  /** vidas infinitas (o padrão; esquadrões sempre): cai-se e volta-se, a partida dura sempre os 5 minutos */
  private infiniteLives = true;
  private lastChatAt = new Map<string, number>();
  private chatSeq = 0;

  /** Tempos de espera (os testes encurtam-nos). */
  static timing = {
    lobbyMs: LOBBY_COUNTDOWN_MS,
    squadWaitMs: SQUAD_WAIT_MS,
    squadStartMs: SQUAD_START_AFTER_MS,
    quickFillMs: QUICK_FILL_AFTER_MS,
    crewsStartMs: CREWS_START_COUNTDOWN_MS,
  };
  /** grupo contra grupo: a contagem para começar já está a correr (há grupos suficientes) */
  private crewsArmed = false;
  /** sala pública (entrada rápida) */
  private isPublic = false;
  /** entrada rápida: tempo com um humano sozinho; null = os bots já entraram (corre uma vez por sala) */
  private quickFillWaitMs: number | null = 0;
  /** armas de fogo: em todas as partidas, uma 38 e uma AK em cada vaga (ms desde o início; os testes encurtam) */
  static firearms: { waves: readonly number[] } = { waves: FIREARM_WAVES_MS };
  /**
   * Contagem das partidas de um grupo: o "Novo jogo" leva todos para uma sala nova (nextRoomCode), por isso o número
   * da partida seguinte fica guardado com esse código. Salas públicas: contagem do processo.
   */
  private static chain = new Map<string, number>();
  private static publicMatches = 0;
  private matchNo = 1;
  private crowd!: Crowd;
  private ball: BallState | null = null;
  private ballSyncMs = 0;
  private ballPrev = new Map<string, { x: number; z: number }>();
  private lowQuality = new Set<string>();
  /** figurantes por sala (os testes põem 0 ou outro número); por omissão o do mapa */
  static crowdSize: number | undefined = undefined;
  /** vagas de armas de fogo que já apareceram nesta partida */
  private firearmWaves = 0;

  /** Fila de espera (admission.ts): o index.ts põe os limites do .env e o medidor de carga; os testes trocam-nos. */
  static limits: LoadLimits = DEFAULT_LIMITS;
  static admission = new AdmissionQueue(DEFAULT_LIMITS);
  static load: { busy: boolean } = { busy: false };
  /** pessoas desta sala contadas na lotação do processo */
  private counted = new Map<string, string>();

  /**
   * Corre antes do onJoin, no pedido de matchmaking. O token vem:
   *  - do cookie httpOnly (browser, a api e o game-server no mesmo site), ou
   *  - de client.auth.token (Authorization: Bearer), usado pelos bots e testes.
   */
  static async onAuth(token: string | undefined, options: unknown, context: { headers?: Headers | Record<string, unknown> }) {
    const raw = token || readCookie(headerValue(context?.headers, "cookie"), AUTH_COOKIE);
    if (!raw) throw new Error("unauthorized");
    const claims = await verifyPlayerToken(raw, env().JWT_SECRET);
    if (!claims) throw new Error("unauthorized");
    // uma conta não ocupa várias salas ao mesmo tempo (3 dá folga para "Novo jogo" e reconexões)
    if ((occupancy.byUid.get(claims.sub) ?? 0) >= MAX_SESSIONS_PER_ACCOUNT) throw new Error("too_many_sessions");
    // servidor cheio: fica na fila (o browser volta a perguntar com o mesmo queueId)
    const parsed = JoinOptionsSchema.safeParse(options ?? {});
    const lim = StreetRoom.limits;
    const full = StreetRoom.load.busy || occupancy.rooms >= lim.maxRooms || occupancy.players >= lim.maxPlayers;
    const d = StreetRoom.admission.decide(parsed.success ? parsed.data.queueId : undefined, claims.sub, full);
    if (!d.ok) throw new ServerError(SERVER_BUSY_CODE, busyMessage(d.status));
    return claims;
  }

  onCreate(rawOptions: unknown) {
    occupancy.rooms++;
    // o mapa é escolhido por quem cria a sala
    const options = JoinOptionsSchema.safeParse(rawOptions ?? {});
    // o mapa é o de quem cria a sala; a entrada rápida (sala pública) sem mapa pedido sorteia um
    const asked = options.success ? options.data.mapId : undefined;
    const mapId: MapId = asked ?? (options.success && options.data.public ? randomMapId() : DEFAULT_MAP_ID);
    const map = MAPS[mapId];
    this.state.mapId = mapId;
    const log = GAME_LOG ? (msg: string) => console.info(`[sala ${this.roomId}] ${msg}`) : undefined;
    const friendlyFire = options.success && options.data.friendlyFire === true;
    this.presenceMarker = (options.success && options.data.roomCode) || "1";
    this.state.roomCode = (options.success && options.data.roomCode) || "";
    if (this.state.roomCode) {
      this.matchNo = StreetRoom.chain.get(this.state.roomCode) ?? 1;
      StreetRoom.chain.delete(this.state.roomCode);
    }
    this.world = { players: this.state.players, runtime: this.runtime, nowMs: 0, events: [], map, log, friendlyFire, throws: [], items: [] };
    // armas de fogo em todas as partidas (as salas que já começam a jogar não passam pelo startMatch)
    this.state.firearms = StreetRoom.firearms.waves.length > 0;

    // modo: o de quem cria a sala (a entrada rápida é sempre todos contra todos)
    const o = options.success ? options.data : undefined;
    this.mode = o?.public ? "ffa" : (o?.mode ?? DEFAULT_MODE);
    this.isPublic = o?.public === true;
    this.state.mode = this.mode;
    this.world.ffa = isFreeForAll(this.mode);
    this.infiniteLives = this.mode === "squads" || (o?.lives ?? DEFAULT_LIVES_MODE) === "infinite";
    this.state.infiniteLives = this.infiniteLives;
    if (this.mode === "crews") {
      // espera até haver grupos suficientes (crewsLobby); a contagem só arranca quando houver
      this.maxClients = CREWS_MAX_PLAYERS;
      this.state.phase = "waiting";
      this.state.countdownMs = 0;
    } else if (this.mode === "team") {
      this.state.teamSize = o?.teamSize ?? TEAM_SIZE_DEFAULT;
      this.maxClients = this.state.teamSize * 2;
      this.state.phase = "waiting";
      this.state.countdownMs = StreetRoom.timing.lobbyMs;
    } else if (this.mode === "squads") {
      this.state.teamSize = o?.squadSize ?? SQUAD_SIZE_DEFAULT;
      this.maxClients = SQUAD_MAX_LEADERS;
      this.bots = createBots(o?.difficulty ?? "normal");
      this.state.phase = "waiting";
      this.state.countdownMs = StreetRoom.timing.squadWaitMs;
    } else {
      this.maxClients = FFA_MAX_PLAYERS;
      this.state.phase = "playing";
    }
    this.ambient = createAmbient(map, this.state.npcs, this.state.vehicles, 0, Date.now(), 0);
    // figurantes (lutadores neutros do servidor): andam, vêem as lutas e entram na confusão aos 100%
    this.crowd = createCrowd(this.world, map, StreetRoom.crowdSize ?? map.pedestrians);
    this.arsenal = createArsenal(map, this.state.weapons);

    this.onMessage(MSG.input, (client, payload) => {
      const parsed = InputMessageSchema.safeParse(payload);
      if (!parsed.success) return; // input inválido: ignorado em silêncio
      const player = this.state.players.get(client.sessionId);
      const rt = this.runtime.get(client.sessionId);
      if (!player || !rt || this.state.phase === "ended") return;
      const input = parsed.data;
      // à espera de começar: pode andar e defender, mas não lutar
      if (this.state.phase === "waiting") {
        input.punch = false;
        input.grab = false;
        input.use = false;
        input.throw = undefined;
      }
      enqueueInput(player, rt, input);
    });

    // ordens ao esquadrão (só líderes humanos no modo esquadrões)
    this.onMessage(MSG.order, (client, payload) => {
      const parsed = OrderMessageSchema.safeParse(payload);
      if (!parsed.success || this.mode !== "squads") return;
      const p = this.state.players.get(client.sessionId);
      if (!p || p.bot) return;
      giveOrder(this.world, this.bots, client.sessionId, parsed.data.order);
    });

    // gráficos baixos num cliente: menos figurantes a lutar
    this.onMessage(MSG.quality, (client, payload) => {
      const q = QualityMessageSchema.safeParse(payload);
      if (!q.success) return;
      if (q.data.low) this.lowQuality.add(client.sessionId);
      else this.lowQuality.delete(client.sessionId);
      this.crowd.lowQuality = this.lowQuality.size > 0;
    });

    this.onMessage(MSG.ping, (client, payload) => {
      const parsed = PingMessageSchema.safeParse(payload);
      if (parsed.success) client.send(MSG.pong, parsed.data);
    });

    // chat da sala ou apenas para a equipa (limitado a 1 msg a cada 500 ms por jogador)
    this.onMessage(MSG.chat, (client, payload) => {
      const parsed = ChatInputSchema.safeParse(payload);
      if (!parsed.success) return;
      const now = Date.now();
      if (now - (this.lastChatAt.get(client.sessionId) ?? 0) < 500) return;
      const p = this.state.players.get(client.sessionId);
      if (!p || p.bot) return;
      this.lastChatAt.set(client.sessionId, now);

      const msg: ChatMessage = {
        id: `c-${++this.chatSeq}`,
        senderId: client.sessionId,
        senderName: p.name,
        team: p.team as Team,
        // em todos contra todos não há equipa; em grupo contra grupo, "equipa" = o meu grupo
        channel: this.mode === "ffa" || (this.mode === "crews" && !p.crewId) ? "room" : parsed.data.channel,
        text: parsed.data.text,
        ts: now,
      };
      if (msg.channel === "team") {
        const sameSide = (o: Player | undefined) => (this.mode === "crews" ? o?.crewId === p.crewId : o?.team === p.team);
        for (const c of this.clients) {
          if (sameSide(this.state.players.get(c.sessionId))) {
            c.send(MSG.chat, msg);
          }
        }
      } else {
        this.broadcast(MSG.chat, msg);
      }
    });

    this.setPatchRate(TICK_MS);
    this.setSimulationInterval((dt) => this.update(dt), TICK_MS);
  }

  onJoin(client: Client, rawOptions: unknown, auth: TokenClaims) {
    // Mesma conta já presente (recarregou a página ou abriu outro separador): a última ligação ganha.
    for (const [oldId, rt] of this.runtime) {
      if (rt.userId === auth.sub) this.evict(oldId, { uid: auth.sub, newSessionId: client.sessionId });
    }
    // grupo contra grupo: só com um grupo activo (o web mostra "escolhe o teu grupo")
    if (this.mode === "crews" && !auth.crew) throw new Error(CREW_REQUIRED_ERROR);
    const options = JoinOptionsSchema.safeParse(rawOptions ?? {});
    const team =
      this.mode === "squads"
        ? this.squadTeam()
        : this.pickTeam(options.success ? options.data.team : undefined);

    // esquadrões: quem chega depois de o líder bot ter entrado fica com o lugar dele (o esquadrão do bot sai, entra o seu)
    let replacedBot = false;
    if (this.mode === "squads") {
      const chiefId = [...this.state.players.keys()].find((id) => id.startsWith("bot:chefe:"));
      if (chiefId) {
        this.removeSquad(chiefId);
        this.state.players.delete(chiefId);
        this.runtime.delete(chiefId);
        this.bots.brains.delete(chiefId);
        replacedBot = true;
      }
    }

    const player = new Player();
    player.id = client.sessionId;
    player.name = auth.nickname;
    // só passa uma aparência válida (o bilhete é assinado pela api, mas uma versão antiga pode trazer outra coisa)
    player.look = decodeLook(auth.look) ? auth.look! : "";
    player.uid = auth.sub;
    player.crewId = auth.crew?.id ?? "";
    player.crewName = auth.crew?.name ?? "";
    player.level = Math.min(255, Math.max(1, auth.level ?? 1));
    player.team = team;
    player.slot = this.nextSlot++ % 12;
    // esquadrões: cada esquadrão é um lado (como um grupo), com a cor dele e o nome do líder
    if (this.mode === "squads") {
      player.crewId = this.newSquadId();
      player.crewName = auth.nickname;
    }
    const spawn = spawnFor(this.world, player, this.state.players.values());
    player.x = spawn.x;
    player.z = spawn.z;
    // vermelhos olham para este (para o centro), azuis para oeste
    player.dir = this.world.ffa ? 0 : team === "red" ? Math.PI / 2 : -Math.PI / 2;

    this.state.players.set(client.sessionId, player);
    this.teamsSeen.add(team);
    const rt = newRuntime(auth.sub);
    rt.infiniteLives = this.infiniteLives;
    this.runtime.set(client.sessionId, rt);
    if (this.mode === "squads") this.addSquad(client.sessionId);
    if (replacedBot) this.notice({ kind: "bot_leader", text: `${auth.nickname} chegou e ficou com o lugar do líder bot!` });
    markInMatch(auth.sub, this.presenceMarker);
    if (!this.counted.has(client.sessionId)) {
      this.counted.set(client.sessionId, auth.sub);
      countIn(auth.sub);
    }
    // com a sala cheia (ou sem espera), começa já
    if (this.state.phase === "waiting") this.checkLobby();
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
    this.lowQuality.delete(client.sessionId);
    this.crowd.lowQuality = this.lowQuality.size > 0;
    const uid = this.runtime.get(client.sessionId)?.userId;
    if (uid) clearMatch(uid, this.presenceMarker);
    if (this.mode === "squads" && this.state.phase === "waiting") this.removeSquad(client.sessionId);
    this.state.players.delete(client.sessionId);
    this.runtime.delete(client.sessionId);
    this.lastChatAt.delete(client.sessionId);
    const uidOut = this.counted.get(client.sessionId);
    if (uidOut !== undefined) {
      this.counted.delete(client.sessionId);
      countOut(uidOut);
    }
  }

  onDispose() {
    occupancy.rooms--;
    for (const uid of this.counted.values()) countOut(uid);
    this.counted.clear();
  }

  /** Tira uma sessão antiga da mesma conta: cancela a reconexão pendente ou desliga o cliente. */
  private evict(sessionId: string, reason: { uid: string; newSessionId: string }) {
    this.state.players.delete(sessionId);
    this.runtime.delete(sessionId);
    const pending = this.pendingReconnects.get(sessionId);
    if (pending) {
      pending.reject(new Error("replaced"));
      return;
    }
    const client = this.clients.find((c) => c.sessionId === sessionId);
    // único sítio que manda o 4001: a mesma conta entrou outra vez (outro separador ou recarregou a página)
    console.warn(
      `[sala ${this.roomId}] 4001 "replaced": a conta ${reason.uid} entrou outra vez (sessão nova ${reason.newSessionId}); ` +
        `sai a sessão antiga ${sessionId}${client ? "" : " (já sem ligação)"}`,
    );
    client?.leave(4001, "replaced");
  }

  private update(dtMs: number) {
    this.nowMs += dtMs;
    if (this.state.phase === "ended") return;
    this.world.nowMs = this.nowMs;

    if (this.state.phase === "waiting") {
      this.state.countdownMs = Math.max(0, this.state.countdownMs - dtMs);
      this.checkLobby();
    }
    if (this.state.phase === "waiting") {
      // à espera: andam (e os bots seguem o líder), sem carros, objectos nem golpes
      if (this.mode === "squads") tickBots(this.world, this.bots, this.state.weapons);
      tickWorld(this.world);
      tickCrowd(this.world, this.crowd, this.state.weapons, 0, false);
      this.world.events.length = 0;
      if (this.world.shots) this.world.shots.length = 0;
      return;
    }

    this.quickFill(dtMs);
    if (this.bots.brains.size > 0) tickBots(this.world, this.bots, this.state.weapons);
    tickWorld(this.world);
    const shots = tickGuns(this.world, this.projectiles);
    tickProjectiles(this.world, this.projectiles, this.arsenal);
    tickArsenal(this.world, this.arsenal);
    this.tickBall(dtMs);
    tickAmbient(this.world, this.ambient);

    // armas de fogo: em cada vaga, uma 38 e uma AK em sítios ao acaso do mapa
    const due = this.state.firearms ? firearmWavesDue(MATCH_DURATION_MS - this.state.timeLeftMs, StreetRoom.firearms.waves) : 0;
    while (this.firearmWaves < due) this.spawnFirearmWave(this.firearmWaves++);

    // MAKA: cada golpe entre jogadores que acerta aumenta a confusão; desce devagar
    // cada tiro: +SHOT_HEAT (os tiros que acertam não contam outra vez como golpe)
    let fightHits = 0;
    let npcHits = 0;
    let npcKos = 0;
    // os tiros da polícia não aumentam a confusão
    const heatAdd = shots.filter((sh) => !this.state.players.get(sh.shooterId)?.police).length * SHOT_HEAT;
    for (const ev of this.world.events) {
      if (ev.kind === "car") continue;
      if (ev.kind === "shot") continue;
      // a polícia a bater não aumenta a confusão
      // a polícia e os figurantes a bater não contam; bater num figurante conta pouco
      const att = this.state.players.get(ev.attackerId);
      const tgt = this.state.players.get(ev.targetId);
      if (att?.police || att?.npc) continue;
      if (tgt?.npc) {
        npcHits++;
        if (ev.lifeLost) npcKos++;
      }
      else fightHits++;
      this.world.log?.(
        `golpe ${ev.kind}${ev.weapon ? ` (${ev.weapon}${ev.weaponBroke ? ", partiu-se" : ""})` : ""} ` +
          `${this.state.players.get(ev.attackerId)?.name} → ${this.state.players.get(ev.targetId)?.name}: ` +
          `${ev.damage}${ev.blocked ? " (defendido)" : ""}${ev.lifeLost ? ", perdeu uma vida" : ""}`,
      );
    }
    this.heat = Math.max(0, Math.min(HEAT_MAX, this.heat + fightHits * HEAT_PER_HIT + npcHits * NPC_HIT_HEAT + npcKos * NPC_KO_HEAT + heatAdd - HEAT_DECAY_PER_S * (dtMs / 1000)));
    this.state.heat = Math.round(this.heat);

    // figurantes: espectadores, fujões e, aos 100%, a confusão
    tickCrowd(this.world, this.crowd, this.state.weapons, this.heat, this.police.active);
    this.ambient.chaos = this.crowd.chaos;

    // polícia: chega aos 100%, persegue o procurado, prende quem está no chão ou fraco
    tickPolice(this.world, this.police, {
      players: this.state.players,
      vehicles: this.state.vehicles,
      map: this.world.map ?? MAPS[this.state.mapId],
      heat: () => this.heat,
      addHeat: (n) => {
        this.heat = Math.min(HEAT_MAX, this.heat + n);
        this.state.heat = Math.round(this.heat);
      },
      ...(this.infiniteLives ? { jailMs: POLICE_JAIL_MS } : {}),
    });
    this.state.policeActive = this.police.active;
    this.state.policeTier = this.police.active ? this.police.tier : 0;
    this.state.wantedId = this.police.wantedId;
    for (const m of this.police.messages) this.broadcast(MSG.police, m);
    this.police.messages.length = 0;

    for (const ko of creditKos(this.world, this.world.events)) {
      if (ko.attackerId) {
        this.world.log?.(`KO: ${this.state.players.get(ko.attackerId)?.name} → ${this.state.players.get(ko.targetId)?.name}`);
      }
    }

    for (const ev of this.world.events) this.broadcast(MSG.hit, ev);
    this.world.events.length = 0;
    for (const ev of this.world.items ?? []) this.broadcast(MSG.item, ev);
    if (this.world.items) this.world.items.length = 0;
    for (const s of shots) this.broadcast(MSG.shot, s);
    for (const ev of this.projectiles.events) this.broadcast(MSG.projectile, ev);
    this.projectiles.events.length = 0;
    for (const w of this.ambient.water) this.broadcast(MSG.water, w);
    this.ambient.water.length = 0;

    // vidas infinitas: ninguém fica fora para sempre, a partida dura sempre o tempo todo
    const fighters = [...this.state.players.values()].filter(isFighter);
    if (this.infiniteLives) {
      // (só o tempo acaba com a partida)
    } else if (fighters.length > 0 && fighters.every((p) => p.out) && fighters.some((p) => p.arrested)) {
      return this.endMatch("all_arrested");
    } else if (isFreeForAll(this.mode)) {
      // último lado de pé (um grupo conta como um lado; só depois de terem estado pelo menos dois lados a jogar)
      const standing = new Set(fighters.filter((p) => !p.out).map(ffaSide)).size;
      this.ffaPeak = Math.max(this.ffaPeak, standing);
      if (this.ffaPeak >= 2 && standing <= 1) return this.endMatch("last_standing");
    } else if (this.teamsSeen.size === 2) {
      // fim por eliminação: as duas equipas jogaram e uma ficou sem ninguém de pé
      const s = teamStanding(fighters);
      if (s.red.alive === 0 || s.blue.alive === 0) return this.endMatch("team_eliminated");
    }

    this.state.timeLeftMs = Math.max(0, this.state.timeLeftMs - dtMs);
    if (this.state.timeLeftMs === 0) this.endMatch("time_up");
  }

  /** Fim da espera: equipas (ou passa a todos contra todos) ou esquadrões (com um líder bot se faltar alguém). */
  private checkLobby() {
    if (this.mode === "crews") return this.crewsLobby();
    const humans = [...this.state.players.values()].filter((p) => !p.bot);
    if (this.mode === "team") {
      const counts = { red: 0, blue: 0 };
      for (const p of humans) counts[p.team]++;
      if (!lobbyFull(counts, this.state.teamSize) && this.state.countdownMs > 0) return;
      if (humans.length === 0) {
        this.state.countdownMs = StreetRoom.timing.lobbyMs; // sala vazia: volta a esperar
        return;
      }
      const r = resolveLobby(counts);
      if (r.mode === "ffa") {
        this.mode = "ffa";
        this.state.mode = "ffa";
        this.world.ffa = true;
        this.maxClients = FFA_MAX_PLAYERS;
        this.notice({
          kind: "mode_switched",
          text: `Não chegaram ${TEAM_MIN_PLAYERS} jogadores a cada equipa: passa a ${MODE_LABEL.ffa.toLowerCase()}!`,
        });
      }
      return this.startMatch();
    }
    // esquadrões: com 4 começa já; com 2 ou 3, daqui a pouco (dá tempo a quem ainda vem com o código)
    const leaders = humans.length;
    if (leaders >= SQUAD_MAX_LEADERS) return this.startMatch();
    if (leaders >= 2) {
      this.state.countdownMs = Math.min(this.state.countdownMs, StreetRoom.timing.squadStartMs);
      if (this.state.countdownMs <= 0) this.startMatch();
      return;
    }
    if (this.state.countdownMs > 0 || leaders === 0) {
      if (leaders === 0) this.state.countdownMs = StreetRoom.timing.squadWaitMs;
      return;
    }
    // ninguém apareceu: um líder bot toma o lugar
    const team: Team = humans[0]!.team === "red" ? "blue" : "red";
    const id = `bot:chefe:${team}`;
    this.spawnBot(id, "Mais-Velho (bot)", team, "");
    const chief = this.state.players.get(id)!;
    chief.crewId = this.newSquadId();
    chief.crewName = "Mais-Velho";
    this.addSquad(id);
    // a sala NÃO fecha: se o adversário chegar atrasado (o código foi enviado a um amigo), fica com o lugar do bot
    this.notice({ kind: "bot_leader", text: "O adversário ainda não chegou: um líder bot fica no lugar dele até ele entrar." });
    this.startMatch();
  }

  /**
   * Grupo contra grupo: com grupos suficientes (CREWS_MIN_CREWS com CREWS_MIN_PER_CREW cada) arranca a contagem;
   * se alguém sair e deixar de haver, a contagem pára e volta a esperar.
   */
  private crewsLobby() {
    const status = crewsLobbyStatus([...this.state.players.values()].filter((p) => !p.bot && isFighter(p)));
    if (!status.ready) {
      this.crewsArmed = false;
      this.state.countdownMs = 0;
      return;
    }
    if (!this.crewsArmed) {
      this.crewsArmed = true;
      this.state.countdownMs = StreetRoom.timing.crewsStartMs;
      this.notice({
        kind: "match_started",
        text: `Grupos prontos: ${status.crews.map((c) => `${c.name} (${c.count})`).join(" contra ")}. Começa daqui a ${Math.round(StreetRoom.timing.crewsStartMs / 1000)} s!`,
      });
      return;
    }
    if (this.state.countdownMs <= 0) this.startMatch();
  }

  /** Começa a partida: todos de novo cheios, nos pontos de nascimento, sem objectos nem KOs. */
  private startMatch() {
    this.state.phase = "playing";
    this.state.countdownMs = 0;
    this.state.timeLeftMs = MATCH_DURATION_MS;
    this.heat = 0;
    this.state.heat = 0;
    if (!this.state.roomCode) this.matchNo = ++StreetRoom.publicMatches;
    // armas de fogo em todas as partidas (aparecem em vagas, ver tick)
    this.state.firearms = StreetRoom.firearms.waves.length > 0;
    this.firearmWaves = 0;
    const placed: Player[] = [];
    for (const [id, p] of this.state.players) {
      if (p.npc) continue;
      const rt = this.runtime.get(id);
      p.hp = HP_PER_LIFE;
      p.lives = MAX_LIVES;
      p.out = false;
      p.kos = 0;
      p.downs = 0;
      p.streak = 0;
      p.matchXp = 0;
      p.arrested = false;
      Object.assign(p, emptyInventory());
      p.anim = "idle";
      if (rt) {
        rt.action = null;
        rt.downUntil = 0;
        rt.invulnUntil = 0;
        rt.respawnPending = false;
      }
      // os bots começam ao pé do líder
      // os bots começam ao pé do líder; em grupo contra grupo, cada grupo começa junto
      const leader = p.leaderId
        ? this.state.players.get(p.leaderId)
        : this.mode === "crews" && p.crewId
          ? placed.find((o) => o.crewId === p.crewId)
          : undefined;
      const spot =
        leader && placed.includes(leader) ? freeSpotNear(this.world.map!, leader.x, leader.z) : spawnFor(this.world, p, placed);
      p.x = spot.x;
      p.z = spot.z;
      placed.push(p);
    }
    this.notice({ kind: "match_started", text: `Começou: ${MODE_LABEL[this.mode].toLowerCase()}!` });
    if (this.state.firearms) this.notice({ kind: "firearms_match", text: FIREARMS_NOTICE });
  }

  /** Uma vaga de armas de fogo: uma de cada tipo, em sítios ao acaso, longe dos jogadores e uma da outra. */
  private spawnFirearmWave(wave: number) {
    const map = this.world.map ?? MAPS[this.state.mapId];
    const players: { x: number; z: number }[] = [];
    for (const [, p] of this.state.players) if (!p.out && !p.npc) players.push(p);
    const items: { kind: ItemKind; x: number; z: number }[] = [];
    for (const [, d] of this.state.weapons) items.push({ kind: d.kind as ItemKind, x: d.x, z: d.z });
    const spots = firearmSpots(map, FIREARM_WAVE_KINDS, items, players, this.arsenal.rand);
    for (const s of spots) placeFirearm(this.arsenal, firearmDropId(s.kind, wave), s.kind, s.x, s.z);
    if (spots.length) this.notice({ kind: "firearms_spawned", text: FIREARMS_SPAWNED_NOTICE });
    this.world.log?.(`armas de fogo (vaga ${wave + 1}): ${spots.map((s) => `${s.kind} em (${s.x.toFixed(1)}, ${s.z.toFixed(1)})`).join(", ")}`);
  }

  private notice(n: NoticeMessage) {
    this.broadcast(MSG.notice, n);
    this.world.log?.(n.text);
  }

  /** Esquadrões: vermelho e azul alternados (só conta para os bots; os esquadrões lutam todos contra todos). */
  private squadTeam(): Team {
    const n = [...this.state.players.values()].filter((p) => !p.bot && isFighter(p)).length;
    return n % 2 === 0 ? "red" : "blue";
  }

  /** Esquadrões: um lado novo ("esq-N"), com uma cor que nenhum outro esquadrão da sala tenha. */
  private newSquadId(): string {
    const used = new Set<string>();
    for (const p of this.state.players.values()) if (p.crewId) used.add(crewColor(p.crewId));
    let fallback = "";
    for (let n = 1; n < 200; n++) {
      const id = `esq-${n}`;
      if ([...this.state.players.values()].some((p) => p.crewId === id)) continue;
      fallback ||= id;
      if (!used.has(crewColor(id))) return id;
    }
    return fallback;
  }

  private spawnBot(id: string, name: string, team: Team, leaderId: string, infiniteLives = true) {
    const p = new Player();
    p.id = id;
    p.name = name;
    p.team = team;
    p.bot = true;
    p.leaderId = leaderId;
    p.look = encodeLook(randomAvatar(1));
    p.slot = this.nextSlot++ % 12;
    const leader = leaderId ? this.state.players.get(leaderId) : undefined;
    const spot = leader ? freeSpotNear(this.world.map!, leader.x, leader.z) : spawnFor(this.world, p, this.state.players.values());
    p.x = spot.x;
    p.z = spot.z;
    this.state.players.set(id, p);
    const rt = newRuntime("");
    rt.infiniteLives = infiniteLives;
    if (leaderId) {
      rt.respawnDelayMs = BOT_RESPAWN_MS;
      rt.respawnNear = () => {
        const l = this.state.players.get(leaderId);
        return l ? { x: l.x, z: l.z } : null;
      };
    }
    this.runtime.set(id, rt);
    this.teamsSeen.add(team);
  }

  /**
   * Entrada rápida: um humano sozinho durante QUICK_FILL_AFTER_MS → entram QUICK_FILL_BOTS bots (uma só vez por sala).
   * Os bots são Players do estado, não clientes: isto nunca desliga nem tira ninguém da sala.
   */
  private quickFill(dtMs: number) {
    if (!this.isPublic || this.quickFillWaitMs === null) return;
    const humans = [...this.state.players.values()].filter((p) => !p.bot && isFighter(p)).length;
    if (humans !== 1) {
      // ninguém, ou já há com quem lutar: o contador recomeça (mas os bots só entram uma vez)
      this.quickFillWaitMs = 0;
      return;
    }
    this.quickFillWaitMs += dtMs;
    if (this.quickFillWaitMs < StreetRoom.timing.quickFillMs) return;
    this.quickFillWaitMs = null;
    for (let i = 0; i < QUICK_FILL_BOTS; i++) {
      const id = `bot:rapido:${i}`;
      // vidas como as dos humanos (limitadas: sem isto o "último de pé" nunca acabava)
      this.spawnBot(id, `${BOT_NAMES[i % BOT_NAMES.length]} (bot)`, i % 2 ? "blue" : "red", "", this.infiniteLives);
      addBot(this.bots, id, "", 0, 1);
    }
    this.notice({ kind: "bots_joined", text: "Estavas sozinho: entraram bots para a porrada." });
  }

  /** Bola (Golf 2): física a cada tick, posição no estado a 10 Hz. Toca-lhe quem estiver de pé (também figurantes). */
  private tickBall(dtMs: number) {
    const def = this.world.map!.ball;
    if (!def) return;
    this.ball ??= newBall(def);
    const kickers: Array<{ x: number; z: number; vx: number; vz: number }> = [];
    const dt = dtMs / 1000;
    for (const [id, p] of this.state.players) {
      const prev = this.ballPrev.get(id);
      this.ballPrev.set(id, { x: p.x, z: p.z });
      if (p.out || p.anim === "down") continue;
      kickers.push({ x: p.x, z: p.z, vx: prev && dt > 0 ? (p.x - prev.x) / dt : 0, vz: prev && dt > 0 ? (p.z - prev.z) / dt : 0 });
    }
    stepBall(this.ball, def, dt, kickers, this.world.map!.obstacles, this.world.map!.bounds);
    this.ballSyncMs += dtMs;
    if (this.ballSyncMs >= 1000 / BALL_SYNC_HZ) {
      this.ballSyncMs = 0;
      this.state.ball.active = true;
      this.state.ball.x = this.ball.x;
      this.state.ball.z = this.ball.z;
    }
  }

  /** Esquadrão de um líder: teamSize bots com a cor dele. */
  // (nomes dos bots da entrada rápida em BOT_NAMES, no fim do ficheiro)
  private addSquad(leaderId: string) {
    const leader = this.state.players.get(leaderId);
    if (!leader) return;
    const n = this.state.teamSize;
    for (let i = 0; i < n; i++) {
      const id = `bot:${leaderId}:${i}`;
      this.spawnBot(id, `${leader.name.slice(0, 10)} ${i + 1}`, leader.team, leaderId);
      const bot = this.state.players.get(id)!;
      bot.crewId = leader.crewId;
      bot.crewName = leader.crewName;
      addBot(this.bots, id, leaderId, i, n);
    }
  }

  private removeSquad(leaderId: string) {
    for (const [id, p] of this.state.players) {
      if (p.bot && p.leaderId === leaderId) {
        this.state.players.delete(id);
        this.runtime.delete(id);
        this.bots.brains.delete(id);
      }
    }
  }

  private endMatch(reason: MatchEndedMessage["reason"]) {
    const lines = [...this.state.players.values()]
      .filter(isFighter)
      .map((p) => ({
        uid: p.uid,
        id: p.id,
        name: p.name,
        team: p.team,
        kos: p.kos,
        downs: p.downs,
        bot: p.bot,
        xp: 0,
        koXp: p.matchXp,
        ...(p.crewId ? { crewId: p.crewId, crew: p.crewName } : {}),
      }))
      .sort((a, b) => b.kos - a.kos || a.downs - b.downs);
    const result = matchResult(this.mode, lines);
    // XP: KOs + jogar até ao fim + ganhar (só quem tem conta; os bots não ganham XP)
    for (const l of lines) {
      if (l.bot || !l.uid) continue;
      l.xp = matchXp(l.koXp, result.winner === "draw" ? "draw" : wonMatch(result, l) ? "win" : "loss");
    }
    const scores: ScoreLine[] = lines.map(({ koXp: _k, ...l }) => l);
    const won = (l: ScoreLine) => wonMatch(result, l);
    void StreetRoom.reportResults({
      matchId: `${this.roomId}:${this.clock.currentTime | 0}`,
      mode: this.mode,
      players: scores.filter((l) => !l.bot && l.uid).map((l) => ({ uid: l.uid, kos: l.kos, xp: l.xp, won: won(l) })),
    });
    this.state.phase = "ended";
    this.state.winner = result.winner;
    for (const p of this.state.players.values()) if (!p.out) p.anim = "idle";
    const msg: MatchEndedMessage = {
      reason,
      ...result,
      mode: this.mode,
      scores,
      nextRoomCode: randomRoomCode(),
    };
    // a partida seguinte do grupo conta a partir desta
    StreetRoom.chain.set(msg.nextRoomCode, this.matchNo + 1);
    if (StreetRoom.chain.size > 5000) StreetRoom.chain.delete(StreetRoom.chain.keys().next().value!);
    this.broadcast(MSG.matchEnded, msg);
    void this.lock();
    this.clock.setTimeout(() => void this.disconnect(), END_LINGER_MS);
  }

  private pickTeam(wanted: Team | undefined): Team {
    const count = (t: Team) => [...this.state.players.values()].filter((p) => p.team === t && isFighter(p)).length;
    const cap = this.mode === "team" ? this.state.teamSize : MAX_PLAYERS_PER_TEAM;
    // a equipa pedida só se não desequilibrar: com 1 contra 0, o seguinte vai para a outra (senão ninguém luta)
    if (wanted && count(wanted) < cap) {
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

/** Nomes dos bots da entrada rápida. */
const BOT_NAMES = ["Kota Zé", "Mano Txi", "Dread", "Kilamba", "Nguxi", "Tchissola"];
