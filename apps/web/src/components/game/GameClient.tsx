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
  MSG,
  PLAYER_SPEED,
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
} from "@maka/shared";
import { Client, type Room } from "@colyseus/sdk";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CameraRig } from "@/components/game/CameraRig";
import { DevPerfCollector, DevPerfOverlay, type PerfStats } from "@/components/game/DevPerf";
import { FilaDaAguaScene } from "@/components/game/FilaDaAguaScene";
import { BAIRRO_SKY, BairroScene } from "@/components/game/bairro/BairroScene";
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
import { onHit } from "@/lib/fx";
import { QualityMonitor, storeQuality, storedQuality, type Quality } from "@/components/game/QualityMonitor";
import {
  PlayerCharacter,
  type CharacterVisualState,
} from "@/components/game/PlayerCharacter";
import { PendingInputQueue, RemoteInterpolationBuffer } from "@/lib/netcode";
import { ensureGuest, getGameTicket } from "@/lib/api";
import { colyseusUrl } from "@/lib/serverUrls";
import { generateRoomCode, getStoredSession } from "@/lib/playerSession";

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
    actionId: p.actionId,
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
  kick: 0.75,
  throw: 0.9,
  car: 1,
};
const LEGEND_MS = 30_000;

export default function GameClient() {
  const searchParams = useSearchParams();
  const roomCode = (searchParams.get("room") ?? generateRoomCode()).toUpperCase();
  const mapParam = searchParams.get("map");
  const wantedMap: MapId = (MAP_IDS as readonly string[]).includes(mapParam ?? "") ? (mapParam as MapId) : DEFAULT_MAP_ID;

  const [playerName, setPlayerName] = useState("Convidado");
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
  const [heat, setHeat] = useState(0);
  const [policeIds, setPoliceIds] = useState<string[]>([]);
  /** arma na mão de cada jogador remoto (só muda quando apanham ou partem uma) */
  const [remoteWeapons, setRemoteWeapons] = useState<Record<string, WeaponKind | "">>({});
  const [debugColliders, setDebugColliders] = useState(false);
  const [showLegend, setShowLegend] = useState(true);
  const [quality, setQuality] = useState<Quality>(() => storedQuality() ?? "high");
  /** escolhida à mão: o modo automático já não mexe */
  const [qualityChosen, setQualityChosen] = useState(() => storedQuality() !== null);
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
  const kickQueued = useRef(false);
  const grabQueued = useRef(false);
  const blockHeld = useRef(false);
  const useQueued = useRef(false);
  /** animação que o servidor deu ao jogador local (golpes, atordoado, no chão...) */
  const serverAnim = useRef<Anim>("idle");
  const seqRef = useRef(0);
  const roomRef = useRef<Room | null>(null);

  const remoteWeaponsRef = useRef<Record<string, WeaponKind | "">>({});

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
  const triggerKick = useCallback(() => {
    kickQueued.current = true;
  }, []);
  const triggerGrab = useCallback(() => {
    grabQueued.current = true;
  }, []);
  const triggerUse = useCallback(() => {
    useQueued.current = true;
  }, []);
  const setBlock = useCallback((down: boolean) => {
    blockHeld.current = down;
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

  // Controlos de teclado: WASD/setas para andar, J soco (carregar várias vezes = combo), K pontapé, L agarrar, Espaço guarda
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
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
      if (key === "j") triggerPunch();
      if (key === "k") triggerKick();
      if (key === "l") triggerGrab();
      if (key === "e") triggerUse();
      if (key === " ") {
        e.preventDefault();
        setBlock(true);
      }
    }

    function onKeyUp(e: KeyboardEvent) {
      const key = e.key.toLowerCase();
      keysPressed.current.delete(key);
      if (key === " ") setBlock(false);
    }

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [triggerPunch, triggerKick, triggerGrab, triggerUse, setBlock]);

  // Ligação Colyseus + fallback Demo Local
  useEffect(() => {
    let active = true;
    let joinedRoom: Room | null = null;
    let pingInterval: ReturnType<typeof setInterval> | null = null;
    let demoTimerInterval: ReturnType<typeof setInterval> | null = null;

    const session = getStoredSession();
    const finalTeam = session.team;

    async function connect() {
      try {
        // 1) sessão de convidado na api (cookie httpOnly)  2) bilhete curto para o Colyseus
        await ensureGuest(session.nickname);
        const client = new Client(colyseusUrl()) // endpoint HTTP: o matchmaking é por HTTP e o WebSocket deriva daqui;
        client.auth.token = await getGameTicket();
        joinedRoom = await client.joinOrCreate(ROOM_NAME, {
          team: finalTeam,
          roomCode,
          mapId: wantedMap,
        });
        let snappedToSpawn = false;

        if (!active) {
          joinedRoom.leave();
          return;
        }

        roomRef.current = joinedRoom;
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
          if (hit.attackerId === me && hit.weaponBroke) showToast(`A tua ${hit.weapon} partiu-se!`);
        });
        joinedRoom.onMessage(MSG.water, (w: WaterMessage) => {
          if (w.playerId === joinedRoom?.sessionId) showToast(WATER_TEXT[w.kind](w.stored));
          else if (w.targetId === joinedRoom?.sessionId) showToast("Um colega deu-te água: +1 vida");
        });
        joinedRoom.onMessage(MSG.matchEnded, (m: MatchEndedMessage) => {
          if (!active) return;
          setOverlay({ kind: "ended", msg: m, myTeam: localStateRef.current.team });
        });
        joinedRoom.onLeave((code: number) => {
          if (!active) return;
          // saída normal depois do fim da partida: o ecrã de fim já está aberto
          setOverlay((cur) => (cur?.kind === "ended" ? cur : { kind: "disconnected" }));
          console.info("[maka] saiu da sala, código", code);
        });

        joinedRoom.onMessage(MSG.pong, (payload: { t?: number }) => {
          if (typeof payload?.t === "number") {
            setPingMs(Math.max(1, Math.round(performance.now() - payload.t)));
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

          setPlayerCount(entries.length);
          const nextRemoteIds: string[] = [];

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
                setTeam(p.team);
                setPlayerName(p.name);
              }
              serverAnim.current = p.anim;
              localStateRef.current.actionId = p.actionId;
              setHp(p.hp);
              setLives(p.lives);
              setIsOut(p.out);
              setHasWater(p.water);
              const w = p.weapon || null;
              localStateRef.current.weapon = w;
              setEquippedWeapon((prev) => (prev === w ? prev : w));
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
              if ((remoteWeaponsRef.current[id] ?? "") !== p.weapon) {
                remoteWeaponsRef.current = { ...remoteWeaponsRef.current, [id]: p.weapon };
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
      pendingInputs.current.clear();
      interpBuffer.current.clear();
    };
  }, [roomCode, wantedMap, showToast, predictStep]);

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
      const input: InputMessage = {
        seq: ++seqRef.current,
        dx: move.x,
        dz: move.z,
        punch: punchQueued.current,
        kick: kickQueued.current,
        grab: grabQueued.current,
        block: blockHeld.current,
        use: useQueued.current,
      };
      useQueued.current = false;
      punchQueued.current = false;
      kickQueued.current = false;
      grabQueued.current = false;

      const currentlyInMud = terrainSpeedFactor(mapRef.current, localStateRef.current.x, localStateRef.current.z) < 0.99;
      setInMud((prev) => (prev === currentlyInMud ? prev : currentlyInMud));

      // Previsão local do movimento com a mesma simulação e a mesma regra de velocidade do servidor.
      // Golpes, atordoado e chão vêm do servidor; andar/parado é previsto aqui para não haver atraso.
      const sAnim = serverAnim.current;
      const factor = moveFactorForAnim(blockHeld.current && (sAnim === "idle" || sAnim === "walk") ? "block" : sAnim);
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
        if (input.punch || input.kick || input.grab) {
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
        roomCode={roomCode}
        timeLeftMs={timeLeftMs}
        playerCount={playerCount}
        hp={hp}
        lives={lives}
        heat={heat}
        policeActive={policeIds.length > 0}
        weapon={equippedWeapon}
        inMud={inMud}
        pingMs={pingMs}
        status={status}
      />

      <Canvas
        dpr={quality === "high" ? [1, 1.5] : 1}
        camera={{ fov: 48, near: 0.5, far: 110, position: [0, 12, 14] }}
        gl={{ antialias: false, powerPreference: "high-performance" }}
      >
        {mapId === "bairro" ? (
          <>
            <color attach="background" args={[BAIRRO_SKY]} />
            <fog attach="fog" args={[BAIRRO_SKY, 30, 75]} />
          </>
        ) : (
          <>
            <color attach="background" args={["#0EA5E9"]} />
            <fog attach="fog" args={["#0EA5E9", 28, 68]} />
          </>
        )}

        {IS_DEV && <DevPerfCollector onUpdate={setPerfStats} />}
        {quality === "high" && !qualityChosen && (
          <QualityMonitor
            onLow={() => {
              setQuality("low");
              showToast("O jogo estava lento: passei para qualidade baixa");
            }}
          />
        )}

        {mapId === "bairro" ? <BairroScene map={MAPS.bairro} targetRef={localStateRef} /> : <FilaDaAguaScene />}
        <CameraRig targetRef={localStateRef} bounds={MAPS[mapId].bounds} />
        <WeaponPickups drops={weaponDrops} nearId={nearWeaponId} />
        <Npcs
          ids={quality === "high" ? npcIds : npcIds.filter((id, i) => i % 2 === 0 || npcStore.data(id)?.kind === "zungueira")}
          store={npcStore}
          nearZungueiraId={nearZungId}
        />
        <Vehicles ids={vehicleIds} store={vehicleStore} />
        <PoliceSquad ids={policeIds} store={policeStore} />
        <DamageNumbers />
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
          stateRef={localStateRef}
          initialState={localStateRef.current}
          weapon={equippedWeapon}
        />

        {/* Outros jogadores (interpolados a 100 ms) */}
        {remoteIds.map((id) => {
          const ref = remoteRefs.current.get(id);
          const initial = remoteInitials.current.get(id);
          if (!ref || !initial) return null;
          return (
            <PlayerCharacter key={id} stateRef={ref} initialState={initial} weapon={remoteWeapons[id] || null} />
          );
        })}
      </Canvas>

      {IS_DEV && <DevPerfOverlay stats={perfStats} />}

      {/* avisos curtos (água, atropelamento) e garrafa na mão */}
      {toast && (
        <div className="pointer-events-none absolute left-1/2 top-20 z-20 -translate-x-1/2 rounded-xl border-2 border-accent-yellow bg-candongueiro-navy/90 px-4 py-2 text-sm font-extrabold text-candongueiro-white shadow-lg">
          {toast}
        </div>
      )}
      {nearWeaponId && (
        <div className="pointer-events-none absolute left-3 top-24 z-20 rounded-lg border border-amber-300/60 bg-amber-950/85 px-2.5 py-1 text-xs font-extrabold uppercase tracking-wider text-amber-200">
          Arma no chão · E para apanhar
        </div>
      )}
      {hasWater && (
        <div className="pointer-events-none absolute left-3 top-16 z-20 rounded-lg border border-sky-300/60 bg-sky-950/85 px-2.5 py-1 text-xs font-extrabold uppercase tracking-wider text-sky-200">
          Garrafa de água · E para dar ou beber
        </div>
      )}

      {showLegend && !overlay && <ControlsLegend onClose={() => setShowLegend(false)} />}
      {isOut && !overlay && <OutBanner />}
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
        onKick={triggerKick}
        onGrab={triggerGrab}
        onBlock={setBlock}
        onUse={triggerUse}
        useHighlighted={nearZungId !== null || nearWeaponId !== null || hasWater}
      />
    </div>
  );
}
