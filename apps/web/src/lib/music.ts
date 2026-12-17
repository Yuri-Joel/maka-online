/**
 * Música do site e do jogo.
 * - Menu: as músicas em public/sounds/musica/ (musica-1.mp3, musica-2.mp3, musica-3.mp3), uma a seguir à outra.
 *   Ordem ao calhas (nunca a mesma duas vezes seguidas). As que faltarem saltam-se. Começa no splash
 *   (o browser só deixa tocar som depois de um toque).
 * - Partida: a música de suspense sintetizada (suspense.ts). enterGameMusic pausa a da pasta e liga o suspense;
 *   leaveGameMusic faz o contrário e volta com outra ao calhas.
 * Liga/desliga no menu (MusicToggle) e no HUD do jogo: os dois lêem o mesmo estado (useMusicEnabled) e vale para as duas.
 * Nunca por cima do que importa: baixa sozinha (duckMusic) enquanto toca uma frase gravada, a sirene ou a multidão.
 *
 * Toca em streaming (<audio>, não descodifica a música inteira para a memória: importante nos telemóveis),
 * ligado ao AudioContext do jogo para o volume e o filtro. Este módulo não importa o fx.ts (o fx.ts e o voice.ts
 * é que chamam o duckMusic): recebe o AudioContext no start.
 */
import { duckSuspense, setSuspenseEnabled, setSuspenseMood, startSuspense, stopSuspense } from "./suspense";

const KEY = "maka_music";
/** a última que tocou (para a próxima visita não começar com a mesma) */
const LAST_KEY = "maka_music_last";
export const MUSIC_TRACKS = 3;
const trackUrl = (i: number) => `/sounds/musica/musica-${i + 1}.mp3`;
/** volume geral da música */
const MUSIC_VOLUME = 0.22;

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
  el: HTMLAudioElement;
  out: GainNode; // ligado/desligado e volume geral
  duck: GainNode; // baixa quando há falas/sirenes
  mood: GainNode; // segue a fase (espera, a ver, fim)
  filter: BiquadFilterNode;
  track: number;
  /** faixas que não existem (ou não tocam): saltam-se sempre */
  missing: Set<number>;
  timer: number;
}

let player: Player | null = null;
let mood: MusicMood | null = null;
const ducks: { until: number; level: number }[] = [];
let duckLevelNow = 1;
const listeners = new Set<() => void>();
/** dentro de uma partida: toca o suspense, a da pasta fica em pausa */
let inGame = false;
/** a saída espera um pouco: "Novo jogo" sai e volta a entrar logo, sem a música do menu pelo meio */
let leaveTimer = 0;
const LEAVE_DELAY_MS = 1500;

/** Para o useSyncExternalStore: avisa quando a música é ligada/desligada ou começa. */
export function subscribeMusic(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const notify = () => listeners.forEach((fn) => fn());

export function musicEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(KEY) !== "off";
}

export function setMusicEnabled(on: boolean) {
  window.localStorage.setItem(KEY, on ? "on" : "off");
  notify();
  setSuspenseEnabled(on);
  const p = player;
  if (!p || inGame) return;
  p.out.gain.setTargetAtTime(on ? MUSIC_VOLUME : 0, p.ctx.currentTime, 0.3);
  // desligada: pára mesmo (não gasta dados nem bateria); ligada outra vez: continua onde estava
  if (on) void p.el.play().catch(() => {});
  else window.setTimeout(() => !musicEnabled() && p.el.pause(), 600);
}

/**
 * Baixa a música durante `seconds` para `level` (0..1) e depois volta. Vários ao mesmo tempo: manda o mais baixo.
 * Chamado pelas frases gravadas, sirenes e multidão.
 */
export function duckMusic(seconds: number, level = 0.3) {
  duckSuspense(seconds, level);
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

/** Como está o jogo (chamar quando mudar). null = fora da partida (menus): música normal. */
export function setMusicMood(m: MusicMood | null) {
  mood = m;
  if (m) setSuspenseMood(m);
  applyMood();
}

function applyMood() {
  const p = player;
  if (!p) return;
  const now = p.ctx.currentTime;
  const m = mood;
  const level = !m ? 1 : m.phase === "ended" ? 0.6 : m.spectating ? 0.8 : 1;
  p.mood.gain.setTargetAtTime(level, now, 0.8);
  // na partida: calma = só um pouco abafada; quente = aberta
  const k = m ? intensityFor(m) : 1;
  p.filter.frequency.setTargetAtTime(3000 + k * 17000, now, 0.8);
}

function intensityFor(m: MusicMood): number {
  if (m.phase !== "playing") return 0.5;
  let v = 0.25 + (Math.max(0, Math.min(100, m.heat)) / 100) * 0.45;
  if (m.policeActive) v += 0.2 + Math.max(0, m.policeTier - 1) * 0.1;
  if (m.timeLeftMs < 60_000) v += 0.3 * (1 - m.timeLeftMs / 60_000);
  if (m.spectating) v = Math.min(v, 0.4);
  return Math.max(0, Math.min(1, v));
}

/**
 * Começa a música. Tem de ser chamado dentro de um toque/clique (o splash) da primeira vez; depois pode ser
 * chamado as vezes que for preciso: só arranca uma.
 */
export function startMusic(ctx: AudioContext | null) {
  if (!ctx || typeof window === "undefined") return;
  if (player) {
    if (musicEnabled() && !inGame && player.el.paused) void player.el.play().catch(() => {});
    return;
  }
  const el = new Audio();
  el.preload = "auto";
  el.crossOrigin = "anonymous";
  const src = ctx.createMediaElementSource(el);
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 18000;
  const moodGain = ctx.createGain();
  const duck = ctx.createGain();
  const out = ctx.createGain();
  out.gain.value = 0;
  src.connect(filter).connect(moodGain).connect(duck).connect(out).connect(ctx.destination);

  // ao calhas, sem repetir a última da visita anterior
  const last = Number(window.localStorage.getItem(LAST_KEY));
  const first = randomTrack(new Set(), Number.isInteger(last) ? last : -1);

  const p: Player = { ctx, el, out, duck, mood: moodGain, filter, track: first, missing: new Set(), timer: 0 };
  player = p;
  duckLevelNow = 1;
  ducks.length = 0;
  el.addEventListener("ended", () => playTrack(p, randomTrack(p.missing, p.track)));
  // faixa que não existe (ou não toca): fica marcada e salta para outra; se nenhuma existir, fica calada
  el.addEventListener("error", () => {
    p.missing.add(p.track);
    playTrack(p, randomTrack(p.missing, p.track));
  });
  p.timer = window.setInterval(applyDuck, 100);
  applyMood();
  out.gain.setTargetAtTime(musicEnabled() && !inGame ? MUSIC_VOLUME : 0, ctx.currentTime, 0.8);
  playTrack(p, first);
  notify();
}

/** Uma música ao calhas, sem ser a `avoid` (a que acabou de tocar) nem as que faltam, se houver outra. */
function randomTrack(missing: Set<number>, avoid: number): number {
  const all = Array.from({ length: MUSIC_TRACKS }, (_, i) => i).filter((i) => !missing.has(i));
  const pool = all.length > 1 ? all.filter((i) => i !== avoid) : all;
  return pool.length ? pool[Math.floor(Math.random() * pool.length)]! : 0;
}

function playTrack(p: Player, i: number) {
  // a próxima que existe (as que falharam saltam-se)
  let t = ((i % MUSIC_TRACKS) + MUSIC_TRACKS) % MUSIC_TRACKS;
  for (let n = 0; n < MUSIC_TRACKS && p.missing.has(t); n++) t = (t + 1) % MUSIC_TRACKS;
  if (p.missing.has(t)) return; // nenhuma existe
  p.track = t;
  window.localStorage.setItem(LAST_KEY, String(t));
  p.el.src = trackUrl(t);
  if (musicEnabled() && !inGame) void p.el.play().catch(() => {});
}

/** Entrar numa partida: a música da pasta sai (desvanece e pausa) e entra o suspense. */
export function enterGameMusic(ctx: AudioContext | null) {
  if (!ctx || typeof window === "undefined") return;
  window.clearTimeout(leaveTimer);
  leaveTimer = 0;
  inGame = true;
  setSuspenseEnabled(musicEnabled());
  startSuspense(ctx);
  const p = player;
  if (!p) return;
  p.out.gain.setTargetAtTime(0, p.ctx.currentTime, 0.3);
  window.setTimeout(() => inGame && p.el.pause(), 1200);
}

/** Sair da partida: pára o suspense e volta a música da pasta (outra ao calhas, para não repetir). */
export function leaveGameMusic() {
  if (!inGame || leaveTimer) return;
  leaveTimer = window.setTimeout(leaveNow, LEAVE_DELAY_MS);
}

function leaveNow() {
  leaveTimer = 0;
  inGame = false;
  mood = null;
  stopSuspense();
  const p = player;
  if (!p) return;
  applyMood();
  const now = p.ctx.currentTime;
  p.out.gain.cancelScheduledValues(now);
  p.out.gain.setValueAtTime(0, now);
  playTrack(p, randomTrack(p.missing, p.track));
  p.out.gain.setTargetAtTime(musicEnabled() ? MUSIC_VOLUME : 0, now + 0.05, 0.8);
}

/** A música já está a tocar? (o splash não precisa de aparecer outra vez) */
export function musicStarted(): boolean {
  return player !== null;
}
