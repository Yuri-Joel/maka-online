/**
 * Efeitos do combate, partilhados entre o GameClient (que recebe MSG.hit) e os componentes 3D (que os desenham
 * no useFrame): clarão branco no alvo, hit-stop, tremor da câmara, números de dano e sons sintetizados
 * (WebAudio, sem ficheiros para descarregar).
 */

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
  seq: 0,
};

export interface Pow {
  id: number;
  x: number;
  z: number;
  text: string;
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
  playImpact(opts.blocked ? 0.3 : 0.5 + opts.strength * 0.5, opts.involvesLocal ? 1 : 0.45);
}

export function liveNumbers(now = performance.now()): DamageNumber[] {
  fx.numbers = fx.numbers.filter((n) => now - n.t0 < DAMAGE_NUMBER_MS);
  return fx.numbers;
}
export const DAMAGE_NUMBER_LIFE_MS = DAMAGE_NUMBER_MS;

// ── Sons ──────────────────────────────────────────────────────────────────

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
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
