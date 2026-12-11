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
  seq: 0,
};

export function flashing(id: string, now = performance.now()): boolean {
  return (fx.flashUntil.get(id) ?? 0) > now;
}

export function frozen(id: string, now = performance.now()): boolean {
  return (fx.hitStop.get(id) ?? 0) > now;
}

/** Um golpe acertou: tudo o que se vê e ouve. `strength` 0..1 (gancho, pontapé, arma: mais). */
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
