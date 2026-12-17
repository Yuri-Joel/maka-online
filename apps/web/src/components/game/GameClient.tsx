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
  crewColor,
  isFreeForAll,
  crewsLobbyStatus,
  CREW_REQUIRED_ERROR,
  QUEUE_POLL_MS,
  parseBusy,
  type QueueStatus,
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
  ChatMessageSchema,
  type ChatChannel,
  decodeLook,
  dropActive,
  emptyInventory,
  freshUses,
  pickUp,
  swapSlots,
} from "@maka/shared";
import { Client, type Room } from "@colyseus/sdk";
import * as THREE from "three";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CAMERA_VIEW_LABEL, CameraRig, type CameraViewMode } from "@/components/game/CameraRig";
import { DevPerfCollector, DevPerfOverlay, type PerfStats } from "@/components/game/DevPerf";
import { MiniMap } from "@/components/game/MiniMap";
import { BAIRRO_SKY, BairroScene } from "@/components/game/bairro/BairroScene";
import { GOLF2_SKY, Golf2Scene, type BallView } from "@/components/game/maps/Golf2Scene";
import { ILHA_SKY, IlhaScene } from "@/components/game/maps/IlhaScene";
import { TALATONA_SKY, TalatonaScene } from "@/components/game/maps/TalatonaScene";
import { isMapId } from "@/lib/mapsRegistry";
import { Npcs } from "@/components/game/bairro/Npcs";
import { Vehicles } from "@/components/game/bairro/Vehicles";
import { EntityStore } from "@/lib/entityStore";
import { GameChat, type GameFeedEntry } from "@/components/game/GameChat";
import { GameHud, type ConnectionStatus, type HudRosterEntry } from "@/components/game/GameHud";
import { MobileControls } from "@/components/game/MobileControls";
import { FeedbackModal, countMatchAndShouldAsk } from "@/components/ui/FeedbackModal";
import { CrewRequired, CrewsLobbyBanner, type CrewsLobbyEntry } from "@/components/game/CrewsLobby";
import { ServerQueue } from "@/components/game/ServerQueue";
import { MatchOverlay, OutBanner, DemoBanner, type Overlay } from "@/components/game/MatchOverlay";
import { PoliceSquad } from "@/components/game/PoliceSquad";
import { WeaponPickups } from "@/components/game/WeaponProp";
import { DamageNumbers } from "@/components/game/DamageNumbers";
import { DebugColliders } from "@/components/game/DebugColliders";
import { ControlsLegend } from "@/components/game/MatchOverlay";
import {
  addBlood,
  audio,
  addPow,
  addShards,
  addShot,
  clearPoliceArrival,
  onHit,
  playGunshot,
  playItemSound,
  playSiren,
  registerPoliceArrival,
  startMoroteThrow,
  playCrowd,
} from "@/lib/fx";
import { playVoice, preloadVoices } from "@/lib/voice";
import { enterGameMusic, leaveGameMusic, setMusicEnabled, setMusicMood } from "@/lib/music";
import { useMusicEnabled } from "@/components/ui/MusicToggle";
import { projectileStore } from "@/lib/projectiles";
import { BloodFx, GlassShards, MoroteSlamRings, PowBursts, ThrowCharge, ThrownItems } from "@/components/game/ThrowFx";
import { GunFx } from "@/components/game/GunFx";
import { QualityMonitor, isTouchDevice, maxDpr, storeQuality, storedQuality, type Quality } from "@/components/game/QualityMonitor";
import {
  PlayerCharacter,
  type CharacterVisualState,
} from "@/components/game/PlayerCharacter";
import { INTERPOLATION_BUFFER_MS, PendingInputQueue, RemoteInterpolationBuffer } from "@/lib/netcode";
import { InviteSheet } from "@/components/social/InviteSheet";
import { PoliceAlert } from "@/components/game/PoliceAlert";
import { ensureGuest, getGameTicket } from "@/lib/api";
import { replaceGameUrl } from "@/lib/gameUrl";
import { findAvatarPreset, getStoredAvatarPresetId, matchAvatarPreset } from "@/lib/avatarCatalog";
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
    crewId: p.crewId ?? "",
    crewName: p.crewName ?? "",
    kos: p.kos ?? 0,
    downs: p.downs ?? 0,
    slot: p.slot ?? 0,
    bot: !!p.bot,
    leaderId: p.leaderId ?? "",
    level: p.level ?? 1,
    streak: p.streak ?? 0,
    matchXp: p.matchXp ?? 0,
    police: !!p.police,
    policeTier: p.policeTier ?? 0,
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
/** 1ª/2ª pessoa: rotação da câmara com as setas (rad/s), com o rato (rad por píxel) e com o dedo (rad por píxel) */
const CAMERA_TURN_RATE = 2.6;
const MOUSE_LOOK_RAD_PER_PX = 0.0032;
const TOUCH_LOOK_RAD_PER_PX = 0.0065;
/** quão depressa a câmara volta para trás do boneco quando se anda para a frente (1/s) */
const CAMERA_FOLLOW_RATE = 1.8;
function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

interface MatchInfo {
  mode: GameMode;
  phase: "waiting" | "playing" | "ended";
  countdownS: number;
  teamSize: number;
  counts: Record<Team, number>;
  /** grupo contra grupo, à espera: os grupos presentes e quantos estão de cada */
  crews: CrewsLobbyEntry[];
  /** vidas infinitas (cai-se e volta-se) */
  infiniteLives: boolean;
}
/** Esquadrões: KOs somados de cada esquadrão (líder + bots), os 3 primeiros. */
function squadTop(fighters: ReadonlyArray<{ crewId: string; crewName: string; kos: number; downs: number }>) {
  const sides = new Map<string, { name: string; kos: number; downs: number; color: string }>();
  for (const p of fighters) {
    if (!p.crewId) continue;
    const s = sides.get(p.crewId) ?? { name: p.crewName, kos: 0, downs: 0, color: crewColor(p.crewId) };
    s.kos += p.kos;
    s.downs += p.downs;
    sides.set(p.crewId, s);
  }
  return [...sides.values()]
    .sort((a, b) => b.kos - a.kos || a.downs - b.downs)
    .slice(0, 3)
    .map(({ name, kos, color }) => ({ name, kos, color }));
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
  /** 1 polícia, 2 SIC, 3 militares */
  policeTier: number;
  out: boolean;
  /** figurante e o papel dele na confusão */
  npc: boolean;
  npcRole: string;
  /** grupo (id e nome; "" sozinho) */
  crewId: string;
  crewName: string;
}

/** Cor da roupa: a da equipa, ou a de cada lutador em todos contra todos. */
/** Camisolas dos figurantes (cores de rua, sem as das equipas). */
const CIVILIAN_COLORS = ["#7C8B6F", "#B08D57", "#6B7A99", "#A0616A", "#5F7F7A", "#C2A878", "#8A6F9E", "#4F6D7A"];

function colorOf(
  mode: GameMode,
  p: { slot: number; team: Team; police?: boolean; npc?: boolean; id?: string; crewId?: string },
): string {
  if (p.police) return POLICE_COLOR;
  if (p.npc) {
    let h = 0;
    for (const c of p.id ?? "") h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return CIVILIAN_COLORS[h % CIVILIAN_COLORS.length]!;
  }
  // todos contra todos: os do mesmo grupo vestem a cor do grupo; quem joga sozinho, a sua
  if (isFreeForAll(mode)) return p.crewId ? crewColor(p.crewId) : FFA_COLORS[p.slot % FFA_COLORS.length]!;
  return TEAM_META[p.team].primaryColor;
}

export default function GameClient() {
  const searchParams = useSearchParams();
  /** entrada rápida: qualquer sala aberta de todos contra todos (de preferência com jogadores do mesmo nível) */
  const quick = searchParams.get("quick") === "1";
  // código com que se liga (do endereço; vazio na entrada rápida). Fica fixo: é dependência da ligação.
  const rawRoom = (searchParams.get("room") ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const [roomCode] = useState(() => (quick ? "" : rawRoom || generateRoomCode()));
  const [joinRoomId] = useState(() => (quick ? "" : (searchParams.get("rid") ?? "").trim()));
  const [joinedRoomId, setJoinedRoomId] = useState("");
  // código mostrado (convites): na entrada rápida só se sabe depois de entrar. NÃO pode ir para a ligação:
  // mudá-la saía da sala e voltava a entrar; sozinho, a sala fechava, criava-se outra com outro código… em ciclo.
  const [shownCode, setShownCode] = useState(roomCode);
  // opções de quem cria a sala (lobby): modo, tamanho das equipas ou dos esquadrões, dificuldade dos bots
  const createOptions = useMemo(() => {
    const mode = searchParams.get("mode");
    const size = Number(searchParams.get("size"));
    const diff = searchParams.get("diff");
    return {
      // sem equipas azul/vermelha: links antigos com mode=team passam a todos contra todos (com grupos)
      ...((GAME_MODES as readonly string[]).includes(mode ?? "") ? { mode: (mode === "team" ? "ffa" : mode) as GameMode } : {}),
      ...(mode === "team" && size >= TEAM_SIZE_MIN && size <= TEAM_SIZE_MAX ? { teamSize: size } : {}),
      ...(mode === "squads" && size >= SQUAD_SIZE_MIN && size <= SQUAD_SIZE_MAX ? { squadSize: size } : {}),
      ...((BOT_DIFFICULTIES as readonly string[]).includes(diff ?? "") ? { difficulty: diff as BotDifficulty } : {}),
      // só em desenvolvimento (o servidor ignora em produção): partida com armas de fogo
      ...(IS_DEV && searchParams.get("armas") === "1" ? { firearms: true } : {}),
    };
  }, [searchParams]);
  // mapa pedido no endereço; na entrada rápida sem mapa, o servidor sorteia um (e o estado diz qual).
  // Fixo durante a visita (como o roomCode): o endereço que o jogo escreve ao entrar tira o "map=bairro" (é o
  // padrão), e isso mudava a ligação: saía da sala e voltava a entrar (sozinho, numa sala nova).
  const [askedMap] = useState<MapId | undefined>(() => {
    const mapParam = searchParams.get("map");
    return isMapId(mapParam) ? mapParam : undefined;
  });
  const wantedMap: MapId = askedMap ?? DEFAULT_MAP_ID;

  const [playerName, setPlayerName] = useState("Convidado");
  /** aparência escolhida (Player.look), para o boneco local ser refeito quando chega do servidor */
  const [myLook, setMyLook] = useState("");
  const [storedPortrait, setStoredPortrait] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [mySessionId, setMySessionId] = useState("");
  /** modo, fase e contagem da sala (vêm do estado) */
  const [match, setMatch] = useState<MatchInfo>({
    mode: "team",
    phase: "playing",
    countdownS: 0,
    teamSize: 0,
    counts: { red: 0, blue: 0 },
    crews: [],
    infiniteLives: true,
  });
  /** grupo contra grupo sem grupo activo: o servidor recusa a entrada */
  const [needCrew, setNeedCrew] = useState(false);
  /** servidor cheio: lugar na fila (null = não está na fila) */
  const [queue, setQueue] = useState<QueueStatus | null>(null);
  const matchModeRef = useRef<GameMode>("team");
  /** KOs: os meus, por equipa e os três melhores */
  const [score, setScore] = useState<ScoreInfo>({ mine: 0, streak: 0, level: 1, red: 0, blue: 0, top: [] });
  /** dados de cada jogador que mudam pouco (cor em todos contra todos, bots e líderes) */
  const [playerMeta, setPlayerMeta] = useState<Record<string, PlayerMeta>>({});
  const metaRef = useRef<Record<string, PlayerMeta>>({});
  const aimTrackerRef = useRef(newAimTracker());
  const modeRef = useRef<GameMode>("team");
  /** polícia (do estado): na rua, procurado, agentes de pé, quem está a ser algemado, clarão de chegada */
  const [police, setPolice] = useState<{ active: boolean; wantedId: string; count: number; tier: number }>({
    active: false,
    wantedId: "",
    count: 0,
    tier: 0,
  });
  const [heldIds, setHeldIds] = useState<string[]>([]);
  const [policeAlertAt, setPoliceAlertAt] = useState(0);
  /** fora (sem vidas ou preso): a câmara segue outro lutador */
  const isOutRef = useRef(false);
  const cameraTargetRef = useRef<{ x: number; z: number; dir?: number }>({ x: 0, z: 0, dir: 0 });
  const [cameraMode, setCameraMode] = useState<CameraViewMode>("iso");
  const cameraModeRef = useRef<CameraViewMode>("iso");
  /** última sequência de KOs vista (para avisar quando a aura acende) */
  const auraStreakRef = useRef(0);
  /** avaliação do jogo (depois de 2 partidas) */
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const cameraYawRef = useRef(0);
  /** última vez que o jogador rodou a câmara à mão (rato, setas, dedo): a câmara não se realinha logo a seguir */
  const lastLookAt = useRef(0);
  const [showMiniMap, setShowMiniMap] = useState(true);
  const [watching, setWatching] = useState("");
  const [arrested, setArrested] = useState(false);
  /** vidas infinitas: quando saio da esquadra (Date.now()); null = não estou preso ou é até ao fim */
  const [jailUntil, setJailUntil] = useState<number | null>(null);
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
  const [weaponDrops, setWeaponDrops] = useState<WeaponDrop[]>(() => [
    ...(MAPS[wantedMap].weaponSpawns ?? BAIRRO_WEAPON_SPAWNS),
  ]);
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
  const [roster, setRoster] = useState<HudRosterEntry[]>([]);
  const [chatEntries, setChatEntries] = useState<GameFeedEntry[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const feedSeq = useRef(0);
  const pushFeed = useCallback(
    (entry: Omit<GameFeedEntry, "id" | "ts"> & { id?: string; ts?: number }) => {
      const next: GameFeedEntry = {
        id: entry.id ?? `f-${++feedSeq.current}`,
        ts: entry.ts ?? Date.now(),
        kind: entry.kind,
        sender: entry.sender,
        team: entry.team,
        text: entry.text,
      };
      setChatEntries((prev) => [...prev.slice(-39), next]);
    },
    [],
  );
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
  const weaponDropsRef = useRef<WeaponDrop[]>([...(MAPS[wantedMap].weaponSpawns ?? BAIRRO_WEAPON_SPAWNS)]);
  const statusRef = useRef<ConnectionStatus>("connecting");
  const matchPhaseRef = useRef<MatchInfo["phase"]>("playing");
  const matchCountdownRef = useRef(0);
  const demoInvRef = useRef(emptyInventory());
  const demoLooseSeqRef = useRef(0);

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
  const demoGrabUntilRef = useRef(0);
  const demoPoliceCarRef = useRef<{
    phase: "driving" | "unloading" | "done";
    x: number;
    z: number;
    stopX: number;
    dir: number;
    startedAt: number;
    spawned: number;
    total: number;
  } | null>(null);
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
    if (statusRef.current === "online" && matchPhaseRef.current === "waiting") {
      showToast(
        matchCountdownRef.current > 0
          ? `Aguarda ${matchCountdownRef.current}s pelo início da partida para apanhar objectos.`
          : "Aguarda o início da partida para apanhar objectos.",
      );
      return;
    }
    useQueued.current = true;
  }, [showToast]);
  /** Inimigos para a linha de mira (a ajuda do arremesso): posições como as vemos. */
  const aimEnemies = useCallback((): AimCandidate[] => {
    const me = metaRef.current[roomRef.current?.sessionId ?? ""];
    const out: AimCandidate[] = [];
    for (const [id, ref] of remoteRefs.current) {
      const s = ref.current;
      const m = metaRef.current[id];
      // figurantes só quando estão a lutar (como no servidor)
      if (!s || !m || m.out || (m.npc && m.npcRole !== "brawler" && m.npcRole !== "thrower")) continue;
      const ally =
        me &&
        !m.police &&
        !me.police &&
        (isFreeForAll(modeRef.current) ? !!me.crewId && m.crewId === me.crewId : m.team === me.team);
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
  const triggerDrop = useCallback(() => {
    dropQueued.current = true;
  }, []);
  const cycleCameraMode = useCallback(() => {
    const order: readonly CameraViewMode[] = ["iso", "second", "first"];
    const next = order[(order.indexOf(cameraModeRef.current) + 1) % order.length]!;
    cameraModeRef.current = next;
    cameraYawRef.current = localStateRef.current.dir;
    setCameraMode(next);
    showToast(`Visão: ${CAMERA_VIEW_LABEL[next]}`);
  }, [showToast]);

  // música de suspense: liga/desliga (fica guardado) e acompanha o jogo
  // (o mesmo estado do botão do menu)
  const musicOn = useMusicEnabled();
  const toggleMusic = useCallback(() => setMusicEnabled(!musicOn), [musicOn]);
  useEffect(() => {
    setMusicMood({
      phase: match.phase,
      heat,
      policeActive: police.active,
      policeTier: police.tier,
      timeLeftMs,
      spectating: isOut,
    });
  }, [match.phase, heat, police.active, police.tier, timeLeftMs, isOut]);

  const toggleQuality = useCallback(() => {
    const q = quality === "high" ? "low" : "high";
    setQualityChosen(true);
    storeQuality(q);
    setQuality(q);
  }, [quality]);
  const sendChat = useCallback(
    (text: string, channel: ChatChannel) => {
      if (roomRef.current) {
        roomRef.current.send(MSG.chat, { text, channel });
      } else {
        pushFeed({
          kind: matchModeRef.current === "ffa" ? "room" : channel,
          sender: localStateRef.current.name,
          team: localStateRef.current.team,
          text,
        });
      }
    },
    [pushFeed],
  );
  const handleChatFocus = useCallback((focused: boolean) => {
    if (focused) keysPressed.current.clear();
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
    setStoredPortrait(findAvatarPreset(getStoredAvatarPresetId())?.portrait ?? null);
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
      if (key === "v") {
        cycleCameraMode();
        return;
      }
      if (key === "m") {
        setShowMiniMap((v) => !v);
        return;
      }
      if (key === "t") {
        e.preventDefault();
        setChatOpen(true);
        return;
      }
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
  }, [triggerPunch, triggerGrab, triggerUse, triggerSwap, setBlock, setThrow, sendOrder, cycleCameraMode]);

  // Rato: botão esquerdo = soco (e dispara; a AK enquanto estiver premido), botão direito = guarda.
  // Em 1ª/2ª pessoa, o primeiro clique prende o cursor (Esc solta) e mexer o rato roda a câmara.
  // Só conta o rato (pointerType "mouse") e só em cima do jogo (o canvas), não nos botões do ecrã.
  useEffect(() => {
    const onCanvas = (e: Event) => e.target instanceof HTMLCanvasElement;
    function onPointerDown(e: PointerEvent) {
      if (e.pointerType !== "mouse" || !onCanvas(e)) return;
      if (e.button === 0) {
        const canvas = e.target as HTMLCanvasElement;
        if (cameraModeRef.current !== "iso" && document.pointerLockElement !== canvas) {
          // o clique que prende o cursor não dá soco
          void canvas.requestPointerLock?.()?.catch?.(() => {});
          return;
        }
        triggerPunch();
        fireHeld.current = true;
      } else if (e.button === 2) {
        setBlock(true);
      }
    }
    function onPointerUp(e: PointerEvent) {
      if (e.pointerType !== "mouse") return;
      if (e.button === 0) fireHeld.current = false;
      else if (e.button === 2) setBlock(false);
    }
    function onMouseMove(e: MouseEvent) {
      if (cameraModeRef.current === "iso" || !(document.pointerLockElement instanceof HTMLCanvasElement)) return;
      cameraYawRef.current = wrapAngle(cameraYawRef.current - e.movementX * MOUSE_LOOK_RAD_PER_PX);
      lastLookAt.current = performance.now();
    }
    function onContextMenu(e: MouseEvent) {
      if (onCanvas(e)) e.preventDefault();
    }
    // com o cursor preso, o botão esquerdo chega ao documento (o alvo continua a ser o canvas)
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("contextmenu", onContextMenu);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("contextmenu", onContextMenu);
    };
  }, [triggerPunch, setBlock]);

  // ao voltar à vista de cima, o cursor solta-se
  useEffect(() => {
    if (cameraMode === "iso" && document.pointerLockElement) document.exitPointerLock?.();
  }, [cameraMode]);

  /** telemóvel: arrastar o dedo do lado direito roda a câmara (1ª/2ª pessoa) */
  const handleLook = useCallback((dxPx: number) => {
    if (cameraModeRef.current === "iso") return;
    cameraYawRef.current = wrapAngle(cameraYawRef.current - dxPx * TOUCH_LOOK_RAD_PER_PX);
    lastLookAt.current = performance.now();
  }, []);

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

    function syncBrowserRoomUrl(code: string, rid: string, map: MapId, modeVal?: GameMode) {
      if (typeof window === "undefined" || !code || !rid) return;
      const params = new URLSearchParams();
      params.set("room", code);
      params.set("rid", rid);
      if (modeVal) params.set("mode", modeVal);
      if (map !== "bairro") params.set("map", map);
      const next = `/jogo?${params.toString()}`;
      if (`${window.location.pathname}${window.location.search}` !== next) replaceGameUrl(next);
    }

    async function connect() {
      try {
        // 1) sessão de convidado na api (cookie httpOnly)  2) bilhete curto para o Colyseus
        const me = await ensureGuest(session.nickname);
        myUid = me.id;
        const client = new Client(colyseusUrl()) // endpoint HTTP: o matchmaking é por HTTP e o WebSocket deriva daqui;
        client.auth.token = await getGameTicket();
        let ticketAt = Date.now();
        // servidor cheio: a mesma vez na fila em todas as tentativas
        // (randomUUID só existe em https/localhost; pelo IP da rede em http, o plano B)
        const queueId =
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
        // "não há sala" passa à tentativa seguinte; "servidor cheio" não (vai para a fila)
        const orNull = (e: unknown) => {
          if (parseBusy((e as { message?: unknown })?.message)) throw e;
          return null;
        };
        const attempt = async (): Promise<Room> => {
          if (quick) {
            // primeiro uma sala aberta com jogadores do meu nível, depois qualquer uma, senão cria uma (com código, para os amigos)
            const base = { public: true, mode: "ffa" as const, queueId, ...(askedMap ? { mapId: askedMap } : {}) };
            const band = levelBand(me.level);
            return (
              (await client.join(ROOM_NAME, { ...base, band }).catch(orNull)) ??
              (await client.join(ROOM_NAME, base).catch(orNull)) ??
              (await client.create(ROOM_NAME, { ...base, band, roomCode: generateRoomCode() }))
            );
          }
          return (
            (joinRoomId ? await client.joinById(joinRoomId, { team: finalTeam, queueId }).catch(orNull) : null) ??
            (await client.join(ROOM_NAME, { team: finalTeam, roomCode, queueId }).catch(orNull)) ??
            (await client.joinOrCreate(ROOM_NAME, {
              team: finalTeam,
              roomCode,
              mapId: wantedMap,
              queueId,
              ...createOptions,
            }))
          );
        };
        for (;;) {
          try {
            joinedRoom = await attempt();
            break;
          } catch (err) {
            const busy = parseBusy((err as { message?: unknown })?.message);
            if (!busy || !active) throw err;
            setQueue(busy);
            await new Promise((r) => setTimeout(r, QUEUE_POLL_MS));
            if (!active) return;
            // o bilhete dura 2 min: renova antes de acabar
            if (Date.now() - ticketAt > 90_000) {
              client.auth.token = await getGameTicket();
              ticketAt = Date.now();
            }
          }
        }
        setQueue(null);
        let snappedToSpawn = false;

        if (!active) {
          joinedRoom.leave();
          return;
        }

        roomRef.current = joinedRoom;
        preloadVoices();
        // na partida toca o suspense (a música do menu fica em pausa até sair)
        enterGameMusic(audio());
        setJoinedRoomId(joinedRoom.roomId);
        if (roomCode) syncBrowserRoomUrl(roomCode, joinedRoom.roomId, wantedMap);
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
            if (hit.kind === "car") {
              const msg = hit.eliminated ? "Atropelado! Estás fora." : "Atropelado! -1 vida";
              showToast(msg);
              pushFeed({ kind: "system", text: msg });
            } else if (hit.eliminated) {
              showToast("Estás fora!");
              pushFeed({ kind: "system", text: "Foste eliminado desta ronda." });
            } else if (hit.lifeLost) {
              showToast("Perdeste uma vida!");
              pushFeed({ kind: "system", text: "Perdeste 1 vida." });
            }
          } else if (hit.eliminated && hit.targetId) {
            const targetName = metaRef.current[hit.targetId]?.name;
            if (targetName) pushFeed({ kind: "system", text: `${targetName} foi eliminado!` });
          }
          // o povo reage: "WOOOO" num KO (e a frase gravada), "OOOH" numa pancada grande
          if (hit.lifeLost && hit.kind !== "car") {
            playCrowd("wooo", hit.attackerId === me || hit.targetId === me ? 1 : 0.6);
            void playVoice(hit.eliminated ? "eliminado" : "ko");
          } else if (!hit.blocked && (hit.kind === "throw" || hit.damage >= 25)) {
            playCrowd("ooh", 0.6);
          }
          if (hit.attackerId === me && hit.weaponBroke && hit.weapon) showToast(`A tua ${ITEMS[hit.weapon].label.toLowerCase()} partiu-se!`);
          if (hit.targetId === me && hit.shieldBroke) showToast("O teu escudo partiu-se!");
          // "MOROTE!" nas projecções de jiu-jitsu + voo parabólico da vítima
          if (hit.kind === "throw" && !hit.blocked) {
            const attackerPos =
              hit.attackerId === me ? localStateRef.current : remoteRefs.current.get(hit.attackerId)?.current;
            const ax = attackerPos?.x ?? hit.x;
            const az = attackerPos?.z ?? hit.z;
            const d = Math.hypot(hit.x - ax, hit.z - az);
            const sx = d > 0.01 ? ax + ((hit.x - ax) / d) * 0.55 : hit.x;
            const sz = d > 0.01 ? az + ((hit.z - az) / d) * 0.55 : hit.z;
            startMoroteThrow({
              attackerId: hit.attackerId,
              targetId: hit.targetId,
              startX: sx,
              startZ: sz,
              endX: hit.x,
              endZ: hit.z,
              involvesLocal: hit.attackerId === me || hit.targetId === me,
            });
            addPow(hit.x, hit.z, "MOROTE!");
            if (hit.attackerId === me) {
              const victim = metaRef.current[hit.targetId]?.name;
              const msg = victim ? `MOROTE! Projectaste ${victim}!` : "MOROTE aplicado!";
              showToast(msg);
              pushFeed({ kind: "system", text: msg });
            } else if (hit.targetId === me) {
              const attacker = metaRef.current[hit.attackerId]?.name;
              const msg = attacker ? `Levaste um MOROTE de ${attacker}!` : "Levaste um MOROTE!";
              showToast(msg);
              pushFeed({ kind: "system", text: msg });
            }
          } else if (!hit.blocked && (hit.kind === "projectile" || HIT_STRENGTH[hit.kind] >= 0.7 || hit.weapon)) {
            // "POW!" nos golpes fortes e nos objectos atirados que acertam
            addPow(hit.x, hit.z);
          } else if (hit.blocked && hit.kind === "projectile") addPow(hit.x, hit.z, "BLOCK!");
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
          if (w.playerId === joinedRoom?.sessionId) {
            const msg = WATER_TEXT[w.kind](w.stored);
            showToast(msg);
            pushFeed({ kind: "system", text: msg });
          } else if (w.targetId === joinedRoom?.sessionId) {
            showToast("Um colega deu-te água: +1 vida");
            pushFeed({ kind: "system", text: "Um colega deu-te água: +1 vida" });
          }
        });
        joinedRoom.onMessage(MSG.chat, (raw: unknown) => {
          const parsed = ChatMessageSchema.safeParse(raw);
          if (!active || !parsed.success) return;
          const m = parsed.data;
          pushFeed({
            id: m.id,
            kind: m.channel,
            sender: m.senderName,
            team: m.team,
            text: m.text,
            ts: m.ts,
          });
        });
        joinedRoom.onMessage(MSG.matchEnded, (m: MatchEndedMessage) => {
          if (!active) return;
          setOverlay({ kind: "ended", msg: m, myTeam: localStateRef.current.team, myId: joinedRoom!.sessionId, myUid });
          {
            const line = m.scores?.find((l) => l.id === joinedRoom!.sessionId);
            if (line && m.winner !== "draw") {
              const won =
                m.winner === "player"
                  ? m.winnerId === line.id
                  : m.winner === "crew"
                    ? !!line.crewId && m.winnerCrewId === line.crewId
                    : m.winner === line.team;
              void playVoice(won ? "vitoria" : "derrota", 1, true);
            }
          }
          // depois da 2.ª partida, pede a avaliação (por cima do ecrã de fim, um pouco depois)
          if (countMatchAndShouldAsk()) setTimeout(() => active && setFeedbackOpen(true), 2500);
        });
        joinedRoom.onLeave((code: number) => {
          if (!active) return;
          // saída normal depois do fim da partida: o ecrã de fim já está aberto
          setOverlay((cur) => (cur?.kind === "ended" ? cur : { kind: "disconnected" }));
          console.info("[maka] saiu da sala, código", code, code === 4001 ? "(a mesma conta entrou noutro separador)" : "");
        });

        joinedRoom.onMessage(MSG.notice, (n: NoticeMessage) => {
          if (active) {
            showToast(n.text);
            pushFeed({ kind: "system", text: n.text });
          }
        });

        joinedRoom.onMessage(MSG.shot, (raw: unknown) => {
          const m = ShotMessageSchema.safeParse(raw);
          if (!active || !m.success) return;
          const s = m.data;
          addShot({ x0: s.x0, z0: s.z0, x1: s.x1, z1: s.z1 });
          const me = localStateRef.current;
          const dist = Math.hypot(s.x0 - me.x, s.z0 - me.z);
          playGunshot(s.weapon, Math.max(0.15, 1 - dist / 40));
          // tiros por perto: o povo grita (e às vezes alguém comenta)
          if (dist < 25) {
            playCrowd("panic", 0.5);
            if (Math.random() < 0.12) void playVoice("tiro", 0.8);
          }
          if (s.targetId && !s.blocked) {
            addPow(s.x1, s.z1, "POW!");
            const slen = Math.hypot(s.x1 - s.x0, s.z1 - s.z0) || 1;
            addBlood({
              x: s.x1,
              y: 1.0,
              z: s.z1,
              dx: (s.x1 - s.x0) / slen,
              dz: (s.z1 - s.z0) / slen,
              intensity: 1.35,
              puddle: true,
            });
          } else if (s.blocked) addPow(s.x1, s.z1, "TANG!");
          if (s.shooterId === joinedRoom!.sessionId && s.ammo === 0) showToast("Sem balas: Q para a atirar");
        });

        joinedRoom.onMessage(MSG.item, (raw: unknown) => {
          const m = ItemEventSchema.safeParse(raw);
          if (!active || !m.success || m.data.playerId !== joinedRoom!.sessionId) return;
          const e = m.data;
          if (e.type === "pick_up" && e.kind) {
            const msg = `Apanhaste: ${ITEMS[e.kind].label}${e.slot === "carried" ? " (guardado)" : ""}`;
            showToast(msg);
            pushFeed({ kind: "system", text: msg });
          } else if (e.type === "drop_item" && e.kind) {
            const msg = `Largaste: ${ITEMS[e.kind].label}${e.count && e.count > 1 ? ` x${e.count}` : ""}`;
            showToast(msg);
            pushFeed({ kind: "system", text: msg });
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
            registerPoliceArrival({ x: msg.x ?? 0, z: msg.z ?? 0, count: msg.count ?? 2 });
            const txt = msg.wantedId === myId ? "MAKA A 100%! A POLÍCIA CHEGOU e ÉS O PROCURADO!" : "MAKA A 100%! A polícia chegou!";
            void playVoice("policia", 1, true);
            showToast(txt);
            pushFeed({ kind: "system", text: txt });
          } else if (msg.type === "hold" && msg.targetId) {
            const id = msg.targetId;
            setHeldIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
            setTimeout(() => setHeldIds((ids) => ids.filter((x) => x !== id)), ARREST_MS + 600);
            if (id === myId) showToast("A polícia está a algemar-te! Os colegas podem soltar-te.");
          } else if (msg.type === "arrest") {
            if (msg.targetId === myId) setJailUntil(msg.jailMs ? Date.now() + msg.jailMs : null);
            const txt =
              msg.targetId === myId
                ? msg.jailMs
                  ? `Foste preso! Voltas daqui a ${Math.round(msg.jailMs / 1000)} s`
                  : "Foste preso!"
                : `${nameOf(msg.targetId)} foi preso`;
            void playVoice("preso");
            showToast(txt);
            pushFeed({ kind: "system", text: txt });
          } else if (msg.type === "ko") {
            const txt = msg.attackerId === myId ? `Derrubaste um polícia! +${XP_POLICE_KO} XP` : "Um polícia foi ao chão!";
            showToast(txt);
            pushFeed({ kind: "system", text: txt });
          } else if (msg.type === "reinforce") {
            playSiren(1.5, 0.6);
            showToast("Chegou reforço da polícia");
            pushFeed({ kind: "system", text: "Chegou reforço da polícia" });
          } else if (msg.type === "escalate") {
            // o alvoroço subiu: SIC (alguns armados) e depois militares (todos armados)
            playSiren(msg.tier === 3 ? 4 : 2.5);
            void playVoice(msg.tier === 3 ? "militares" : "sic", 1, true);
            setPoliceAlertAt(Date.now());
            const txt =
              msg.tier === 3
                ? "MILITARES NA RUA! Vêm todos armados. Esconde-te!"
                : "Chegou a SIC! Alguns vêm armados com a 38.";
            showToast(txt);
            pushFeed({ kind: "system", text: txt });
          } else if (msg.type === "release" && msg.freed?.includes(myId)) {
            setJailUntil(null);
            showToast("Saíste da esquadra: voltaste ao jogo!");
          } else if (msg.type === "rescue" && msg.freed?.length) {
            const me = msg.freed.includes(myId);
            if (me) setJailUntil(null);
            playCrowd("wooo", 0.8);
            void playVoice("resgate", 1, true);
            const txt = me
              ? `${nameOf(msg.attackerId)} derrubou o polícia e soltou-te! Voltaste ao jogo`
              : msg.attackerId === myId
                ? `Soltaste ${msg.freed.map(nameOf).join(", ")}!`
                : `${nameOf(msg.attackerId)} soltou ${msg.freed.map(nameOf).join(", ")}`;
            showToast(txt);
            pushFeed({ kind: "system", text: txt });
          } else if (msg.type === "leave") {
            clearPoliceArrival();
            showToast("A polícia foi-se embora");
            pushFeed({ kind: "system", text: "A polícia foi-se embora" });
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
          if (typeof state.roomCode === "string" && state.roomCode) {
            setShownCode((c) => (c === state.roomCode ? c : (state.roomCode as string)));
            const resolvedMap: MapId = isMapId(state.mapId as string)
              ? (state.mapId as MapId)
              : isMapId(mapRef.current.id)
                ? mapRef.current.id
                : wantedMap;
            syncBrowserRoomUrl(state.roomCode, joinedRoom!.roomId, resolvedMap, (state.mode as GameMode) ?? matchModeRef.current);
          }
          // armas no chão (vêm do servidor)
          const drops = entriesOf<WeaponDropState>(state.weapons).map(([id, w]) => ({ id, kind: w.kind, x: w.x, z: w.z }));
          const prevDrops = weaponDropsRef.current;
          if (
            drops.length !== prevDrops.length ||
            drops.some((d, i) => {
              const prev = prevDrops[i];
              return (
                !prev ||
                d.id !== prev.id ||
                d.kind !== prev.kind ||
                Math.abs(d.x - prev.x) > 0.01 ||
                Math.abs(d.z - prev.z) > 0.01
              );
            })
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
            const mode = (state.mode as GameMode) ?? "team";
            const phase = (state.phase as MatchInfo["phase"]) ?? "playing";
            const info: MatchInfo = {
              mode,
              phase,
              countdownS: Math.ceil(((state.countdownMs as number) ?? 0) / 1000),
              teamSize: (state.teamSize as number) ?? 0,
              counts,
              infiniteLives: state.infiniteLives !== false,
              crews:
                mode === "crews" && phase === "waiting"
                  ? crewsLobbyStatus(plain.filter((p) => !p.bot && !p.npc && !p.police)).crews.map((c) => ({
                      ...c,
                      color: crewColor(c.crewId),
                    }))
                  : [],
            };
            modeRef.current = info.mode;
            matchPhaseRef.current = info.phase;
            matchCountdownRef.current = info.countdownS;
            setMatch((prev) => (JSON.stringify(prev) === JSON.stringify(info) ? prev : info));
            const sc: ScoreInfo = {
              mine: plain.find((p) => p.id === joinedRoom?.sessionId)?.kos ?? 0,
              streak: plain.find((p) => p.id === joinedRoom?.sessionId)?.streak ?? 0,
              level: plain.find((p) => p.id === joinedRoom?.sessionId)?.level ?? 1,
              red: plain.filter((p) => p.team === "red").reduce((n, p) => n + p.kos, 0),
              blue: plain.filter((p) => p.team === "blue").reduce((n, p) => n + p.kos, 0),
              top:
                info.mode === "squads"
                  ? squadTop(plain.filter((p) => !p.police && !p.npc))
                  : plain
                      .filter((p) => !p.police && !p.npc)
                      .sort((a, b) => b.kos - a.kos || a.downs - b.downs)
                      .slice(0, 3)
                      .map((p) => ({ name: p.name, kos: p.kos, color: colorOf(info.mode, p) })),
            };
            // a aura acende-se aos 3 KOs seguidos (e fica mais forte aos 5)
            if (sc.streak > auraStreakRef.current && (sc.streak === 3 || sc.streak === 5)) {
              showToast(sc.streak >= 5 ? "AURA MÁXIMA! 5 KOs seguidos · +20% de dano" : "AURA! 3 KOs seguidos · +10% de dano");
              void playVoice("aura", 1, true);
            }
            auraStreakRef.current = sc.streak;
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
                policeTier: p.policeTier,
                out: p.out,
                npc: p.npc,
                npcRole: p.npcRole,
                crewId: p.crewId,
                crewName: p.crewName,
              };
            metaRef.current = meta;
            setPlayerMeta((prev) => (JSON.stringify(prev) === JSON.stringify(meta) ? prev : meta));
            const pol = {
              active: !!state.policeActive,
              wantedId: (state.wantedId as string) ?? "",
              count: plain.filter((p) => p.police && !p.out).length,
              tier: typeof state.policeTier === "number" ? state.policeTier : 0,
            };
            setPolice((prev) => (JSON.stringify(prev) === JSON.stringify(pol) ? prev : pol));
            const nextRoster: HudRosterEntry[] = plain
              .filter((p) => !p.police && !p.npc)
              .sort((a, b) => b.kos - a.kos || a.name.localeCompare(b.name))
              .map((p) => ({
                id: p.id,
                name: p.name,
                team: p.team,
                kos: p.kos,
                bot: p.bot,
                isMe: p.id === joinedRoom?.sessionId,
              }));
            setRoster((prev) => (JSON.stringify(prev) === JSON.stringify(nextRoster) ? prev : nextRoster));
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
        // grupo contra grupo sem grupo activo: não é falta de servidor, é preciso escolher um grupo
        if (String((err as { message?: unknown })?.message ?? err).includes(CREW_REQUIRED_ERROR)) {
          setNeedCrew(true);
          return;
        }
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
      // fora da partida a música continua (menus), sem as regras do jogo
      leaveGameMusic();
      if (pingInterval) clearInterval(pingInterval);
      if (demoTimerInterval) clearInterval(demoTimerInterval);
      joinedRoom?.leave();
      roomRef.current = null;
      projectileStore.clear();
      pendingInputs.current.clear();
      interpBuffer.current.clear();
    };
  }, [roomCode, joinRoomId, wantedMap, askedMap, showToast, predictStep]);

  // Loop fixo de inputs a 20 Hz (50 ms) + interpolação de jogadores remotos
  useEffect(() => {
    /** para onde vão os socos, os tiros e os arremessos: em 1ª/2ª pessoa, para onde a câmara olha */
    const aimHeading = () => (cameraModeRef.current !== "iso" ? cameraYawRef.current : localStateRef.current.dir);
    const interval = setInterval(() => {
      let dx = joystickVec.current.x;
      let dz = joystickVec.current.z;

      // carregadas agora ou tocadas desde o último tick
      const keys = new Set([...keysPressed.current, ...keysTapped.current]);
      keysTapped.current.clear();
      const behind = cameraModeRef.current !== "iso";
      if (keys.has("w") || keys.has("arrowup")) dz -= 1;
      if (keys.has("s") || keys.has("arrowdown")) dz += 1;
      if (keys.has("a")) dx -= 1;
      if (keys.has("d")) dx += 1;
      // setas ←/→: em 1ª/2ª pessoa rodam a câmara; na vista de cima andam
      const turn = (keys.has("arrowleft") ? 1 : 0) - (keys.has("arrowright") ? 1 : 0);
      if (behind && turn !== 0) {
        cameraYawRef.current = wrapAngle(cameraYawRef.current + turn * CAMERA_TURN_RATE * TICK_DT);
        lastLookAt.current = performance.now();
      } else {
        dx -= keys.has("arrowleft") ? 1 : 0;
        dx += keys.has("arrowright") ? 1 : 0;
      }

      // Em 1ª e 2ª pessoa, o movimento é relativo à câmara (W = para onde a câmara olha, A/D = de lado).
      // A câmara já não segue a direcção do boneco (isso fazia andar à roda): roda-se com o rato, as setas ou
      // arrastando o dedo; só se alinha devagar atrás do boneco quando se anda para a frente.
      let moveDx = dx;
      let moveDz = dz;
      if (behind && (dx !== 0 || dz !== 0)) {
        const yaw = cameraYawRef.current;
        const sin = Math.sin(yaw);
        const cos = Math.cos(yaw);
        moveDx = -dz * sin - dx * cos;
        moveDz = -dz * cos + dx * sin;
        // a andar para a frente (até 70° de lado) e sem mexer na câmara há 1 s: a câmara vem devagar para trás
        if (dz < 0 && performance.now() - lastLookAt.current > 1000) {
          const diff = wrapAngle(Math.atan2(moveDx, moveDz) - yaw);
          if (Math.abs(diff) < 1.22) cameraYawRef.current = wrapAngle(yaw + diff * Math.min(1, CAMERA_FOLLOW_RATE * TICK_DT));
        }
      }

      const move = normalizeMove(moveDx, moveDz);
      // direcção de mira: largar W e D quase juntos não perde a diagonal
      const tracker = aimTrackerRef.current;
      const before = tracker.dir;
      const aimDir = trackAim(tracker, move.x, move.z, performance.now());
      if (move.x === 0 && move.z === 0) {
        if (aimDir !== before) localStateRef.current.dir = aimDir;
        else tracker.dir = localStateRef.current.dir;
      }
      let grabDx = move.x;
      let grabDz = move.z;
      if (grabQueued.current) {
        let bestDist = 2.4;
        let bestTarget: AimCandidate | null = null;
        for (const e of aimEnemies()) {
          const r = remoteRefs.current.get(e.id)?.current;
          if (r && (r.anim === "down" || r.anim === "out")) continue;
          const d = Math.hypot(e.x - localStateRef.current.x, e.z - localStateRef.current.z);
          if (d > 0.05 && d <= bestDist) {
            bestDist = d;
            bestTarget = e;
          }
        }
        if (bestTarget) {
          const ex = bestTarget.x - localStateRef.current.x;
          const ez = bestTarget.z - localStateRef.current.z;
          const len = Math.hypot(ex, ez) || 1;
          const nx = ex / len;
          const nz = ez / len;
          const faced = Math.atan2(nx, nz);
          localStateRef.current.dir = faced;
          tracker.dir = faced;
          if (grabDx === 0 && grabDz === 0) {
            grabDx = nx * 0.25;
            grabDz = nz * 0.25;
          }
        }
      }
      const input: InputMessage = {
        seq: ++seqRef.current,
        dx: grabDx,
        dz: grabDz,
        punch: punchQueued.current,
        grab: grabQueued.current,
        block: blockHeld.current,
        use: useQueued.current,
        swap: swapQueued.current,
        drop: dropQueued.current,
        fire: fireHeld.current,
        // a disparar: a direcção em que o jogador olha (guarda a diagonal)
        ...((punchQueued.current || fireHeld.current) && throwQueued.current === null ? { aimDir: aimHeading() } : {}),
        // atirar: só no tick em que o Q foi largado, com a carga e o atraso do que vemos dos outros
        ...(throwQueued.current !== null
          ? {
              throw: throwQueued.current,
              aimDir: aimHeading(),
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
          // parado em 1ª/2ª pessoa: o boneco vira-se para onde a câmara olha
          if (behind && !isMoving(move.x, move.z)) localStateRef.current.dir = cameraYawRef.current;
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

      // Arma próxima para apanhar (mais próxima dentro de WEAPON_PICKUP_RANGE)
      let nearWp: WeaponDrop | null = null;
      let bestWpDist = WEAPON_PICKUP_RANGE;
      for (const wp of weaponDropsRef.current) {
        const dist = Math.hypot(wp.x - localStateRef.current.x, wp.z - localStateRef.current.z);
        if (dist <= bestWpDist) {
          bestWpDist = dist;
          nearWp = wp;
        }
      }
      setNearWeaponId((prev) => (prev === (nearWp?.id ?? null) ? prev : (nearWp?.id ?? null)));

      // no modo demo apanha-se aqui; online quem decide é o servidor (o estado traz a arma na mão)
      if (statusRef.current === "demo") {
        const syncDemoInv = () => {
          const inv = demoInvRef.current;
          const active = inv.weapon || null;
          localStateRef.current.weapon = active;
          setEquippedWeapon((prev) => (prev === active ? prev : active));
          nextThrowItem.current = inv.weapon;
          if (!nextThrowItem.current) throwChargeStart.current = null;
          setInventory((prev) =>
            prev.weaponUses === inv.weaponUses &&
            prev.weaponCount === inv.weaponCount &&
            prev.pocket === inv.pocket &&
            prev.pocketUses === inv.pocketUses &&
            prev.pocketCount === inv.pocketCount
              ? prev
              : {
                  weaponUses: inv.weaponUses,
                  weaponCount: inv.weaponCount,
                  pocket: inv.pocket,
                  pocketUses: inv.pocketUses,
                  pocketCount: inv.pocketCount,
                },
          );
        };

        if (input.use && nearWp) {
          const dropped = pickUp(demoInvRef.current, nearWp.kind, freshUses(nearWp.kind));
          let nextDrops = weaponDropsRef.current.filter((w) => w.id !== nearWp!.id);
          if (dropped) {
            const loose: WeaponDrop[] = [];
            for (let i = 0; i < dropped.count; i++) {
              loose.push({
                id: `demo-loose-${++demoLooseSeqRef.current}`,
                kind: dropped.kind,
                x: localStateRef.current.x + i * 0.3,
                z: localStateRef.current.z,
              });
            }
            nextDrops = [...nextDrops, ...loose];
          }
          weaponDropsRef.current = nextDrops;
          setWeaponDrops(nextDrops);
          syncDemoInv();
          showToast(
            `Apanhaste: ${ITEMS[nearWp.kind].label}${demoInvRef.current.weapon === nearWp.kind ? "" : " (guardado)"}`,
          );
        }

        if (input.swap && (demoInvRef.current.weapon || demoInvRef.current.pocket)) {
          swapSlots(demoInvRef.current);
          syncDemoInv();
        }

        if (input.drop && demoInvRef.current.weapon) {
          const st = dropActive(demoInvRef.current);
          if (st) {
            const loose: WeaponDrop[] = [];
            for (let i = 0; i < st.count; i++) {
              loose.push({
                id: `demo-loose-${++demoLooseSeqRef.current}`,
                kind: st.kind,
                x: localStateRef.current.x + i * 0.3,
                z: localStateRef.current.z,
              });
            }
            const nextDrops = [...weaponDropsRef.current, ...loose];
            weaponDropsRef.current = nextDrops;
            setWeaponDrops(nextDrops);
            syncDemoInv();
            showToast(`Largaste: ${ITEMS[st.kind].label}`);
          }
        }
      }

      // Simulação local em Demo (inclui animação Morote no L) e Calor (Maka) & 5 Polícias
      if (statusRef.current === "demo") {
        const nowDemo = performance.now();
        if (input.grab) {
          demoGrabUntilRef.current = nowDemo + 700;
          localStateRef.current.actionId = (localStateRef.current.actionId ?? 0) + 1;
        }
        if (nowDemo < demoGrabUntilRef.current) {
          localStateRef.current.anim = "grab";
        }
        if (input.punch || input.grab) {
          heatRef.current = Math.min(HEAT_MAX, heatRef.current + HEAT_PER_HIT);
        } else if (!policeActiveRef.current) {
          heatRef.current = Math.max(0, heatRef.current - HEAT_DECAY_PER_S * TICK_DT);
        }
        setHeat(Math.round(heatRef.current));

        if (heatRef.current >= HEAT_MAX && !policeActiveRef.current) {
          policeActiveRef.current = true;
          const stopX = Math.max(-18, Math.min(18, localStateRef.current.x));
          const startCarX = stopX - 18;
          const carZ = 24.5;
          const total = 2;
          demoPoliceCarRef.current = {
            phase: "driving",
            x: startCarX,
            z: carZ,
            stopX,
            dir: Math.PI / 2,
            startedAt: nowDemo,
            spawned: 0,
            total,
          };
          vehicleStore.sync([
            [
              "demo-police-car",
              { id: "demo-police-car", kind: "police", x: startCarX, z: carZ, dir: Math.PI / 2, speed: 14, horn: true },
            ],
          ]);
          setVehicleIds(vehicleStore.ids());
          playSiren(2.0, 0.7);
          showToast("MAKA NO MÁXIMO! A polícia chegou de carro!");
        }

        if (policeActiveRef.current) {
          const dCar = demoPoliceCarRef.current;
          if (dCar) {
            if (dCar.phase === "driving") {
              dCar.x += 16 * TICK_DT;
              if (dCar.x >= dCar.stopX) {
                dCar.x = dCar.stopX;
                dCar.phase = "unloading";
                dCar.startedAt = nowDemo;
                registerPoliceArrival({ x: dCar.stopX, z: dCar.z, dir: dCar.dir, count: dCar.total });
                vehicleStore.sync([
                  [
                    "demo-police-car",
                    { id: "demo-police-car", kind: "police", x: dCar.stopX, z: dCar.z, dir: dCar.dir, speed: 0, horn: false },
                  ],
                ]);
              } else {
                vehicleStore.sync([
                  [
                    "demo-police-car",
                    { id: "demo-police-car", kind: "police", x: dCar.x, z: dCar.z, dir: dCar.dir, speed: 14, horn: false },
                  ],
                ]);
              }
            } else if (dCar.phase === "unloading") {
              const shouldSpawn = Math.min(dCar.total, Math.floor((nowDemo - dCar.startedAt) / 220) + 1);
              if (shouldSpawn > dCar.spawned) {
                const spawnedRows: Array<[string, PoliceState]> = [];
                for (const id of policeStore.ids()) {
                  const cur = policeStore.data(id);
                  if (cur) spawnedRows.push([id, cur]);
                }
                while (dCar.spawned < shouldSpawn) {
                  dCar.spawned += 1;
                  const side = dCar.spawned % 2 === 0 ? 1.4 : -1.4;
                  const pid = `policia-${dCar.spawned}`;
                  spawnedRows.push([
                    pid,
                    { id: pid, x: dCar.stopX + side * 0.4, z: dCar.z - 1.5, dir: Math.PI, anim: "run" },
                  ]);
                }
                policeStore.sync(spawnedRows);
                setPoliceIds(policeStore.ids());
                if (dCar.spawned >= dCar.total) dCar.phase = "done";
              }
            }
          }
          let demoMoroteTargetId: string | null = null;
          let demoPunchTargetId: string | null = null;
          if (input.grab) {
            let bestDist = 2.4;
            for (const pid of policeStore.ids()) {
              const p = policeStore.data(pid);
              if (!p) continue;
              const d = Math.hypot(p.x - localStateRef.current.x, p.z - localStateRef.current.z);
              if (d <= bestDist) {
                bestDist = d;
                demoMoroteTargetId = pid;
              }
            }
          } else if (input.punch) {
            let bestDist = 1.5;
            for (const pid of policeStore.ids()) {
              const p = policeStore.data(pid);
              if (!p) continue;
              const d = Math.hypot(p.x - localStateRef.current.x, p.z - localStateRef.current.z);
              if (d <= bestDist) {
                bestDist = d;
                demoPunchTargetId = pid;
              }
            }
          }

          const updated: Array<[string, PoliceState]> = [];
          for (const pid of policeStore.ids()) {
            const p = policeStore.data(pid);
            if (!p) continue;
            if (pid === demoMoroteTargetId) {
              const ex = p.x - localStateRef.current.x;
              const ez = p.z - localStateRef.current.z;
              const len = Math.hypot(ex, ez) || 1;
              const nx = ex / len;
              const nz = ez / len;
              localStateRef.current.dir = Math.atan2(nx, nz);
              const landed = stepMovement({ x: p.x, z: p.z }, nx, nz, {
                dt: 0.4,
                speed: 6.5,
                obstacles: mapRef.current.obstacles,
                bounds: mapRef.current.bounds,
              });
              startMoroteThrow({
                attackerId: "local-demo",
                targetId: pid,
                startX: p.x,
                startZ: p.z,
                endX: landed.x,
                endZ: landed.z,
                involvesLocal: true,
              });
              addPow(landed.x, landed.z, "MOROTE!");
              updated.push([pid, { ...p, x: landed.x, z: landed.z, dir: Math.atan2(-nx, -nz), anim: "punch_r" }]);
              continue;
            }
            if (pid === demoPunchTargetId) {
              const ex = p.x - localStateRef.current.x;
              const ez = p.z - localStateRef.current.z;
              const len = Math.hypot(ex, ez) || 1;
              addBlood({ x: p.x, y: 1.0, z: p.z, dx: ex / len, dz: ez / len, intensity: 1.1, puddle: true });
              addPow(p.x, p.z);
            }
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
        cameraTargetRef.current.dir = localStateRef.current.dir;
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
          cameraTargetRef.current.dir = r.dir;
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

  const nearWeaponDrop = nearWeaponId ? weaponDrops.find((w) => w.id === nearWeaponId) : null;
  const nearWeaponLabel = nearWeaponDrop ? ITEMS[nearWeaponDrop.kind].label : null;
  const decodedLook = useMemo(() => decodeLook(myLook), [myLook]);
  const hudPortrait = storedPortrait ?? (decodedLook ? matchAvatarPreset(decodedLook)?.portrait ?? null : null);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-candongueiro-navy select-none">
      <GameHud
        playerName={playerName}
        team={team}
        portrait={hudPortrait}
        level={score.level}
        mapId={mapId}
        roomCode={shownCode}
        onInvite={shownCode ? () => setInviteOpen(true) : undefined}
        timeLeftMs={timeLeftMs}
        playerCount={playerCount}
        hp={hp}
        lives={lives}
        infiniteLives={match.infiniteLives}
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
        hasWater={hasWater}
        nearWeaponLabel={nearWeaponLabel}
        nearZungueira={nearZungId !== null}
        pingMs={pingMs}
        status={status}
        score={score}
        match={match}
        roster={roster}
        quality={quality}
        onToggleQuality={toggleQuality}
        musicOn={musicOn}
        onToggleMusic={toggleMusic}
        onToggleLegend={() => setShowLegend((v) => !v)}
        cameraMode={cameraMode}
        onCycleCamera={cycleCameraMode}
        showMiniMap={showMiniMap}
        onToggleMiniMap={() => setShowMiniMap((v) => !v)}
        onSwap={triggerSwap}
        onDrop={triggerDrop}
        onUse={triggerUse}
        onOrder={match.mode === "squads" ? sendOrder : undefined}
        isTouch={touch}
      />

      <GameChat
        entries={chatEntries}
        open={chatOpen}
        onOpenChange={setChatOpen}
        onSend={sendChat}
        teamChatEnabled={match.mode !== "ffa"}
        isTouch={touch}
        onFocusChange={handleChatFocus}
      />

      {inviteOpen && (
        <InviteSheet
          roomCode={shownCode}
          roomId={joinedRoomId || undefined}
          mode={match.mode}
          mapId={mapId}
          onClose={() => setInviteOpen(false)}
        />
      )}

      <Canvas
        dpr={dpr}
        camera={{ fov: 48, near: 0.5, far: 110, position: [0, 12, 14] }}
        gl={{
          antialias: !cheapGfx,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.02,
        }}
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
        ) : mapId === "talatona" ? (
          <>
            <color attach="background" args={[TALATONA_SKY]} />
            <fog attach="fog" args={[TALATONA_SKY, 34, 92]} />
          </>
        ) : (
          <>
            <color attach="background" args={[BAIRRO_SKY]} />
            <fog attach="fog" args={[BAIRRO_SKY, 30, 75]} />
          </>
        )}

        {/* os números só vão para o estado com o painel aberto (F2): senão eram 2 renders por segundo do jogo todo */}
        {IS_DEV && <DevPerfCollector onUpdate={showPerf ? setPerfStats : undefined} />}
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
          <IlhaScene targetRef={localStateRef} cheap={cheapGfx} />
        ) : mapId === "golf2" ? (
          <Golf2Scene ballRef={ballRef} cheap={cheapGfx} />
        ) : mapId === "talatona" ? (
          <TalatonaScene map={MAPS.talatona} targetRef={localStateRef} cheap={cheapGfx} />
        ) : (
          <BairroScene key={mapId} map={MAPS[mapId]} targetRef={localStateRef} cheap={cheapGfx} />
        )}
        <CameraRig targetRef={cameraTargetRef} bounds={MAPS[mapId].bounds} mode={cameraMode} cameraYawRef={cameraYawRef} />
        <WeaponPickups drops={weaponDrops} nearId={nearWeaponId} waiting={status === "online" && match.phase === "waiting"} />
        <Npcs
          ids={quality === "high" ? npcIds : npcIds.filter((id, i) => i % 2 === 0 || npcStore.data(id)?.kind === "zungueira")}
          store={npcStore}
          nearZungueiraId={nearZungId}
        />
        <Vehicles ids={vehicleIds} store={vehicleStore} cheap={cheapGfx} />
        <PoliceSquad ids={policeIds} store={policeStore} />
        <DamageNumbers />
        <ThrownItems />
        <PowBursts />
        <MoroteSlamRings />
        <BloodFx />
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
          crew={
            playerMeta[mySessionId]?.crewName
              ? { name: playerMeta[mySessionId]!.crewName, color: crewColor(playerMeta[mySessionId]!.crewId) }
              : null
          }
          wanted={!!mySessionId && police.wantedId === mySessionId}
          held={heldIds.includes(mySessionId)}
          weapon={equippedWeapon || null}
          backItem={inventory.pocket || null}
          hideBody={cameraMode === "first"}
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
              crew={meta?.crewName ? { name: meta.crewName, color: crewColor(meta.crewId) } : null}
              police={!!meta?.police}
              policeTier={meta?.policeTier ?? 0}
              civilian={meta?.npc ? { role: meta.npcRole } : null}
              wanted={police.wantedId === id}
              held={heldIds.includes(id)}
            />
          );
        })}
      </Canvas>

      {IS_DEV && showPerf && <DevPerfOverlay stats={perfStats} />}

      <MiniMap
        map={MAPS[mapId]}
        localRef={localStateRef}
        remoteRefs={remoteRefs}
        metaRef={metaRef}
        policeStore={policeStore}
        vehicleStore={vehicleStore}
        npcStore={npcStore}
        weaponDropsRef={weaponDropsRef}
        cameraMode={cameraMode}
        myTeam={team}
        visible={showMiniMap && !overlay}
        onClose={() => setShowMiniMap(false)}
      />

      {/* avisos curtos no centro (água, atropelamento, golpes) */}
      {toast && (
        <div className="pointer-events-none absolute left-1/2 top-24 z-20 -translate-x-1/2 rounded-xl border-2 border-accent-yellow bg-[#051024]/92 px-4 py-2 text-sm font-extrabold text-candongueiro-white shadow-lg backdrop-blur-xs">
          {toast}
        </div>
      )}

      {showLegend && !overlay && <ControlsLegend onClose={() => setShowLegend(false)} />}
      {isOut && !overlay && <OutBanner arrested={arrested} watching={watching} backAt={arrested ? jailUntil : null} />}
      {policeAlertAt > 0 && <PoliceAlert key={policeAlertAt} startedAt={policeAlertAt} />}
      {status === "demo" && <DemoBanner />}
      <MatchOverlay overlay={overlay} />
      {status === "online" && match.mode === "crews" && match.phase === "waiting" && (
        <CrewsLobbyBanner crews={match.crews} countdownS={match.countdownS} />
      )}
      {needCrew && <CrewRequired />}
      {queue && <ServerQueue status={queue} />}
      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />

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
        nearWeaponLabel={nearWeaponLabel}
        useHighlighted={nearZungId !== null || nearWeaponId !== null || hasWater}
        onLook={cameraMode !== "iso" ? handleLook : undefined}
      />
    </div>
  );
}
