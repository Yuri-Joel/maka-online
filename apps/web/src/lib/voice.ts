/**
 * Frases gravadas (a voz do bairro): ficheiros .mp3 em public/sounds/voz/, com os nomes de VOICE_LINES.
 * Cada momento pode ter várias versões (ko-1.mp3, ko-2.mp3, …): escolhe-se uma ao acaso.
 * O que não existir fica em silêncio (não dá erro): é só gravar e pôr lá o ficheiro com o nome certo.
 * A lista do que gravar está em public/sounds/voz/LEIA-ME.md.
 */
import { audio } from "./fx";
import { duckMusic } from "./music";

export type VoiceMoment = "ko" | "eliminado" | "aura" | "policia" | "sic" | "militares" | "preso" | "resgate" | "vitoria" | "derrota" | "tiro";

/** quantas versões procurar de cada frase (ko-1.mp3 … ko-N.mp3) */
const VARIANTS = 4;
/** não falar por cima de si próprio */
const MIN_GAP_MS = 1800;

const cache = new Map<string, AudioBuffer | null>();
const loading = new Map<string, Promise<AudioBuffer | null>>();
let lastAt = 0;

async function load(file: string): Promise<AudioBuffer | null> {
  if (cache.has(file)) return cache.get(file)!;
  const pending = loading.get(file);
  if (pending) return pending;
  const a = audio();
  if (!a) return null;
  const p = fetch(`/sounds/voz/${file}`)
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .then((buf) => (buf ? a.decodeAudioData(buf) : null))
    .catch(() => null)
    .then((b) => {
      cache.set(file, b);
      loading.delete(file);
      return b;
    });
  loading.set(file, p);
  return p;
}

/** Procura as versões que existem de um momento (só da primeira vez; depois fica em memória). */
async function variants(moment: VoiceMoment): Promise<AudioBuffer[]> {
  // todas de uma vez, e servem com buracos (só aura-2, sem aura-1, também toca)
  const all = await Promise.all(Array.from({ length: VARIANTS }, (_, i) => load(`${moment}-${i + 1}.mp3`)));
  return all.filter((b): b is AudioBuffer => !!b);
}

/** volume médio para onde se puxam todas as gravações (cerca de -21 dB) */
const TARGET_RMS = 0.09;
const MAX_BOOST = 3;
const SILENCE = 0.03;
const shape = new WeakMap<AudioBuffer, { offset: number; gain: number }>();

/**
 * Acerto de cada gravação, calculado uma vez: onde começa a voz (salta o silêncio do início, para a frase sair na
 * hora certa) e quanto subir ou baixar o volume (umas gravações ficam mais baixas do que outras).
 */
function shapeOf(b: AudioBuffer): { offset: number; gain: number } {
  const known = shape.get(b);
  if (known) return known;
  const d = b.getChannelData(0);
  let first = d.length;
  let peak = 0;
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    const v = Math.abs(d[i]!);
    if (v > SILENCE && first === d.length) first = i;
    if (v > peak) peak = v;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / Math.max(1, d.length - first));
  const gain = Math.min(MAX_BOOST, rms > 0 ? TARGET_RMS / rms : 1, peak > 0 ? 0.98 / peak : 1);
  const r = { offset: Math.max(0, first / b.sampleRate - 0.02), gain };
  shape.set(b, r);
  return r;
}

/** Diz a frase de um momento (se houver gravação). `force` passa por cima do intervalo mínimo. */
export async function playVoice(moment: VoiceMoment, volume = 1, force = false): Promise<void> {
  const now = performance.now();
  if (!force && now - lastAt < MIN_GAP_MS) return;
  lastAt = now;
  const list = await variants(moment);
  const a = audio();
  if (!a || list.length === 0) return;
  const buf = list[Math.floor(Math.random() * list.length)]!;
  const { offset, gain } = shapeOf(buf);
  const src = a.createBufferSource();
  src.buffer = buf;
  const g = a.createGain();
  g.gain.value = 0.9 * volume * gain;
  src.connect(g).connect(a.destination);
  src.start(0, offset);
  // a música baixa enquanto a frase toca
  duckMusic(Math.max(0.5, buf.duration - offset) + 0.3, 0.25);
}

/** Carrega tudo de antemão (ao entrar na partida), para a primeira frase não sair atrasada. */
export function preloadVoices(): void {
  const all: VoiceMoment[] = ["ko", "eliminado", "aura", "policia", "sic", "militares", "preso", "resgate", "vitoria", "derrota", "tiro"];
  for (const m of all) void variants(m);
}
