/**
 * Efeitos do combate, partilhados entre o GameClient (que recebe MSG.hit) e os componentes 3D (que os desenham
 * no useFrame): clarão branco no alvo, hit-stop, tremor da câmara, números de dano e sons sintetizados
 * (WebAudio, sem ficheiros para descarregar).
 */
import { duckMusic } from "./music";

export interface DamageNumber {
  id: number;
  x: number;
  z: number;
  text: string;
  color: string;
  /** performance.now() em que apareceu */
  t0: number;
}

const FLASH_MS = 80;
const HIT_STOP_MS = 60;
const DAMAGE_NUMBER_MS = 900;

export const fx = {
  /** id do jogador → até quando fica branco */
  flashUntil: new Map<string, number>(),
  /** congela as animações de quem bate e de quem leva até este instante */
  hitStop: new Map<string, number>(),
  /** intensidade do tremor da câmara (metros), decai sozinho */
  shake: 0,
  numbers: [] as DamageNumber[],
  /** "POW!" de desenho animado com estrelas, onde um objecto ou um golpe forte acertou */
  pows: [] as Pow[],
  /** cacos de garrafa no chão (somem devagar) */
  shards: [] as Shard[],
  /** voos parabólicos activos de projecção Morote Seoi Nage */
  moroteArcs: new Map<string, MoroteThrowArc>(),
  /** ondas de choque no chão ao cair de um Morote */
  slams: [] as MoroteSlam[],
  /** partículas de sangue em voo */
  bloodBursts: [] as BloodBurst[],
  /** manchas de sangue no chão */
  bloodPuddles: [] as BloodPuddle[],
  /** chegada do carro-patrulha e saída dos agentes */
  policeArrival: null as PoliceArrival | null,
  seq: 0,
};

export interface Pow {
  id: number;
  x: number;
  z: number;
  text: string;
  t0: number;
}

export interface MoroteThrowArc {
  targetId: string;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  t0: number;
  durationMs: number;
}

export interface MoroteSlam {
  id: number;
  x: number;
  z: number;
  /** instante em que a vítima bate no chão */
  t0: number;
}

export interface BloodBurst {
  id: number;
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  intensity: number;
  t0: number;
}

export interface BloodPuddle {
  id: number;
  x: number;
  z: number;
  radius: number;
  angle: number;
  t0: number;
}

export const MOROTE_FLIGHT_MS = 420;
export const SLAM_LIFE_MS = 520;
export const BLOOD_BURST_MS = 520;
export const BLOOD_PUDDLE_MS = 12000;
export const POLICE_DRIVE_MS = 900;
export const POLICE_DISEMBARK_MS = 450;

export interface PoliceArrival {
  id: number;
  x: number;
  z: number;
  dir: number;
  count: number;
  t0: number;
}

export interface Shard {
  id: number;
  x: number;
  z: number;
  t0: number;
}

export const POW_LIFE_MS = 650;
export const SHARD_LIFE_MS = 8000;
const POW_WORDS = ["POW!", "BAM!", "TUM!", "PAH!"];

export function addPow(x: number, z: number, text?: string) {
  fx.pows.push({ id: ++fx.seq, x, z, text: text ?? POW_WORDS[fx.seq % POW_WORDS.length]!, t0: performance.now() });
  if (fx.pows.length > 8) fx.pows.shift();
}

export function livePows(now = performance.now()): Pow[] {
  fx.pows = fx.pows.filter((p) => now - p.t0 < POW_LIFE_MS);
  return fx.pows;
}

/** Tiros (armas de fogo): rasto da boca até onde a bala parou, com clarão. Desenhados por GunFx. */
export interface ShotTrace {
  id: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  t0: number;
}
export const SHOT_LIFE_MS = 110;
const shots: ShotTrace[] = [];

export function addShot(s: Omit<ShotTrace, "id" | "t0">) {
  shots.push({ ...s, id: ++fx.seq, t0: performance.now() });
  if (shots.length > 16) shots.shift();
}

export function liveShots(now = performance.now()): ShotTrace[] {
  while (shots.length && now - shots[0]!.t0 >= SHOT_LIFE_MS) shots.shift();
  return shots;
}

export function addShards(x: number, z: number) {
  fx.shards.push({ id: ++fx.seq, x, z, t0: performance.now() });
  if (fx.shards.length > 12) fx.shards.shift();
}

export function liveShards(now = performance.now()): Shard[] {
  fx.shards = fx.shards.filter((p) => now - p.t0 < SHARD_LIFE_MS);
  return fx.shards;
}

/** Inicia a projecção aérea (Morote Seoi Nage) da vítima e agenda o choque no chão. */
export function addBlood(opts: {
  x: number;
  y?: number;
  z: number;
  dx?: number;
  dz?: number;
  intensity?: number;
  puddle?: boolean;
  delayMs?: number;
}) {
  const now = performance.now();
  const t0 = now + (opts.delayMs ?? 0);
  const intensity = Math.max(0.4, Math.min(2, opts.intensity ?? 1));
  fx.bloodBursts.push({
    id: ++fx.seq,
    x: opts.x,
    y: opts.y ?? 0.95,
    z: opts.z,
    dx: opts.dx ?? 0,
    dz: opts.dz ?? 0,
    intensity,
    t0,
  });
  if (fx.bloodBursts.length > 24) fx.bloodBursts.shift();

  if (opts.puddle !== false) {
    fx.bloodPuddles.push({
      id: ++fx.seq,
      x: opts.x + (Math.random() - 0.5) * 0.25,
      z: opts.z + (Math.random() - 0.5) * 0.25,
      radius: 0.28 + Math.random() * 0.22 * intensity,
      angle: Math.random() * Math.PI * 2,
      t0,
    });
    if (fx.bloodPuddles.length > 32) fx.bloodPuddles.shift();
  }
}

export function liveBloodBursts(now = performance.now()): BloodBurst[] {
  fx.bloodBursts = fx.bloodBursts.filter((b) => now - b.t0 < BLOOD_BURST_MS);
  return fx.bloodBursts.filter((b) => now >= b.t0);
}

export function liveBloodPuddles(now = performance.now()): BloodPuddle[] {
  fx.bloodPuddles = fx.bloodPuddles.filter((p) => now - p.t0 < BLOOD_PUDDLE_MS);
  return fx.bloodPuddles.filter((p) => now >= p.t0);
}

export function startMoroteThrow(opts: {
  attackerId: string;
  targetId: string;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  involvesLocal: boolean;
}) {
  const now = performance.now();
  fx.moroteArcs.set(opts.targetId, {
    targetId: opts.targetId,
    startX: opts.startX,
    startZ: opts.startZ,
    endX: opts.endX,
    endZ: opts.endZ,
    t0: now,
    durationMs: MOROTE_FLIGHT_MS,
  });
  fx.slams.push({
    id: ++fx.seq,
    x: opts.endX,
    z: opts.endZ,
    t0: now + MOROTE_FLIGHT_MS - 60,
  });
  if (fx.slams.length > 8) fx.slams.shift();
  const dx = opts.endX - opts.startX;
  const dz = opts.endZ - opts.startZ;
  const len = Math.hypot(dx, dz) || 1;
  addBlood({
    x: opts.endX,
    y: 0.35,
    z: opts.endZ,
    dx: dx / len,
    dz: dz / len,
    intensity: 1.5,
    puddle: true,
    delayMs: MOROTE_FLIGHT_MS - 60,
  });
  if (opts.involvesLocal) fx.shake = Math.max(fx.shake, 0.28);
  playMoroteSlam(opts.involvesLocal ? 1 : 0.5);
}

/** Devolve posição/rotação da cambalhota no ar enquanto a vítima voa de um Morote, ou null. */
export function sampleMoroteArc(
  targetId: string,
  now = performance.now(),
): { p: number; x: number; y: number; z: number; flipX: number } | null {
  const arc = fx.moroteArcs.get(targetId);
  if (!arc) return null;
  const elapsed = now - arc.t0;
  if (elapsed >= arc.durationMs) {
    fx.moroteArcs.delete(targetId);
    return null;
  }
  const p = Math.max(0, Math.min(1, elapsed / arc.durationMs));
  return {
    p,
    x: arc.startX + (arc.endX - arc.startX) * p,
    z: arc.startZ + (arc.endZ - arc.startZ) * p,
    y: Math.sin(p * Math.PI) * 1.45,
    flipX: p * Math.PI * 1.35,
  };
}

export function liveSlams(now = performance.now()): MoroteSlam[] {
  fx.slams = fx.slams.filter((s) => now - s.t0 < SLAM_LIFE_MS);
  return fx.slams;
}

export function flashing(id: string, now = performance.now()): boolean {
  return (fx.flashUntil.get(id) ?? 0) > now;
}

export function frozen(id: string, now = performance.now()): boolean {
  return (fx.hitStop.get(id) ?? 0) > now;
}

/** Um golpe acertou: tudo o que se vê e ouve. `strength` 0..1 (gancho, arma: mais). */
export function onHit(opts: {
  attackerId: string;
  targetId: string;
  x: number;
  z: number;
  damage: number;
  blocked: boolean;
  strength: number;
  involvesLocal: boolean;
}) {
  const now = performance.now();
  fx.flashUntil.set(opts.targetId, now + FLASH_MS);
  fx.hitStop.set(opts.targetId, now + HIT_STOP_MS);
  fx.hitStop.set(opts.attackerId, now + HIT_STOP_MS);
  if (opts.involvesLocal) fx.shake = Math.max(fx.shake, 0.08 + 0.14 * opts.strength);
  fx.numbers.push({
    id: ++fx.seq,
    x: opts.x,
    z: opts.z,
    text: opts.blocked ? `${opts.damage}` : `-${opts.damage}`,
    color: opts.blocked ? "#9ca3af" : opts.strength > 0.6 ? "#ff3b30" : "#ffd100",
    t0: now,
  });
  if (fx.numbers.length > 24) fx.numbers.shift();
  if (!opts.blocked && opts.damage > 0) {
    addBlood({
      x: opts.x,
      y: 0.95,
      z: opts.z,
      intensity: Math.max(0.7, opts.strength * 1.4),
      puddle: opts.strength >= 0.45 || opts.damage >= 12,
    });
  }
  playImpact(opts.blocked ? 0.3 : 0.5 + opts.strength * 0.5, opts.involvesLocal ? 1 : 0.45);
}

export function liveNumbers(now = performance.now()): DamageNumber[] {
  fx.numbers = fx.numbers.filter((n) => now - n.t0 < DAMAGE_NUMBER_MS);
  return fx.numbers;
}
export const DAMAGE_NUMBER_LIFE_MS = DAMAGE_NUMBER_MS;

// ── Sons ──────────────────────────────────────────────────────────────────

let ctx: AudioContext | null = null;
/** O AudioContext partilhado (também o usa o lib/voice.ts para as frases gravadas). */
export function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  // o browser só deixa tocar depois de um gesto do jogador (tecla ou toque): retoma aqui
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** Pancada seca: ruído filtrado + um "tum" grave. */
export function playImpact(power: number, volume = 1) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  const len = 0.12;
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * len), a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  const noise = a.createBufferSource();
  noise.buffer = buf;
  const lp = a.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 900 + power * 1400;
  const g = a.createGain();
  g.gain.setValueAtTime(0.35 * volume, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  noise.connect(lp).connect(g).connect(a.destination);
  noise.start(t);

  const osc = a.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(140 + power * 40, t);
  osc.frequency.exponentialRampToValueAtTime(50, t + 0.15);
  const og = a.createGain();
  og.gain.setValueAtTime(0.45 * volume * power, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
  osc.connect(og).connect(a.destination);
  osc.start(t);
  osc.stop(t + 0.17);
}

/** Buzina de carro (duas notas desafinadas, como as dos candongueiros). */
export function playHorn(volume = 1) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  const g = a.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.12 * volume, t + 0.02);
  g.gain.setValueAtTime(0.12 * volume, t + 0.32);
  g.gain.linearRampToValueAtTime(0, t + 0.38);
  const lp = a.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 1800;
  lp.connect(g).connect(a.destination);
  for (const f of [392, 466]) {
    const o = a.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = f;
    o.connect(lp);
    o.start(t);
    o.stop(t + 0.4);
  }
}

/** Sirene da polícia: "ui-ó" a subir e descer, `seconds` segundos. */
export function playSiren(seconds = 3, volume = 1) {
  const a = audio();
  if (!a) return;
  duckMusic(seconds + 0.3, 0.35);
  const t = a.currentTime;
  const g = a.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.07 * volume, t + 0.1);
  g.gain.setValueAtTime(0.07 * volume, t + seconds - 0.3);
  g.gain.linearRampToValueAtTime(0, t + seconds);
  g.connect(a.destination);
  const o = a.createOscillator();
  o.type = "square";
  const lp = a.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 2200;
  o.connect(lp).connect(g);
  // alterna 650 Hz / 950 Hz a cada 0,45 s
  for (let k = 0, at = t; at < t + seconds; k++, at += 0.45) {
    o.frequency.setValueAtTime(k % 2 ? 950 : 650, at);
  }
  o.start(t);
  o.stop(t + seconds);
}

/** Ruído curto filtrado (base dos sons dos objectos). */
function noiseBurst(a: AudioContext, t: number, len: number, type: BiquadFilterType, freq: number, gain: number, q = 1) {
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * len), a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
}

function tone(a: AudioContext, t: number, type: OscillatorType, f0: number, f1: number, len: number, gain: number) {
  const o = a.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + len);
  const g = a.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + len + 0.02);
}

/** Tiro de banda desenhada: "pá" seco (pistola mais grave, AK mais curta). */
export function playGunshot(kind: "pistola" | "ak", volume = 1) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  const ak = kind === "ak";
  noiseBurst(a, t, ak ? 0.09 : 0.14, "lowpass", ak ? 2600 : 1900, (ak ? 0.32 : 0.45) * volume);
  tone(a, t, "square", ak ? 520 : 380, ak ? 140 : 90, ak ? 0.06 : 0.1, (ak ? 0.12 : 0.18) * volume);
}

/**
 * Som de um objecto a bater (num jogador, num escudo ou no chão). Cada um tem o seu:
 * pedra seca, vidro a partir, metal (faca, catana), madeira (pau, tábua) e o "bonk" oco do bidão de plástico.
 */
export function playItemSound(item: string, what: "hit" | "block" | "land" | "break" | "throw", volume = 1) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  const v = volume * (what === "land" ? 0.45 : 1);
  if (what === "throw") {
    // "fiu" do ar
    noiseBurst(a, t, 0.18, "bandpass", 1400, 0.12 * volume, 2);
    return;
  }
  if (what === "break" || (item === "garrafa" && what !== "block")) {
    noiseBurst(a, t, 0.35, "highpass", 3500, 0.35 * v);
    tone(a, t, "triangle", 2600, 1800, 0.12, 0.08 * v);
    tone(a, t + 0.03, "triangle", 3400, 2500, 0.1, 0.06 * v);
    return;
  }
  switch (item) {
    case "bidao":
      // plástico oco: nota grave que desce, com ressonância
      tone(a, t, "sine", 210, 95, 0.28, 0.5 * v);
      noiseBurst(a, t, 0.08, "bandpass", 500, 0.2 * v, 4);
      break;
    case "pistola":
    case "ak":
      // metal pesado
      tone(a, t, "triangle", 900, 600, 0.12, 0.12 * v);
      noiseBurst(a, t, 0.06, "bandpass", 1800, 0.25 * v, 3);
      if (what === "hit") playImpact(0.7, v * 0.7);
      break;
    case "faca":
    case "catana":
      tone(a, t, "triangle", item === "faca" ? 3200 : 2100, item === "faca" ? 2900 : 1700, 0.25, 0.12 * v);
      noiseBurst(a, t, 0.06, "highpass", 2500, 0.25 * v);
      if (what === "hit") playImpact(0.6, v * 0.7);
      break;
    case "pau":
    case "tabua":
      // madeira: "toc" seco
      tone(a, t, "square", item === "tabua" ? 260 : 380, item === "tabua" ? 180 : 260, 0.07, 0.18 * v);
      noiseBurst(a, t, 0.07, "bandpass", 1200, 0.3 * v, 3);
      if (what === "hit") playImpact(0.7, v * 0.7);
      break;
    case "pedra":
    default:
      noiseBurst(a, t, 0.09, "lowpass", 1600, 0.4 * v);
      if (what === "hit") playImpact(0.5, v * 0.6);
      break;
  }
}

/** Som do Morote Seoi Nage: puxão e passagem pelo ar seguidos de queda pesada no chão. */
export function playMoroteSlam(volume = 1) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  noiseBurst(a, t, 0.24, "bandpass", 950, 0.22 * volume, 1.8);
  const slamAt = t + 0.34;
  tone(a, slamAt, "sine", 125, 36, 0.28, 0.55 * volume);
  noiseBurst(a, slamAt, 0.16, "lowpass", 1100, 0.42 * volume, 1.2);
}

/** Travagem seca do carro-patrulha ao parar perto da luta. */
export function playTireScreech(volume = 0.65) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + 0.35;
  noiseBurst(a, t, 0.42, "bandpass", 2200, 0.26 * volume, 4.5);
  tone(a, t, "sine", 1450, 920, 0.42, 0.08 * volume);
}

export function registerPoliceArrival(opts: { x: number; z: number; dir?: number; count: number }) {
  const now = performance.now();
  const prev = fx.policeArrival;
  if (prev && now - prev.t0 < 1500 && Math.hypot(prev.x - opts.x, prev.z - opts.z) < 6) {
    if (opts.dir !== undefined) prev.dir = opts.dir;
    prev.count = Math.max(prev.count, opts.count);
    return;
  }
  fx.policeArrival = {
    id: ++fx.seq,
    x: opts.x,
    z: opts.z,
    dir: opts.dir ?? 0,
    count: Math.max(1, opts.count),
    t0: now,
  };
  playTireScreech(0.65);
}

export function updatePoliceArrivalDir(x: number, z: number, dir: number) {
  if (!fx.policeArrival) return;
  fx.policeArrival.x = x;
  fx.policeArrival.z = z;
  fx.policeArrival.dir = dir;
}

export function clearPoliceArrival() {
  fx.policeArrival = null;
}

export function getPoliceArrival(): PoliceArrival | null {
  return fx.policeArrival;
}

export interface PoliceDisembarkSample {
  hidden: boolean;
  doorX: number;
  doorZ: number;
  hopY: number;
  blend: number;
}

/** Calcula a posição de saída das portas do carro-patrulha para cada agente da polícia. */
export function samplePoliceDisembark(officerId: string, now = performance.now()): PoliceDisembarkSample | null {
  const arr = fx.policeArrival;
  if (!arr) return null;

  let h = 0;
  for (let i = 0; i < officerId.length; i++) {
    h = (h * 31 + officerId.charCodeAt(i)) >>> 0;
  }
  const slot = h % 8;
  const stagger = (slot % 4) * 140;
  const elapsed = now - arr.t0;
  if (elapsed > POLICE_DRIVE_MS + stagger + POLICE_DISEMBARK_MS) return null;
  if (elapsed < POLICE_DRIVE_MS + stagger) {
    return { hidden: true, doorX: arr.x, doorZ: arr.z, hopY: 0, blend: 0 };
  }

  const p = Math.max(0, Math.min(1, (elapsed - POLICE_DRIVE_MS - stagger) / POLICE_DISEMBARK_MS));
  const useBackup = arr.count >= 4 && slot >= 4;
  const sin = Math.sin(arr.dir);
  const cos = Math.cos(arr.dir);
  const baseX = useBackup ? arr.x - sin * 5.6 - cos * 1.4 : arr.x;
  const baseZ = useBackup ? arr.z - cos * 5.6 + sin * 1.4 : arr.z;

  const side = slot % 2 === 0 ? 1 : -1;
  const along = slot % 4 < 2 ? 0.35 : -0.55;
  const doorX = baseX + cos * side * 1.25 + sin * along;
  const doorZ = baseZ - sin * side * 1.25 + cos * along;
  const blend = p * p * (3 - 2 * p);
  return {
    hidden: false,
    doorX,
    doorZ,
    hopY: Math.sin(p * Math.PI) * 0.25,
    blend,
  };
}


// ── Multidão ──────────────────────────────────────────────────────────────
// O povo à volta reage à porrada: "WOOOO" num KO, "OOOH" numa pancada grande, gritos quando há tiros.
// Sintetizado (sem ficheiros): várias vozes desafinadas com filtros nas formantes do "u"/"o", mais ruído de fundo.

let lastCrowdAt = 0;

export type CrowdReaction = "wooo" | "ooh" | "panic";

export function playCrowd(kind: CrowdReaction, volume = 1) {
  const a = audio();
  if (!a) return;
  // não empilhar reacções (num KO chegam vários eventos de seguida)
  const nowMs = performance.now();
  if (nowMs - lastCrowdAt < (kind === "wooo" ? 900 : 600)) return;
  lastCrowdAt = nowMs;
  duckMusic(1.4, 0.55);
  const t = a.currentTime;
  const dur = kind === "wooo" ? 1.6 : kind === "ooh" ? 0.9 : 1.2;
  const master = a.createGain();
  master.gain.setValueAtTime(0.0001, t);
  master.gain.exponentialRampToValueAtTime(0.09 * volume, t + (kind === "panic" ? 0.05 : 0.18));
  master.gain.setValueAtTime(0.09 * volume, t + dur * 0.55);
  master.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  master.connect(a.destination);

  // formantes: "u" (wooo), "o" (ooh), "a/é" (gritos de pânico)
  const formants = kind === "wooo" ? [320, 800] : kind === "ooh" ? [450, 900] : [750, 1300];
  const bus = a.createGain();
  for (const f of formants) {
    const bp = a.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = f;
    bp.Q.value = 3.5;
    bus.connect(bp).connect(master);
  }

  const voices = kind === "panic" ? 7 : 10;
  for (let i = 0; i < voices; i++) {
    const osc = a.createOscillator();
    osc.type = "sawtooth";
    // vozes graves e agudas misturadas, cada uma a começar num instante ligeiramente diferente
    const base = (i % 3 === 0 ? 220 : 140) * (0.85 + Math.random() * 0.35);
    const start = t + Math.random() * 0.12;
    osc.frequency.setValueAtTime(base, start);
    if (kind === "wooo") {
      // o "wooo" sobe e depois cai
      osc.frequency.exponentialRampToValueAtTime(base * 1.45, start + dur * 0.45);
      osc.frequency.exponentialRampToValueAtTime(base * 1.1, t + dur);
    } else if (kind === "ooh") {
      osc.frequency.exponentialRampToValueAtTime(base * 0.8, t + dur);
    } else {
      // pânico: gritos agudos e trémulos
      osc.frequency.setValueAtTime(base * 2.2, start);
      osc.frequency.linearRampToValueAtTime(base * 2.6, start + 0.3);
      osc.frequency.linearRampToValueAtTime(base * 1.9, t + dur);
    }
    // vibrato leve (gente a gritar não é afinada)
    const lfo = a.createOscillator();
    lfo.frequency.value = 4 + Math.random() * 3;
    const lfoGain = a.createGain();
    lfoGain.gain.value = base * 0.03;
    lfo.connect(lfoGain).connect(osc.frequency);
    const vg = a.createGain();
    vg.gain.value = 0.5 / voices;
    osc.connect(vg).connect(bus);
    osc.start(start);
    lfo.start(start);
    osc.stop(t + dur + 0.05);
    lfo.stop(t + dur + 0.05);
  }

  // ruído de fundo (palmas e barulho de rua)
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (Math.random() < 0.02 ? 1 : 0.25);
  const noise = a.createBufferSource();
  noise.buffer = buf;
  const hp = a.createBiquadFilter();
  hp.type = "bandpass";
  hp.frequency.value = 1800;
  hp.Q.value = 0.7;
  const ng = a.createGain();
  ng.gain.value = 0.35;
  noise.connect(hp).connect(ng).connect(master);
  noise.start(t);
}
