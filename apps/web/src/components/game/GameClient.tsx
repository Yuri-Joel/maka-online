"use client";

import { Canvas } from "@react-three/fiber";
import {
  BAIRRO_WEAPON_SPAWNS,
  DEFAULT_MAP_ID,
  HEAT_DECAY_PER_S,
  HEAT_MAX,
  HEAT_PER_HIT,
  MAPS,
  MAP_IDS,
  MATCH_DURATION_MS,
  POLICE_ATTACK_RANGE,
  POLICE_SPAWN_POINTS,
  POLICE_SPEED,
  USE_RANGE,
  WEAPON_PICKUP_RANGE,
  PLAYER_BODY_RADIUS,
  PLAYER_RADIUS,
  pushOutOfBodies,
  resolveCollisions,
  terrainSpeedFactor,
  type MapId,
  type NpcState,
  type PoliceState,
  type VehicleState,
  type WaterMessage,
  type WeaponDrop,
  type WeaponDropState,
  type WeaponKind,
  ITEMS,
  MSG,
  PLAYER_SPEED,
  ProjectileMessageSchema,
  THROW_CHARGE_MS,
  ROOM_NAME,
  SPAWN_POINTS,
  TICK_DT,
  TICK_MS,
  HP_PER_LIFE,
  MAX_LIVES,
  facing,
  isMoving,
  moveFactorForAnim,
  normalizeMove,
  stepMovement,
  type Anim,
  type HitMessage,
  type InputMessage,
  type MatchEndedMessage,
  type PlayerState,
  type Team,
  BOT_DIFFICULTIES,
  FFA_COLORS,
  GAME_MODES,
  SQUAD_ORDERS,
  SQUAD_ORDER_LABEL,
  SQUAD_SIZE_MAX,
  SQUAD_SIZE_MIN,
  TEAM_SIZE_MAX,
  TEAM_SIZE_MIN,
  levelBand,
  type BotDifficulty,
  type GameMode,
  type NoticeMessage,
  type SquadOrder,
  ARREST_MS,
  POLICE_COLOR,
  PoliceMessageSchema,
  XP_POLICE_KO,
  ItemEventSchema,
  SWAP_MS,
  newAimTracker,
  trackAim,
  type AimCandidate,
  ShotMessageSchema,
  loadedGun,
} from "@maka/shared";
import { Client, type Room } from "@colyseus/sdk";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CameraRig } from "@/components/game/CameraRig";
import { DevPerfCollector, DevPerfOverlay, type PerfStats } from "@/components/game/DevPerf";
import { BAIRRO_SKY, BairroScene } from "@/components/game/bairro/BairroScene";
import { GOLF2_SKY, Golf2Scene, type BallView } from "@/components/game/maps/Golf2Scene";
import { ILHA_SKY, IlhaScene } from "@/components/game/maps/IlhaScene";
import { isMapId } from "@/lib/mapsRegistry";
import { Npcs } from "@/components/game/bairro/Npcs";
import { Vehicles } from "@/components/game/bairro/Vehicles";
import { EntityStore } from "@/lib/entityStore";
import { GameHud, type ConnectionStatus } from "@/components/game/GameHud";
import { MobileControls } from "@/components/game/MobileControls";
import { MatchOverlay, OutBanner, DemoBanner, type Overlay } from "@/components/game/MatchOverlay";
import { PoliceSquad } from "@/components/game/PoliceSquad";
import { WeaponPickups } from "@/components/game/WeaponProp";
import { DamageNumbers } from "@/components/game/DamageNumbers";
import { DebugColliders } from "@/components/game/DebugColliders";
import { ControlsLegend } from "@/components/game/MatchOverlay";
import { addPow, addShards, addShot, onHit, playGunshot, playItemSound, playSiren } from "@/lib/fx";
import { projectileStore } from "@/lib/projectiles";
import { GlassShards, PowBursts, ThrowCharge, ThrownItems } from "@/components/game/ThrowFx";
import { GunFx } from "@/components/game/GunFx";
import { QualityMonitor, isTouchDevice, maxDpr, storeQuality, storedQuality, type Quality } from "@/components/game/QualityMonitor";
import {
  PlayerCharacter,
  type CharacterVisualState,
} from "@/components/game/PlayerCharacter";
import { INTERPOLATION_BUFFER_MS, PendingInputQueue, RemoteInterpolationBuffer } from "@/lib/netcode";
import { InviteSheet } from "@/components/social/InviteSheet";
import { MatchStatus } from "@/components/game/MatchStatus";
import { PoliceAlert } from "@/components/game/PoliceAlert";
import { ensureGuest, getGameTicket } from "@/lib/api";
import { colyseusUrl } from "@/lib/serverUrls";
import { TEAM_META, generateRoomCode, getStoredSession } from "@/lib/playerSession";

/** Copia um Player do Schema para um objecto simples (no schema ≥3 os campos são getters, por isso `{...p}` vem vazio). */
function toPlain(p: PlayerState, id: string): PlayerState {
  return {
    id,
    name: p.name,
    x: p.x,
    z: p.z,
    dir: p.dir,
    anim: p.anim,
    team: p.team,
    lastSeq: p.lastSeq,
    connected: p.connected,
    hp: p.hp,
    lives: p.lives,
    out: p.out,
    water: p.water,
    weapon: p.weapon,
    weaponUses: p.weaponUses,
    pocket: p.pocket,
    pocketUses: p.pocketUses,
    actionId: p.actionId,
    look: p.look ?? "",
    uid: p.uid ?? "",
    kos: p.kos ?? 0,
    downs: p.downs ?? 0,
    slot: p.slot ?? 0,
    bot: !!p.bot,
    leaderId: p.leaderId ?? "",
    level: p.level ?? 1,
    streak: p.streak ?? 0,
    matchXp: p.matchXp ?? 0,
    police: !!p.police,
    npc: !!p.npc,
    npcRole: p.npcRole ?? "",
    arrested: !!p.arrested,
    weaponCount: p.weaponCount ?? (p.weapon ? 1 : 0),
    pocketCount: p.pocketCount ?? (p.pocket ? 1 : 0),
  };
}

function toPlainNpc(n: NpcState, id: string): NpcState {
  return { id, kind: n.kind, x: n.x, z: n.z, dir: n.dir, anim: n.anim, variant: n.variant, stock: n.stock };
}

function toPlainVehicle(v: VehicleState, id: string): VehicleState {
  return { id, kind: v.kind, x: v.x, z: v.z, dir: v.dir, speed: v.speed, horn: v.horn };
}

const WATER_TEXT: Record<WaterMessage["kind"], (stored: boolean) => string> = {
  take: (stored) => (stored ? "Guardaste uma garrafa de água para um colega" : "Bebeste água: +1 vida"),
  give: () => "Deste água a um colega: +1 vida para ele",
  drink: () => "Bebeste a tua garrafa: +1 vida",
};

/** Itera um MapSchema do Colyseus (ou um Map) como pares [id, valor]. */
function entriesOf<T>(players: unknown): Array<[string, T]> {
  const out: Array<[string, T]> = [];
  const m = players as { forEach?: (cb: (v: T, k: string) => void) => void } | undefined;
  if (m && typeof m.forEach === "function") m.forEach((v, k) => out.push([k, v]));
  return out;
}
const IS_DEV = process.env.NODE_ENV === "development";

/** Força de cada golpe para os efeitos (tremor, som, cor do número). */
const HIT_STRENGTH: Record<HitMessage["kind"], number> = {
  punch_l: 0.25,
  punch_r: 0.25,
  hook: 0.7,
  throw: 0.9,
  projectile: 0.8,
  car: 1,
  shot: 0.6,
};
const LEGEND_MS = 30_000;

interface MatchInfo {
  mode: GameMode;
  phase: "waiting" | "playing" | "ended";
  countdownS: number;
  teamSize: number;
  counts: Record<Team, number>;
}
interface ScoreInfo {
  mine: number;
  /** a minha sequência de KOs e o meu nível (bónus de dano) */
  streak: number;
  level: number;
  red: number;
  blue: number;
  top: Array<{ name: string; kos: number; color: string }>;
}
interface PlayerMeta {
  slot: number;
  bot: boolean;
  leaderId: string;
  name: string;
  team: Team;
  streak: number;
  police: boolean;
  out: boolean;
  /** figurante e o papel dele na confusão */
  npc: boolean;
  npcRole: string;
}

/** Cor da roupa: a da equipa, ou a de cada lutador em todos contra todos. */
/** Camisolas dos figurantes (cores de rua, sem as das equipas). */
const CIVILIAN_COLORS = ["#7C8B6F", "#B08D57", "#6B7A99", "#A0616A", "#5F7F7A", "#C2A878", "#8A6F9E", "#4F6D7A"];

function colorOf(mode: GameMode, p: { slot: number; team: Team; police?: boolean; npc?: boolean; id?: string }): string {
  if (p.police) return POLICE_COLOR;
  if (p.npc) {
    let h = 0;
    for (const c of p.id ?? "") h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return CIVILIAN_COLORS[h % CIVILIAN_COLORS.length]!;
  }
  return mode === "ffa" ? FFA_COLORS[p.slot % FFA_COLORS.length]! : TEAM_META[p.team].primaryColor;
}

export default function GameClient() {
  const searchParams = useSearchParams();
  /** entrada rápida: qualquer sala aberta de todos contra todos (de preferência com jogadores do mesmo nível) */
  const quick = searchParams.get("quick") === "1";
  // código com que se liga (do endereço; vazio na entrada rápida). Fica fixo: é dependência da ligação.
  const [roomCode] = useState(() => (quick ? "" : (searchParams.get("room") ?? generateRoomCode()).toUpperCase()));
  // código mostrado (convites): na entrada rápida só se sabe depois de entrar. NÃO pode ir para a ligação:
  // mudá-la saía da sala e voltava a entrar; sozinho, a sala fechava, criava-se outra com outro código… em ciclo.
  const [shownCode, setShownCode] = useState(roomCode);
  // opções de quem cria a sala (lobby): modo, tamanho das equipas ou dos esquadrões, dificuldade dos bots
  const createOptions = useMemo(() => {
    const mode = searchParams.get("mode");
    const size = Number(searchParams.get("size"));
    const diff = searchParams.get("diff");
    return {
      ...((GAME_MODES as readonly string[]).includes(mode ?? "") ? { mode: mode as GameMode } : {}),
      ...(mode === "team" && size >= TEAM_SIZE_MIN && size <= TEAM_SIZE_MAX ? { teamSize: size } : {}),
      ...(mode === "squads" && size >= SQUAD_SIZE_MIN && size <= SQUAD_SIZE_MAX ? { squadSize: size } : {}),
      ...((BOT_DIFFICULTIES as readonly string[]).includes(diff ?? "") ? { difficulty: diff as BotDifficulty } : {}),
      // só em desenvolvimento (o servidor ignora em produção): partida com armas de fogo
      ...(IS_DEV && searchParams.get("armas") === "1" ? { firearms: true } : {}),
    };
  }, [searchParams]);
  const mapParam = searchParams.get("map");
  // mapa pedido no endereço; na entrada rápida sem mapa, o servidor sorteia um (e o estado diz qual)
  const askedMap: MapId | undefined = isMapId(mapParam) ? mapParam : undefined;
  const wantedMap: MapId = askedMap ?? DEFAULT_MAP_ID;

  const [playerName, setPlayerName] = useState("Convidado");
  /** aparência escolhida (Player.look), para o boneco local ser refeito quando chega do servidor */
  const [myLook, setMyLook] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [mySessionId, setMySessionId] = useState("");
  /** modo, fase e contagem da sala (vêm do estado) */
  const [match, setMatch] = useState<MatchInfo>({ mode: "team", phase: "playing", countdownS: 0, teamSize: 0, counts: { red: 0, blue: 0 } });
  const matchModeRef = useRef<GameMode>("team");
  /** KOs: os meus, por equipa e os três melhores */
  const [score, setScore] = useState<ScoreInfo>({ mine: 0, streak: 0, level: 1, red: 0, blue: 0, top: [] });
  /** dados de cada jogador que mudam pouco (cor em todos contra todos, bots e líderes) */
  const [playerMeta, setPlayerMeta] = useState<Record<string, PlayerMeta>>({});
  const metaRef = useRef<Record<string, PlayerMeta>>({});
  const aimTrackerRef = useRef(newAimTracker());
  const modeRef = useRef<GameMode>("team");
  /** polícia (do estado): na rua, procurado, agentes de pé, quem está a ser algemado, clarão de chegada */
  const [police, setPolice] = useState<{ active: boolean; wantedId: string; count: number }>({ active: false, wantedId: "", count: 0 });
  const [heldIds, setHeldIds] = useState<string[]>([]);
  const [policeAlertAt, setPoliceAlertAt] = useState(0);
  /** fora (sem vidas ou preso): a câmara segue outro lutador */
  const isOutRef = useRef(false);
  const cameraTargetRef = useRef({ x: 0, z: 0 });
  const [watching, setWatching] = useState("");
  const [arrested, setArrested] = useState(false);
  const [team, setTeam] = useState<Team>("blue");
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [timeLeftMs, setTimeLeftMs] = useState(MATCH_DURATION_MS);
  const [playerCount, setPlayerCount] = useState(1);
  const [pingMs, setPingMs] = useState(0);
  const [remoteIds, setRemoteIds] = useState<string[]>([]);
  const [perfStats, setPerfStats] = useState<PerfStats | null>(null);
  const [hp, setHp] = useState(HP_PER_LIFE);
  const [lives, setLives] = useState(MAX_LIVES);
  const [mapId, setMapId] = useState<MapId>(wantedMap);
  const [npcIds, setNpcIds] = useState<string[]>([]);
  const [vehicleIds, setVehicleIds] = useState<string[]>([]);
  const [nearZungId, setNearZungId] = useState<string | null>(null);
  const [hasWater, setHasWater] = useState(false);
  const [inMud, setInMud] = useState(false);
  const [weaponDrops, setWeaponDrops] = useState<WeaponDrop[]>(() => [...BAIRRO_WEAPON_SPAWNS]);
  const [nearWeaponId, setNearWeaponId] = useState<string | null>(null);
  const [equippedWeapon, setEquippedWeapon] = useState<WeaponKind | null>(null);
  /** inventário mostrado no HUD: utilizações da mão, objecto e utilizações do bolso */
  const [inventory, setInventory] = useState({
    weaponUses: 0,
    weaponCount: 0,
    pocket: "" as WeaponKind | "",
    pocketUses: 0,
    pocketCount: 0,
  });
  /** a trocar de lugar (R): só para o HUD */
  const [swapping, setSwapping] = useState(false);
  const [heat, setHeat] = useState(0);
  const [policeIds, setPoliceIds] = useState<string[]>([]);
  /** arma na mão de cada jogador remoto (só muda quando apanham ou partem uma) */
  /** o que cada um tem na mão e guardado ("mão|guardado") */
  const [remoteWeapons, setRemoteWeapons] = useState<Record<string, string>>({});
  const [debugColliders, setDebugColliders] = useState(false);
  /** painel de desempenho (FPS, chamadas, ms): escondido; F2 mostra/esconde (só em desenvolvimento) */
  const [showPerf, setShowPerf] = useState(false);
  const [showLegend, setShowLegend] = useState(true);
  const [quality, setQuality] = useState<Quality>(() => storedQuality() ?? "high");
  /** escolhida à mão: o modo automático já não mexe */
  /** resolução actual (o QualityMonitor baixa-a se o FPS cair) */
  const [dpr, setDpr] = useState(() => maxDpr(storedQuality() ?? "high"));
  const [qualityChosen, setQualityChosen] = useState(() => storedQuality() !== null);
  /** telemóvel ou gráficos baixos: sem luzes pontuais e bonecos com material simples (a GPU de um telemóvel pinta pouco) */
  const [touch] = useState(isTouchDevice);
  const cheapGfx = touch || quality === "low";
  const [toast, setToast] = useState<string | null>(null);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [isOut, setIsOut] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);
  /** mapa actual (para a previsão do movimento usar os mesmos obstáculos e a mesma lama que o servidor) */
  const mapRef = useRef(MAPS[wantedMap]);
  /** bola do Golf 2 (do estado, 10 Hz): a cena interpola entre as duas últimas posições */
  const ballRef = useRef<BallView>({ active: false, x: 0, z: 0, px: 0, pz: 0, at: 0 });
  const [npcStore] = useState(() => new EntityStore<NpcState>());
  const [vehicleStore] = useState(() => new EntityStore<VehicleState>());
  const [policeStore] = useState(() => new EntityStore<PoliceState>());
  const lastRemoteIds = useRef<string[]>([]);
  const lastShownSec = useRef(-1);
  const heatRef = useRef(0);
  const policeActiveRef = useRef(false);
  const weaponDropsRef = useRef<WeaponDrop[]>([...BAIRRO_WEAPON_SPAWNS]);
  const statusRef = useRef<ConnectionStatus>("connecting");

  const localStateRef = useRef<CharacterVisualState>({
    id: "local",
    name: "Convidado",
    team: "blue",
    x: SPAWN_POINTS[0].x,
    z: SPAWN_POINTS[0].z,
    dir: 0,
    anim: "idle",
    isLocal: true,
  });

  const remoteRefs = useRef(
    new Map<string, React.RefObject<CharacterVisualState | null>>(),
  );
  const remoteInitials = useRef(new Map<string, CharacterVisualState>());
  const interpBuffer = useRef(new RemoteInterpolationBuffer());
  const pendingInputs = useRef(new PendingInputQueue());

  const keysPressed = useRef(new Set<string>());
  /** teclas carregadas desde o último tick (um toque rápido entre dois ticks também anda um passo) */
  const keysTapped = useRef(new Set<string>());
  /** outros jogadores de pé (para a colisão entre corpos na previsão) */
  const remoteBodies = useRef<Array<{ x: number; z: number }>>([]);
  const joystickVec = useRef({ x: 0, z: 0 });
  // botões de acção: true só no próximo tick (o servidor trata do combo e dos tempos)
  const punchQueued = useRef(false);
  const grabQueued = useRef(false);
  const blockHeld = useRef(false);
  const useQueued = useRef(false);
  const swapQueued = useRef(false);
  /** J premido (as armas automáticas disparam enquanto estiver) */
  const fireHeld = useRef(false);
  const dropQueued = useRef(false);
  /** Q: quando começou a carregar (null = não está) e a carga a enviar no próximo tick */
  const throwChargeStart = useRef<number | null>(null);
  const throwQueued = useRef<number | null>(null);
  /** o que o Q atira agora (bolso primeiro, depois mão), para o indicador de carga */
  const nextThrowItem = useRef<WeaponKind | "">("");
  const pingRef = useRef(0);
  /** animação que o servidor deu ao jogador local (golpes, atordoado, no chão...) */
  const serverAnim = useRef<Anim>("idle");
  const seqRef = useRef(0);
  const roomRef = useRef<Room | null>(null);
  // gráficos baixos: o servidor põe menos figurantes a lutar (8 em vez de 15)
  useEffect(() => {
    if (mySessionId) roomRef.current?.send(MSG.quality, { low: quality === "low" });
  }, [quality, mySessionId]);

  const remoteWeaponsRef = useRef<Record<string, string>>({});

  /**
   * Um passo de movimento previsto: o mesmo que o servidor faz com este input (obstáculos e limites do mapa,
   * lama, factor da animação) e depois sai de cima dos outros jogadores. A reconciliação usa exactamente isto.
   */
  const predictStep = useCallback(
    (pos: { x: number; z: number }, input: InputMessage, factor: number) => {
      const map = mapRef.current;
      let q = stepMovement(pos, input.dx, input.dz, {
        dt: TICK_DT,
        speed: PLAYER_SPEED * factor * terrainSpeedFactor(map, pos.x, pos.z),
        obstacles: map.obstacles,
        bounds: map.bounds,
      });
      if (remoteBodies.current.length > 0) {
        q = pushOutOfBodies(q, remoteBodies.current, PLAYER_BODY_RADIUS * 2);
        q = resolveCollisions(q, PLAYER_RADIUS, map.obstacles, map.bounds);
      }
      return q;
    },
    [],
  );

  const triggerPunch = useCallback(() => {
    punchQueued.current = true;
  }, []);
  const triggerGrab = useCallback(() => {
    grabQueued.current = true;
  }, []);
  const triggerUse = useCallback(() => {
    useQueued.current = true;
  }, []);
  /** Inimigos para a linha de mira (a ajuda do arremesso): posições como as vemos. */
  const aimEnemies = useCallback((): AimCandidate[] => {
    const me = metaRef.current[roomRef.current?.sessionId ?? ""];
    const out: AimCandidate[] = [];
    for (const [id, ref] of remoteRefs.current) {
      const s = ref.current;
      const m = metaRef.current[id];
      // figurantes só quando estão a lutar (como no servidor)
      if (!s || !m || m.out || (m.npc && m.npcRole !== "brawler" && m.npcRole !== "thrower")) continue;
      const ally = me && !m.police && !me.police && modeRef.current !== "ffa" && m.team === me.team;
      if (!ally) out.push({ id, x: s.x, z: s.z });
    }
    return out;
  }, []);
  /** R / botão TROCA: troca o lugar activo (0,25 s sem atacar) */
  const triggerSwap = useCallback(() => {
    swapQueued.current = true;
    setSwapping(true);
    setTimeout(() => setSwapping(false), SWAP_MS);
  }, []);
  /** Esquadrões: ordem do líder (teclas 1, 2, 3 ou os botões no telemóvel). */
  const sendOrder = useCallback(
    (order: SquadOrder) => {
      if (matchModeRef.current !== "squads" || !roomRef.current) return;
      roomRef.current.send(MSG.order, { order });
      showToast(`Ordem ao esquadrão: ${SQUAD_ORDER_LABEL[order]}`);
    },
    [showToast],
  );
  const setBlock = useCallback((down: boolean) => {
    blockHeld.current = down;
  }, []);
  /** Q / botão ATIRAR: premir começa a carregar (até 0,6 s), largar atira */
  const setThrow = useCallback((down: boolean) => {
    if (down) {
      if (throwChargeStart.current === null && nextThrowItem.current) throwChargeStart.current = performance.now();
      return;
    }
    const t0 = throwChargeStart.current;
    if (t0 === null) return;
    throwChargeStart.current = null;
    throwQueued.current = Math.min(1, (performance.now() - t0) / THROW_CHARGE_MS);
  }, []);

  const handleJoystickMove = useCallback((dx: number, dz: number) => {
    joystickVec.current = { x: dx, z: dz };
  }, []);

  useEffect(() => {
    const session = getStoredSession();
    const finalName =
      session.nickname || `Maka-${Math.floor(100 + Math.random() * 899)}`;
    setPlayerName(finalName);
    setTeam(session.team);
    localStateRef.current.name = finalName;
    localStateRef.current.team = session.team;
  }, []);

  // legenda dos controlos nos primeiros 30 s
  useEffect(() => {
    const t = setTimeout(() => setShowLegend(false), LEGEND_MS);
    return () => clearTimeout(t);
  }, []);

  // Controlos de teclado: WASD/setas para andar, J soco (carregar várias vezes = combo), L agarrar, Espaço guarda
  useEffect(() => {
    /** a escrever numa caixa de texto (p.ex. procurar amigos): as teclas não são do jogo */
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
    };
    function onKeyDown(e: KeyboardEvent) {
      if (typing(e)) return;
      const key = e.key.toLowerCase();
      if (
        ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(
          key,
        )
      ) {
        keysPressed.current.add(key);
        keysTapped.current.add(key);
      }
      if (e.repeat) return;
      if (e.key === "F3") {
        e.preventDefault();
        setDebugColliders((v) => !v);
        return;
      }
      if (e.key === "F2" && IS_DEV) {
        e.preventDefault();
        setShowPerf((v) => !v);
        return;
      }
      if (key === "j") {
        triggerPunch();
        fireHeld.current = true;
      }
      if (key === "l") triggerGrab();
      if (key === "e") triggerUse();
      if (key === "r") triggerSwap();
      if (key === "g") dropQueued.current = true;
      if (key === "q") setThrow(true);
      if (key === "1" || key === "2" || key === "3") sendOrder(SQUAD_ORDERS[Number(key) - 1]!);
      if (key === " ") {
        e.preventDefault();
        setBlock(true);
      }
    }

    function onKeyUp(e: KeyboardEvent) {
      const key = e.key.toLowerCase();
      keysPressed.current.delete(key);
      if (key === " ") setBlock(false);
      if (key === "q") setThrow(false);
      if (key === "j") fireHeld.current = false;
    }

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [triggerPunch, triggerGrab, triggerUse, triggerSwap, setBlock, setThrow, sendOrder]);

  // Ligação Colyseus + fallback Demo Local
  useEffect(() => {
    let active = true;
    let joinedRoom: Room | null = null;
    /** id da minha conta, para não me listar no fim da partida */
    let myUid = "";
    let pingInterval: ReturnType<typeof setInterval> | null = null;
    let demoTimerInterval: ReturnType<typeof setInterval> | null = null;

    const session = getStoredSession();
    const finalTeam = session.team;

    async function connect() {
      try {
        // 1) sessão de convidado na api (cookie httpOnly)  2) bilhete curto para o Colyseus
        const me = await ensureGuest(session.nickname);
        myUid = me.id;
        const client = new Client(colyseusUrl()) // endpoint HTTP: o matchmaking é por HTTP e o WebSocket deriva daqui;
        client.auth.token = await getGameTicket();
        if (quick) {
          // primeiro uma sala aberta com jogadores do meu nível, depois qualquer uma, senão cria uma (com código, para os amigos)
          const base = { public: true, mode: "ffa" as const, ...(askedMap ? { mapId: askedMap } : {}) };
          const band = levelBand(me.level);
          joinedRoom =
            (await client.join(ROOM_NAME, { ...base, band }).catch(() => null)) ??
            (await client.join(ROOM_NAME, base).catch(() => null)) ??
            (await client.create(ROOM_NAME, { ...base, band, roomCode: generateRoomCode() }));
        } else {
          joinedRoom = await client.joinOrCreate(ROOM_NAME, {
            team: finalTeam,
            roomCode,
            mapId: wantedMap,
            ...createOptions,
          });
        }
        let snappedToSpawn = false;

        if (!active) {
          joinedRoom.leave();
          return;
        }

        roomRef.current = joinedRoom;
        setMySessionId(joinedRoom.sessionId);
        localStateRef.current.id = joinedRoom.sessionId;
        statusRef.current = "online";
        setStatus("online");

        // Medição de ping leve (se o servidor responder a ping/pong)
        pingInterval = setInterval(() => {
          const sentAt = performance.now();
          joinedRoom?.send(MSG.ping, { t: sentAt });
        }, 2000);

        // Golpes que acertaram: ponto de ligação para som, partículas e números de dano (Antigravity).
        joinedRoom.onMessage(MSG.hit, (hit: HitMessage) => {
          const me = joinedRoom?.sessionId;
          // o jogador local aparece com o id da sessão nos efeitos
          onHit({
            attackerId: hit.attackerId,
            targetId: hit.targetId,
            x: hit.x,
            z: hit.z,
            damage: hit.damage,
            blocked: hit.blocked,
            strength: hit.weapon ? Math.max(0.6, HIT_STRENGTH[hit.kind]) : HIT_STRENGTH[hit.kind],
            involvesLocal: hit.attackerId === me || hit.targetId === me,
          });
          if (hit.targetId === me) {
            if (hit.kind === "car") showToast(hit.eliminated ? "Atropelado! Estás fora." : "Atropelado! -1 vida");
            else if (hit.eliminated) showToast("Estás fora!");
            else if (hit.lifeLost) showToast("Perdeste uma vida!");
          }
          if (hit.attackerId === me && hit.weaponBroke && hit.weapon) showToast(`A tua ${ITEMS[hit.weapon].label.toLowerCase()} partiu-se!`);
          if (hit.targetId === me && hit.shieldBroke) showToast("O teu escudo partiu-se!");
          // "POW!" nos golpes fortes e nos objectos atirados que acertam
          if (!hit.blocked && (hit.kind === "projectile" || HIT_STRENGTH[hit.kind] >= 0.7 || hit.weapon)) addPow(hit.x, hit.z);
          else if (hit.blocked && hit.kind === "projectile") addPow(hit.x, hit.z, "BLOCK!");
        });
        // objectos atirados: o cliente desenha-os e toca o som de cada um
        joinedRoom.onMessage(MSG.projectile, (raw: unknown) => {
          const parsed = ProjectileMessageSchema.safeParse(raw);
          if (!parsed.success) return;
          const m = parsed.data;
          const f = projectileStore.apply(m);
          if (!f) return;
          const me = localStateRef.current;
          const vol = Math.max(0.15, 1 - Math.hypot(m.x - me.x, m.z - me.z) / 30);
          if (m.type === "spawn") playItemSound(f.item, "throw", vol);
          else if (m.type === "hit") playItemSound(f.item, "hit", vol);
          else if (m.type === "blocked") playItemSound(f.item, "block", vol);
          else if (m.type === "land") {
            if (m.broke) addShards(m.x, m.z);
            playItemSound(f.item, m.broke ? "break" : "land", vol);
          }
        });
        joinedRoom.onMessage(MSG.water, (w: WaterMessage) => {
          if (w.playerId === joinedRoom?.sessionId) showToast(WATER_TEXT[w.kind](w.stored));
          else if (w.targetId === joinedRoom?.sessionId) showToast("Um colega deu-te água: +1 vida");
        });
        joinedRoom.onMessage(MSG.matchEnded, (m: MatchEndedMessage) => {
          if (!active) return;
          setOverlay({ kind: "ended", msg: m, myTeam: localStateRef.current.team, myId: joinedRoom!.sessionId, myUid });
        });
        joinedRoom.onLeave((code: number) => {
          if (!active) return;
          // saída normal depois do fim da partida: o ecrã de fim já está aberto
          setOverlay((cur) => (cur?.kind === "ended" ? cur : { kind: "disconnected" }));
          console.info("[maka] saiu da sala, código", code, code === 4001 ? "(a mesma conta entrou noutro separador)" : "");
        });

        joinedRoom.onMessage(MSG.notice, (n: NoticeMessage) => {
          if (active) showToast(n.text);
        });

        joinedRoom.onMessage(MSG.shot, (raw: unknown) => {
          const m = ShotMessageSchema.safeParse(raw);
          if (!active || !m.success) return;
          const s = m.data;
          addShot({ x0: s.x0, z0: s.z0, x1: s.x1, z1: s.z1 });
          const me = localStateRef.current;
          const dist = Math.hypot(s.x0 - me.x, s.z0 - me.z);
          playGunshot(s.weapon, Math.max(0.15, 1 - dist / 40));
          if (s.targetId && !s.blocked) addPow(s.x1, s.z1, "POW!");
          else if (s.blocked) addPow(s.x1, s.z1, "TANG!");
          if (s.shooterId === joinedRoom!.sessionId && s.ammo === 0) showToast("Sem balas: Q para a atirar");
        });

        joinedRoom.onMessage(MSG.item, (raw: unknown) => {
          const m = ItemEventSchema.safeParse(raw);
          if (!active || !m.success || m.data.playerId !== joinedRoom!.sessionId) return;
          const e = m.data;
          if (e.type === "pick_up" && e.kind) {
            showToast(`Apanhaste: ${ITEMS[e.kind].label}${e.slot === "carried" ? " (guardado)" : ""}`);
          } else if (e.type === "drop_item" && e.kind) {
            showToast(`Largaste: ${ITEMS[e.kind].label}${e.count && e.count > 1 ? ` x${e.count}` : ""}`);
          }
        });

        joinedRoom.onMessage(MSG.police, (raw: unknown) => {
          const m = PoliceMessageSchema.safeParse(raw);
          if (!active || !m.success) return;
          const msg = m.data;
          const myId = joinedRoom!.sessionId;
          const nameOf = (id?: string) => (id ? (metaRef.current[id]?.name ?? "alguém") : "alguém");
          if (msg.type === "start") {
            setPoliceAlertAt(Date.now());
            playSiren(3.5);
            showToast(msg.wantedId === myId ? "MAKA A 100%! A POLÍCIA CHEGOU e ÉS O PROCURADO!" : "MAKA A 100%! A polícia chegou!");
          } else if (msg.type === "hold" && msg.targetId) {
            const id = msg.targetId;
            setHeldIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
            setTimeout(() => setHeldIds((ids) => ids.filter((x) => x !== id)), ARREST_MS + 600);
            if (id === myId) showToast("A polícia está a algemar-te! Os colegas podem soltar-te.");
          } else if (msg.type === "arrest") {
            showToast(msg.targetId === myId ? "Foste preso!" : `${nameOf(msg.targetId)} foi preso`);
          } else if (msg.type === "ko") {
            showToast(msg.attackerId === myId ? `Derrubaste um polícia! +${XP_POLICE_KO} XP` : "Um polícia foi ao chão!");
          } else if (msg.type === "reinforce") {
            playSiren(1.5, 0.6);
            showToast("Chegou reforço da polícia");
          } else if (msg.type === "leave") {
            showToast("A polícia foi-se embora");
          }
        });

        joinedRoom.onMessage(MSG.pong, (payload: { t?: number }) => {
          if (typeof payload?.t === "number") {
            pingRef.current = Math.max(1, Math.round(performance.now() - payload.t));
            setPingMs(pingRef.current);
          }
        });

        joinedRoom.onStateChange((state: Record<string, unknown>) => {
          if (!active) return;
          if (typeof state.timeLeftMs === "number") {
            const sec = Math.floor(state.timeLeftMs / 1000);
            if (sec !== lastShownSec.current) {
              lastShownSec.current = sec;
              setTimeLeftMs(state.timeLeftMs);
            }
          }
          if (typeof state.heat === "number") {
            heatRef.current = state.heat;
            setHeat(state.heat);
          }
          if (typeof state.mode === "string") matchModeRef.current = state.mode as GameMode;
          if (typeof state.roomCode === "string" && state.roomCode) setShownCode((c) => (c === state.roomCode ? c : (state.roomCode as string)));
          // armas no chão (vêm do servidor)
          const drops = entriesOf<WeaponDropState>(state.weapons).map(([id, w]) => ({ id, kind: w.kind, x: w.x, z: w.z }));
          if (
            drops.length !== weaponDropsRef.current.length ||
            drops.some((d, i) => d.id !== weaponDropsRef.current[i]?.id)
          ) {
            weaponDropsRef.current = drops;
            setWeaponDrops(drops);
          }
          if (state.police && policeStore.sync(entriesOf<PoliceState>(state.police))) {
            setPoliceIds(policeStore.ids());
            policeActiveRef.current = policeStore.ids().length > 0;
          }
          const sMap = state.mapId as MapId | undefined;
          if (sMap && MAPS[sMap] && mapRef.current.id !== sMap) {
            // a sala já existia com outro mapa: manda o do servidor
            mapRef.current = MAPS[sMap];
            setMapId(sMap);
          }
          const sb = state.ball as { active?: boolean; x?: number; z?: number } | undefined;
          if (sb?.active) {
            const b = ballRef.current;
            if (sb.x !== b.x || sb.z !== b.z || !b.active) {
              b.px = b.active ? b.x : (sb.x ?? 0);
              b.pz = b.active ? b.z : (sb.z ?? 0);
              b.x = sb.x ?? 0;
              b.z = sb.z ?? 0;
              b.at = performance.now();
              b.active = true;
            }
          }
          if (npcStore.sync(entriesOf<NpcState>(state.npcs).map(([id, n]) => [id, toPlainNpc(n, id)]))) {
            setNpcIds(npcStore.ids());
          }
          if (
            vehicleStore.sync(entriesOf<VehicleState>(state.vehicles).map(([id, v]) => [id, toPlainVehicle(v, id)]))
          ) {
            setVehicleIds(vehicleStore.ids());
          }

          const entries = entriesOf<PlayerState>(state.players);
          if (entries.length === 0) return;

          // lotação: sem os figurantes
          setPlayerCount(entries.filter(([, sp]) => !(sp as { npc?: boolean }).npc).length);
          const nextRemoteIds: string[] = [];

          // modo, fase, contagem, KOs e cores (só muda o estado do React quando algo muda)
          {
            const plain = entries.map(([id, sp]) => toPlain(sp, id));
            const counts = { red: 0, blue: 0 };
            for (const p of plain) if (!p.bot) counts[p.team]++;
            const info: MatchInfo = {
              mode: (state.mode as GameMode) ?? "team",
              phase: (state.phase as MatchInfo["phase"]) ?? "playing",
              countdownS: Math.ceil(((state.countdownMs as number) ?? 0) / 1000),
              teamSize: (state.teamSize as number) ?? 0,
              counts,
            };
            modeRef.current = info.mode;
            setMatch((prev) => (JSON.stringify(prev) === JSON.stringify(info) ? prev : info));
            const sc: ScoreInfo = {
              mine: plain.find((p) => p.id === joinedRoom?.sessionId)?.kos ?? 0,
              streak: plain.find((p) => p.id === joinedRoom?.sessionId)?.streak ?? 0,
              level: plain.find((p) => p.id === joinedRoom?.sessionId)?.level ?? 1,
              red: plain.filter((p) => p.team === "red").reduce((n, p) => n + p.kos, 0),
              blue: plain.filter((p) => p.team === "blue").reduce((n, p) => n + p.kos, 0),
              top: plain
                .filter((p) => !p.police && !p.npc)
                .sort((a, b) => b.kos - a.kos || a.downs - b.downs)
                .slice(0, 3)
                .map((p) => ({ name: p.name, kos: p.kos, color: colorOf(info.mode, p) })),
            };
            setScore((prev) => (JSON.stringify(prev) === JSON.stringify(sc) ? prev : sc));
            const meta: Record<string, PlayerMeta> = {};
            for (const p of plain)
              meta[p.id] = {
                slot: p.slot,
                bot: p.bot,
                leaderId: p.leaderId,
                name: p.name,
                team: p.team,
                streak: p.streak,
                police: p.police,
                out: p.out,
                npc: p.npc,
                npcRole: p.npcRole,
              };
            metaRef.current = meta;
            setPlayerMeta((prev) => (JSON.stringify(prev) === JSON.stringify(meta) ? prev : meta));
            const pol = {
              active: !!state.policeActive,
              wantedId: (state.wantedId as string) ?? "",
              count: plain.filter((p) => p.police && !p.out).length,
            };
            setPolice((prev) => (JSON.stringify(prev) === JSON.stringify(pol) ? prev : pol));
            const mine = plain.find((p) => p.id === joinedRoom?.sessionId);
            if (mine) setArrested(mine.arrested);
          }

          for (const [id, schemaPlayer] of entries) {
            const p = toPlain(schemaPlayer, id);
            if (id === joinedRoom?.sessionId) {
              if (!snappedToSpawn) {
                // primeira vez: começa onde o servidor nos pôs (ponto de nascimento e equipa reais)
                snappedToSpawn = true;
                localStateRef.current.x = p.x;
                localStateRef.current.z = p.z;
                localStateRef.current.team = p.team;
                localStateRef.current.name = p.name;
                localStateRef.current.look = p.look;
                setMyLook(p.look ?? "");
                setTeam(p.team);
                setPlayerName(p.name);
              }
              serverAnim.current = p.anim;
              localStateRef.current.actionId = p.actionId;
              setHp(p.hp);
              setLives(p.lives);
              setIsOut(p.out);
              isOutRef.current = p.out;
              setHasWater(p.water);
              const w = p.weapon || null;
              localStateRef.current.weapon = w;
              setEquippedWeapon((prev) => (prev === w ? prev : w));
              // Q atira o objecto activo (na mão)
              nextThrowItem.current = p.weapon;
              // sem nada para atirar, larga a carga
              if (!nextThrowItem.current) throwChargeStart.current = null;
              setInventory((prev) =>
                prev.weaponUses === p.weaponUses &&
                prev.weaponCount === p.weaponCount &&
                prev.pocket === p.pocket &&
                prev.pocketUses === p.pocketUses &&
                prev.pocketCount === p.pocketCount
                  ? prev
                  : {
                      weaponUses: p.weaponUses,
                      weaponCount: p.weaponCount,
                      pocket: p.pocket,
                      pocketUses: p.pocketUses,
                      pocketCount: p.pocketCount,
                    },
              );
              const reconciled = pendingInputs.current.reconcile(
                p.x,
                p.z,
                p.lastSeq,
                localStateRef.current.x,
                localStateRef.current.z,
                predictStep,
              );
              localStateRef.current.x = reconciled.x;
              localStateRef.current.z = reconciled.z;
            } else {
              nextRemoteIds.push(id);
              // na mão o activo; às costas o guardado
              const shown = `${p.weapon}|${p.pocket}`;
              if ((remoteWeaponsRef.current[id] ?? "") !== shown) {
                remoteWeaponsRef.current = { ...remoteWeaponsRef.current, [id]: shown };
                setRemoteWeapons(remoteWeaponsRef.current);
              }
              interpBuffer.current.push(p);
              if (!remoteRefs.current.has(id)) {
                remoteRefs.current.set(id, {
                  current: { ...p, isLocal: false },
                });
                remoteInitials.current.set(id, { ...p, isLocal: false });
              }
            }
          }

          for (const existingId of Array.from(remoteRefs.current.keys())) {
            if (!nextRemoteIds.includes(existingId)) {
              remoteRefs.current.delete(existingId);
              remoteInitials.current.delete(existingId);
              interpBuffer.current.remove(existingId);
            }
          }

          if (
            nextRemoteIds.length !== lastRemoteIds.current.length ||
            nextRemoteIds.some((id, idx) => id !== lastRemoteIds.current[idx])
          ) {
            lastRemoteIds.current = nextRemoteIds;
            setRemoteIds(nextRemoteIds);
          }
        });
      } catch (err) {
        if (!active) return;
        console.warn("[maka] sem ligação ao servidor, a entrar em modo demo:", err);
        statusRef.current = "demo";
        setStatus("demo");
        setPingMs(0);
        setPlayerCount(1);
        const start = Date.now();
        demoTimerInterval = setInterval(() => {
          setTimeLeftMs(Math.max(0, MATCH_DURATION_MS - (Date.now() - start)));
        }, 1000);
      }
    }

    connect();

    return () => {
      active = false;
      if (pingInterval) clearInterval(pingInterval);
      if (demoTimerInterval) clearInterval(demoTimerInterval);
      joinedRoom?.leave();
      roomRef.current = null;
      projectileStore.clear();
      pendingInputs.current.clear();
      interpBuffer.current.clear();
    };
  }, [roomCode, wantedMap, askedMap, showToast, predictStep]);

  // Loop fixo de inputs a 20 Hz (50 ms) + interpolação de jogadores remotos
  useEffect(() => {
    const interval = setInterval(() => {
      let dx = joystickVec.current.x;
      let dz = joystickVec.current.z;

      // carregadas agora ou tocadas desde o último tick
      const keys = new Set([...keysPressed.current, ...keysTapped.current]);
      keysTapped.current.clear();
      if (keys.has("w") || keys.has("arrowup")) dz -= 1;
      if (keys.has("s") || keys.has("arrowdown")) dz += 1;
      if (keys.has("a") || keys.has("arrowleft")) dx -= 1;
      if (keys.has("d") || keys.has("arrowright")) dx += 1;

      const move = normalizeMove(dx, dz);
      // direcção de mira: largar W e D quase juntos não perde a diagonal
      const tracker = aimTrackerRef.current;
      const before = tracker.dir;
      const aimDir = trackAim(tracker, move.x, move.z, performance.now());
      if (move.x === 0 && move.z === 0) {
        if (aimDir !== before) localStateRef.current.dir = aimDir;
        else tracker.dir = localStateRef.current.dir;
      }
      const input: InputMessage = {
        seq: ++seqRef.current,
        dx: move.x,
        dz: move.z,
        punch: punchQueued.current,
        grab: grabQueued.current,
        block: blockHeld.current,
        use: useQueued.current,
        swap: swapQueued.current,
        drop: dropQueued.current,
        fire: fireHeld.current,
        // a disparar: a direcção em que o jogador olha (guarda a diagonal)
        ...((punchQueued.current || fireHeld.current) && throwQueued.current === null ? { aimDir: localStateRef.current.dir } : {}),
        // atirar: só no tick em que o Q foi largado, com a carga e o atraso do que vemos dos outros
        ...(throwQueued.current !== null
          ? {
              throw: throwQueued.current,
              aimDir: localStateRef.current.dir,
              viewLagMs: Math.min(1000, INTERPOLATION_BUFFER_MS + pingRef.current / 2),
            }
          : {}),
      };
      useQueued.current = false;
      swapQueued.current = false;
      dropQueued.current = false;
      throwQueued.current = null;
      punchQueued.current = false;
      grabQueued.current = false;

      // lama, água rasa (Ilha) e valas (Golf 2): a mesma regra do servidor
      const currentlyInMud = terrainSpeedFactor(mapRef.current, localStateRef.current.x, localStateRef.current.z) < 0.99;
      setInMud((prev) => (prev === currentlyInMud ? prev : currentlyInMud));

      // Previsão local do movimento com a mesma simulação e a mesma regra de velocidade do servidor.
      // Golpes, atordoado e chão vêm do servidor; andar/parado é previsto aqui para não haver atraso.
      const sAnim = serverAnim.current;
      const factor = moveFactorForAnim(
        blockHeld.current && (sAnim === "idle" || sAnim === "walk") ? "block" : sAnim,
        localStateRef.current.weapon || "",
      );
      // outros jogadores de pé, onde os vemos agora (corpos sólidos)
      const bodies: Array<{ x: number; z: number }> = [];
      for (const ref of remoteRefs.current.values()) {
        const r = ref.current;
        if (r && r.anim !== "down" && r.anim !== "out") bodies.push({ x: r.x, z: r.z });
      }
      remoteBodies.current = bodies;
      if (factor > 0 || bodies.length > 0) {
        const nextPos = predictStep({ x: localStateRef.current.x, z: localStateRef.current.z }, input, factor);
        localStateRef.current.x = nextPos.x;
        localStateRef.current.z = nextPos.z;
      }
      if (factor > 0) {
        if (sAnim === "idle" || sAnim === "walk" || sAnim === "block") {
          localStateRef.current.dir = facing(move.x, move.z, localStateRef.current.dir);
        }
      }
      localStateRef.current.anim =
        sAnim === "idle" || sAnim === "walk"
          ? blockHeld.current
            ? "block"
            : isMoving(move.x, move.z)
              ? "walk"
              : "idle"
          : sAnim;

      if (roomRef.current) {
        pendingInputs.current.enqueue(input, factor);
        roomRef.current.send(MSG.input, input);
      }

      // Arma próxima para apanhar (catana, garrafa, pau)
      let nearWp: WeaponDrop | null = null;
      for (const wp of weaponDropsRef.current) {
        if (Math.hypot(wp.x - localStateRef.current.x, wp.z - localStateRef.current.z) <= WEAPON_PICKUP_RANGE) {
          nearWp = wp;
          break;
        }
      }
      setNearWeaponId((prev) => (prev === (nearWp?.id ?? null) ? prev : (nearWp?.id ?? null)));

      // no modo demo apanha-se aqui; online quem decide é o servidor (o estado traz a arma na mão)
      if (input.use && nearWp && statusRef.current === "demo") {
        setEquippedWeapon(nearWp.kind);
        localStateRef.current.weapon = nearWp.kind;
        weaponDropsRef.current = weaponDropsRef.current.filter((w) => w.id !== nearWp!.id);
        setWeaponDrops(weaponDropsRef.current);
        showToast(`Apanhaste: ${nearWp.kind.toUpperCase()}`);
      }

      // Simulação de Calor (Maka) & 5 Polícias em modo Demo Local
      if (statusRef.current === "demo") {
        if (input.punch || input.grab) {
          heatRef.current = Math.min(HEAT_MAX, heatRef.current + HEAT_PER_HIT);
        } else if (!policeActiveRef.current) {
          heatRef.current = Math.max(0, heatRef.current - HEAT_DECAY_PER_S * TICK_DT);
        }
        setHeat(Math.round(heatRef.current));

        if (heatRef.current >= HEAT_MAX && !policeActiveRef.current) {
          policeActiveRef.current = true;
          const squad: Array<[string, PoliceState]> = POLICE_SPAWN_POINTS.map((sp, i) => [
            `policia-${i + 1}`,
            { id: `policia-${i + 1}`, x: sp.x, z: sp.z, dir: 0, anim: "run" },
          ]);
          policeStore.sync(squad);
          setPoliceIds(policeStore.ids());
          showToast("MAKA NO MÁXIMO! 5 Polícias a intervir!");
        }

        if (policeActiveRef.current) {
          const updated: Array<[string, PoliceState]> = [];
          for (const pid of policeStore.ids()) {
            const p = policeStore.data(pid);
            if (!p) continue;
            const dxP = localStateRef.current.x - p.x;
            const dzP = localStateRef.current.z - p.z;
            const dist = Math.hypot(dxP, dzP);
            if (dist <= POLICE_ATTACK_RANGE) {
              updated.push([pid, { ...p, dir: Math.atan2(dxP, dzP), anim: "punch_r" }]);
            } else {
              const nextP = stepMovement({ x: p.x, z: p.z }, dxP / dist, dzP / dist, {
                dt: TICK_DT,
                speed: POLICE_SPEED,
                obstacles: mapRef.current.obstacles,
                bounds: mapRef.current.bounds,
              });
              updated.push([
                pid,
                { ...p, x: nextP.x, z: nextP.z, dir: Math.atan2(dxP, dzP), anim: "run" },
              ]);
            }
          }
          policeStore.sync(updated);
        }
      }

      // Zungueira ao alcance? (para o anel amarelo e o botão de água)
      let near: string | null = null;
      for (const id of npcStore.ids()) {
        const n = npcStore.data(id);
        if (n?.kind !== "zungueira" || n.stock <= 0) continue;
        if (Math.hypot(n.x - localStateRef.current.x, n.z - localStateRef.current.z) <= USE_RANGE) near = id;
      }
      setNearZungId((prev) => (prev === near ? prev : near));

      // câmara: o meu lutador; fora (sem vidas ou preso), segue um colega de pé (ou qualquer lutador)
      if (!isOutRef.current) {
        cameraTargetRef.current.x = localStateRef.current.x;
        cameraTargetRef.current.z = localStateRef.current.z;
      } else {
        const ids = [...remoteRefs.current.keys()].filter((id) => {
          const m = metaRef.current[id];
          return m && !m.police && !m.npc && !m.out;
        });
        const pick = ids.find((id) => metaRef.current[id]?.team === localStateRef.current.team) ?? ids[0];
        const r = pick ? remoteRefs.current.get(pick)?.current : undefined;
        if (r) {
          cameraTargetRef.current.x = r.x;
          cameraTargetRef.current.z = r.z;
        }
        const name = pick ? (metaRef.current[pick]?.name ?? "") : "";
        setWatching((w) => (w === name ? w : name));
      }

      // Atualiza jogadores remotos com interpolação de 100 ms
      const now = Date.now();
      for (const id of remoteRefs.current.keys()) {
        const sampled = interpBuffer.current.sample(id, now);
        const ref = remoteRefs.current.get(id);
        if (sampled && ref) {
          ref.current = { ...sampled, isLocal: false };
        }
      }
    }, TICK_MS);

    return () => clearInterval(interval);
  }, [predictStep]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-candongueiro-navy select-none">
      <GameHud
        playerName={playerName}
        team={team}
        roomCode={shownCode}
        onInvite={shownCode ? () => setInviteOpen(true) : undefined}
        timeLeftMs={timeLeftMs}
        playerCount={playerCount}
        hp={hp}
        lives={lives}
        heat={heat}
        policeActive={police.active || policeIds.length > 0}
        policeCount={police.active ? police.count : policeIds.length}
        weapon={equippedWeapon}
        weaponUses={inventory.weaponUses}
        pocket={inventory.pocket || null}
        pocketUses={inventory.pocketUses}
        weaponCount={inventory.weaponCount}
        pocketCount={inventory.pocketCount}
        swapping={swapping}
        inMud={inMud}
        pingMs={pingMs}
        status={status}
      />

      {status === "online" && (
        <MatchStatus
          mode={match.mode}
          phase={match.phase}
          countdownS={match.countdownS}
          teamSize={match.teamSize}
          counts={match.counts}
          score={score}
        />
      )}

      {inviteOpen && <InviteSheet roomCode={shownCode} mapId={mapId} onClose={() => setInviteOpen(false)} />}

      <Canvas
        dpr={dpr}
        camera={{ fov: 48, near: 0.5, far: 110, position: [0, 12, 14] }}
        gl={{ antialias: false, powerPreference: "high-performance" }}
      >
        {mapId === "ilha" ? (
          <>
            <color attach="background" args={[ILHA_SKY]} />
            <fog attach="fog" args={[ILHA_SKY, 32, 82]} />
          </>
        ) : mapId === "golf2" ? (
          <>
            <color attach="background" args={[GOLF2_SKY]} />
            <fog attach="fog" args={[GOLF2_SKY, 34, 86]} />
          </>
        ) : (
          <>
            <color attach="background" args={[BAIRRO_SKY]} />
            <fog attach="fog" args={[BAIRRO_SKY, 30, 75]} />
          </>
        )}

        {IS_DEV && <DevPerfCollector onUpdate={setPerfStats} />}
        <QualityMonitor
          quality={quality}
          onDpr={setDpr}
          onLow={
            quality === "high" && !qualityChosen
              ? () => {
                  setQuality("low");
                  showToast("O jogo estava lento: passei para qualidade baixa");
                }
              : undefined
          }
        />

        {mapId === "ilha" ? (
          <IlhaScene targetRef={localStateRef} />
        ) : mapId === "golf2" ? (
          <Golf2Scene ballRef={ballRef} />
        ) : (
          <BairroScene map={MAPS.bairro} targetRef={localStateRef} cheap={cheapGfx} />
        )}
        <CameraRig targetRef={cameraTargetRef} bounds={MAPS[mapId].bounds} />
        <WeaponPickups drops={weaponDrops} nearId={nearWeaponId} />
        <Npcs
          ids={quality === "high" ? npcIds : npcIds.filter((id, i) => i % 2 === 0 || npcStore.data(id)?.kind === "zungueira")}
          store={npcStore}
          nearZungueiraId={nearZungId}
        />
        <Vehicles ids={vehicleIds} store={vehicleStore} />
        <PoliceSquad ids={policeIds} store={policeStore} />
        <DamageNumbers />
        <ThrownItems />
        <PowBursts />
        <GlassShards />
        <GunFx />
        <ThrowCharge
          chargeStart={throwChargeStart}
          stateRef={localStateRef}
          itemRef={nextThrowItem}
          obstacles={MAPS[mapId].obstacles}
          getEnemies={aimEnemies}
        />
        {debugColliders && (
          <DebugColliders
            map={MAPS[mapId]}
            vehicleStore={vehicleStore}
            vehicleIds={vehicleIds}
            bodies={() => [
              localStateRef.current,
              ...Array.from(remoteRefs.current.values(), (r) => r.current).filter((r) => r !== null),
            ]}
          />
        )}

        {/* Jogador local */}
        <PlayerCharacter
          key={`me:${myLook}`}
          cheap={cheapGfx}
          stateRef={localStateRef}
          initialState={localStateRef.current}
          color={playerMeta[mySessionId] ? colorOf(match.mode, playerMeta[mySessionId]!) : undefined}
          streak={playerMeta[mySessionId]?.streak ?? 0}
          wanted={!!mySessionId && police.wantedId === mySessionId}
          held={heldIds.includes(mySessionId)}
          weapon={equippedWeapon || null}
          backItem={inventory.pocket || null}
        />

        {/* Outros jogadores (interpolados a 100 ms) */}
        {remoteIds.map((id) => {
          const ref = remoteRefs.current.get(id);
          const initial = remoteInitials.current.get(id);
          if (!ref || !initial) return null;
          const meta = playerMeta[id];
          const leaderMeta = meta?.leaderId ? playerMeta[meta.leaderId] : undefined;
          return (
            <PlayerCharacter
              key={id}
              cheap={cheapGfx}
              stateRef={ref}
              initialState={initial}
              weapon={(remoteWeapons[id]?.split("|")[0] as WeaponKind) || null}
              backItem={(remoteWeapons[id]?.split("|")[1] as WeaponKind) || null}
              color={meta ? colorOf(match.mode, { ...meta, id }) : undefined}
              leader={leaderMeta ? { name: leaderMeta.name, color: colorOf(match.mode, leaderMeta) } : null}
              streak={meta?.streak ?? 0}
              police={!!meta?.police}
              civilian={meta?.npc ? { role: meta.npcRole } : null}
              wanted={police.wantedId === id}
              held={heldIds.includes(id)}
            />
          );
        })}
      </Canvas>

      {IS_DEV && showPerf && <DevPerfOverlay stats={perfStats} />}

      {/* avisos curtos (água, atropelamento) e garrafa na mão */}
      {toast && (
        <div className="pointer-events-none absolute left-1/2 top-48 z-20 -translate-x-1/2 rounded-xl border-2 border-accent-yellow bg-candongueiro-navy/90 px-4 py-2 text-sm font-extrabold text-candongueiro-white shadow-lg">
          {toast}
        </div>
      )}
      {nearWeaponId && (
        <div className="pointer-events-none absolute left-3 top-24 z-20 rounded-lg border border-amber-300/60 bg-amber-950/85 px-2.5 py-1 text-xs font-extrabold uppercase tracking-wider text-amber-200">
          Objecto no chão · E para apanhar
        </div>
      )}
      {hasWater && (
        <div className="pointer-events-none absolute left-3 top-16 z-20 rounded-lg border border-sky-300/60 bg-sky-950/85 px-2.5 py-1 text-xs font-extrabold uppercase tracking-wider text-sky-200">
          Garrafa de água · E para dar ou beber
        </div>
      )}

      {showLegend && !overlay && <ControlsLegend onClose={() => setShowLegend(false)} />}
      {isOut && !overlay && <OutBanner arrested={arrested} watching={watching} />}
      {policeAlertAt > 0 && <PoliceAlert key={policeAlertAt} startedAt={policeAlertAt} />}
      <button
        type="button"
        onClick={() => {
          const q = quality === "high" ? "low" : "high";
          setQualityChosen(true);
          storeQuality(q);
          setQuality(q);
        }}
        className="absolute right-3 top-16 z-20 rounded-lg border border-white/25 bg-candongueiro-navy/80 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-candongueiro-white/80"
      >
        Gráficos: {quality === "high" ? "alta" : "baixa"}
      </button>
      {status === "demo" && <DemoBanner />}
      <MatchOverlay overlay={overlay} />

      <MobileControls
        onMoveVector={handleJoystickMove}
        onPunch={triggerPunch}
        onFire={(down) => {
          fireHeld.current = down;
        }}
        gunLoaded={!!equippedWeapon && loadedGun(equippedWeapon, inventory.weaponUses)}
        onGrab={triggerGrab}
        onBlock={setBlock}
        onUse={triggerUse}
        onThrow={setThrow}
        onOrder={match.mode === "squads" ? sendOrder : undefined}
        canThrow={!!equippedWeapon}
        onSwap={triggerSwap}
        useHighlighted={nearZungId !== null || nearWeaponId !== null || hasWater}
      />
    </div>
  );
}
