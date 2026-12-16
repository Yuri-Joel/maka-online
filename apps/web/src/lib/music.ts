/**
 * Música de suspense durante a partida, sintetizada no browser (sem ficheiros, sem direitos de autor):
 * um som grave contínuo, um batimento de coração, o tique-taque de um relógio e, quando a coisa aquece, um baixo
 * a pulsar e notas de tensão. A intensidade (0..1) segue o jogo: MAKA, polícia (e o nível), últimos segundos.
 *
 * Nunca por cima do que importa: baixa sozinha (duckMusic) enquanto toca uma frase gravada, a sirene ou a multidão;
 * pára no fim da partida (vitória/derrota); fica quase calada na espera e mais baixa quando se está preso a ver.
 *
 * Música própria: se existir public/sounds/musica/suspense.mp3, toca esse ficheiro em loop (com as mesmas regras;
 * a intensidade abre o filtro e o volume) em vez da sintetizada.
 *
 * Este módulo não importa o fx.ts (o fx.ts e o voice.ts é que chamam o duckMusic): recebe o AudioContext no start.
 */

const KEY = "maka_music";
/** volume geral da música: é fundo, fica bem abaixo dos efeitos */
const MUSIC_VOLUME = 0.2;
const LOOKAHEAD_S = 0.3;
const SCHEDULE_EVERY_MS = 100;
const FILE_URL = "/sounds/musica/suspense.mp3";

export interface MusicMood {
  phase: "waiting" | "playing" | "ended";
  /** MAKA 0..100 */
  heat: number;
  policeActive: boolean;
  /** 0 sem polícia, 1 polícia, 2 SIC, 3 militares */
  policeTier: number;
  timeLeftMs: number;
  /** preso ou sem vidas: está a ver */
  spectating: boolean;
}

interface Player {
  ctx: AudioContext;
  out: GainNode; // ligado/desligado e volume geral
  duck: GainNode; // baixa quando há falas/sirenes
  mood: GainNode; // segue a fase (espera, a ver)
  filter: BiquadFilterNode;
  drone: OscillatorNode[];
  droneFilter: BiquadFilterNode;
  lfo: OscillatorNode;
  file: AudioBufferSourceNode | null;
  timer: number;
  nextStep: number;
  step: number;
  intensity: number;
  target: number;
}

let player: Player | null = null;
let mood: MusicMood | null = null;
const ducks: { until: number; level: number }[] = [];
let duckLevelNow = 1;

export function musicEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(KEY) !== "off";
}

export function setMusicEnabled(on: boolean) {
  window.localStorage.setItem(KEY, on ? "on" : "off");
  if (player) player.out.gain.setTargetAtTime(on ? MUSIC_VOLUME : 0, player.ctx.currentTime, 0.3);
}

/**
 * Baixa a música durante `seconds` para `level` (0..1) e depois volta. Vários ao mesmo tempo: manda o mais baixo.
 * Chamado pelas frases gravadas, sirenes e multidão.
 */
export function duckMusic(seconds: number, level = 0.3) {
  if (!player) return;
  ducks.push({ until: player.ctx.currentTime + seconds, level });
  applyDuck();
}

function applyDuck() {
  const p = player;
  if (!p) return;
  const now = p.ctx.currentTime;
  for (let i = ducks.length - 1; i >= 0; i--) if (ducks[i]!.until <= now) ducks.splice(i, 1);
  const level = ducks.reduce((m, d) => Math.min(m, d.level), 1);
  if (level === duckLevelNow) return;
  // a descer, depressa (a fala não pode começar com a música alta); a subir, devagar
  p.duck.gain.setTargetAtTime(level, now, level < duckLevelNow ? 0.06 : 0.6);
  duckLevelNow = level;
}

/** Diz à música como está o jogo (chamar quando mudar: MAKA, polícia, fase, tempo). */
export function setMusicMood(m: MusicMood) {
  mood = m;
  const p = player;
  if (!p) return;
  p.target = intensityFor(m);
  const now = p.ctx.currentTime;
  const level = m.phase === "waiting" ? 0.35 : m.spectating ? 0.55 : m.phase === "ended" ? 0 : 1;
  p.mood.gain.setTargetAtTime(level, now, m.phase === "ended" ? 0.5 : 1);
}

function intensityFor(m: MusicMood): number {
  if (m.phase !== "playing") return 0.05;
  let v = 0.15 + (Math.max(0, Math.min(100, m.heat)) / 100) * 0.45;
  if (m.policeActive) v += 0.2 + Math.max(0, m.policeTier - 1) * 0.1;
  // último minuto: sobe aos poucos; últimos 15 s, no máximo
  if (m.timeLeftMs < 60_000) v += 0.3 * (1 - m.timeLeftMs / 60_000);
  if (m.timeLeftMs < 15_000) v = Math.max(v, 0.9);
  if (m.spectating) v = Math.min(v, 0.35);
  return Math.max(0, Math.min(1, v));
}

/** Começa a música (ao entrar na partida). Pode ser chamado mais de uma vez: só arranca uma. */
export function startMusic(ctx: AudioContext | null) {
  if (!ctx || player) return;
  const out = ctx.createGain();
  out.gain.value = 0;
  const duck = ctx.createGain();
  const moodGain = ctx.createGain();
  moodGain.gain.value = 0.35;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 2400;
  filter.connect(moodGain).connect(duck).connect(out).connect(ctx.destination);

  // som grave contínuo: ré (D2) e lá (A2) um pouco desafinados, num filtro que respira devagar
  const droneFilter = ctx.createBiquadFilter();
  droneFilter.type = "lowpass";
  droneFilter.frequency.value = 260;
  droneFilter.Q.value = 4;
  const droneGain = ctx.createGain();
  droneGain.gain.value = 0.32;
  droneFilter.connect(droneGain).connect(filter);
  const drone = [73.42, 73.9, 110.0].map((f, i) => {
    const o = ctx.createOscillator();
    o.type = i === 2 ? "triangle" : "sawtooth";
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.value = i === 2 ? 0.35 : 0.5;
    o.connect(g).connect(droneFilter);
    o.start();
    return o;
  });
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 90;
  lfo.connect(lfoGain).connect(droneFilter.frequency);
  lfo.start();

  const p: Player = {
    ctx,
    out,
    duck,
    mood: moodGain,
    filter,
    drone,
    droneFilter,
    lfo,
    file: null,
    timer: 0,
    nextStep: ctx.currentTime + 0.1,
    step: 0,
    intensity: 0.05,
    target: mood ? intensityFor(mood) : 0.05,
  };
  player = p;
  duckLevelNow = 1;
  ducks.length = 0;
  out.gain.setTargetAtTime(musicEnabled() ? MUSIC_VOLUME : 0, ctx.currentTime, 1.2);
  if (mood) setMusicMood(mood);
  p.timer = window.setInterval(() => schedule(p), SCHEDULE_EVERY_MS);
  void tryFile(p);
}

/** Pára (fim da partida, sair do jogo). Desvanece em ~1 s. */
export function stopMusic() {
  const p = player;
  if (!p) return;
  player = null;
  window.clearInterval(p.timer);
  const t = p.ctx.currentTime;
  p.out.gain.cancelScheduledValues(t);
  p.out.gain.setValueAtTime(p.out.gain.value, t);
  p.out.gain.linearRampToValueAtTime(0, t + 1);
  window.setTimeout(() => {
    for (const o of p.drone) o.stop();
    p.lfo.stop();
    p.file?.stop();
    p.out.disconnect();
  }, 1200);
}

/** Usa a música do ficheiro, se existir (e cala a sintetizada). */
async function tryFile(p: Player) {
  try {
    const res = await fetch(FILE_URL);
    if (!res.ok || player !== p) return;
    const buf = await p.ctx.decodeAudioData(await res.arrayBuffer());
    if (player !== p) return;
    const src = p.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(p.filter);
    src.start();
    p.file = src;
    for (const o of p.drone) o.stop();
    p.lfo.stop();
  } catch {
    // sem ficheiro (ou não descodifica): fica a sintetizada
  }
}

// ── a parte rítmica, agendada um pouco à frente (o setInterval não é preciso; o relógio do áudio é) ──────────

/** escala frígia em ré (soa a perigo): ré, mi bemol, fá, sol, lá, si bemol, dó */
const BASS = [73.42, 73.42, 87.31, 73.42, 77.78, 73.42, 65.41, 73.42];

function schedule(p: Player) {
  applyDuck();
  // a intensidade segue o jogo devagar (nada de saltos)
  p.intensity += (p.target - p.intensity) * 0.04;
  const k = p.intensity;
  if (p.file) {
    p.filter.frequency.setTargetAtTime(500 + k * 6000, p.ctx.currentTime, 0.5);
    return;
  }
  p.droneFilter.frequency.setTargetAtTime(180 + k * 700, p.ctx.currentTime, 0.8);
  const bpm = 80 + k * 50;
  const stepDur = 60 / bpm / 4; // semicolcheias
  while (p.nextStep < p.ctx.currentTime + LOOKAHEAD_S) {
    playStep(p, p.step, p.nextStep, k, stepDur);
    p.nextStep += stepDur;
    p.step = (p.step + 1) % 256;
  }
}

function playStep(p: Player, step: number, t: number, k: number, stepDur: number) {
  const inBar = step % 16;
  // coração: "tum-tum" no início de cada meio compasso
  if (inBar % 8 === 0) {
    thump(p, t, 0.55 + k * 0.3);
    thump(p, t + 0.17, 0.3 + k * 0.2);
  }
  // relógio: tique a cada colcheia; com a coisa quente, a cada semicolcheia
  if (step % 2 === 0 || k > 0.7) tick(p, t, (step % 4 === 0 ? 0.16 : 0.09) * (0.5 + k));
  // baixo a pulsar quando aquece
  if (k > 0.35 && step % 2 === 0) pluck(p, t, BASS[(step / 2) % BASS.length]!, stepDur * 1.6, 0.18 * k);
  // notas de tensão (meio tom de distância), de 4 em 4 compassos
  if (k > 0.5 && step % 64 === 0) swell(p, t, [293.66, 311.13], 2.6, 0.06 * k);
  // e uma nota aguda solta, de 2 em 2 compassos, quando está mesmo quente
  if (k > 0.75 && step % 32 === 24) swell(p, t, [587.33], 1.2, 0.035);
}

function thump(p: Player, t: number, vol: number) {
  const { ctx } = p;
  const o = ctx.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(70, t);
  o.frequency.exponentialRampToValueAtTime(38, t + 0.18);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  o.connect(g).connect(p.filter);
  o.start(t);
  o.stop(t + 0.25);
}

let noise: AudioBuffer | null = null;
function noiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noise && noise.sampleRate === ctx.sampleRate) return noise;
  const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.05), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  noise = b;
  return b;
}

function tick(p: Player, t: number, vol: number) {
  const { ctx } = p;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 6500;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
  src.connect(hp).connect(g).connect(p.filter);
  src.start(t);
  src.stop(t + 0.05);
}

function pluck(p: Player, t: number, freq: number, dur: number, vol: number) {
  const { ctx } = p;
  const o = ctx.createOscillator();
  o.type = "sawtooth";
  o.frequency.value = freq;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(900, t);
  lp.frequency.exponentialRampToValueAtTime(140, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(lp).connect(g).connect(p.filter);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function swell(p: Player, t: number, freqs: number[], dur: number, vol: number) {
  const { ctx } = p;
  for (const f of freqs) {
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(p.filter);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
}
