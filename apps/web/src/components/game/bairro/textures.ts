/**
 * Texturas procedimentais (desenhadas num canvas no arranque): nada para descarregar, bom para rede fraca.
 * Usam coordenadas UV em metros (RepeatWrapping), por isso o padrão tem sempre o mesmo tamanho no mundo.
 */
import * as THREE from "three";
import { makeRng } from "@maka/shared";

function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, seed: number, repeatM: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  draw(g, makeRng(seed));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  // 1 repetição a cada `repeatM` metros
  t.repeat.set(1 / repeatM, 1 / repeatM);
  return t;
}

function speckle(g: CanvasRenderingContext2D, r: () => number, n: number, size: number, colors: string[], maxR: number) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[Math.floor(r() * colors.length)]!;
    g.globalAlpha = 0.15 + r() * 0.35;
    const rad = 0.5 + r() * maxR;
    g.beginPath();
    g.arc(r() * size, r() * size, rad, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

/** Terra vermelha de Luanda (musseque), com pedrinhas e manchas. */
export function dirtTexture() {
  return canvasTex(
    256,
    (g, r) => {
      g.fillStyle = "#b5653d";
      g.fillRect(0, 0, 256, 256);
      speckle(g, r, 900, 256, ["#9c5232", "#c97a4f", "#8a4429", "#d08a5c", "#a65a36"], 6);
      speckle(g, r, 400, 256, ["#e3b08a", "#6e3520", "#f0d0b0"], 1.3);
    },
    11,
    4,
  );
}

/** Rua de terra batida: mais clara e gasta, com marcas de pneus. */
export function streetDirtTexture() {
  return canvasTex(
    256,
    (g, r) => {
      g.fillStyle = "#c27a4e";
      g.fillRect(0, 0, 256, 256);
      speckle(g, r, 700, 256, ["#b06a40", "#d4946a", "#a35c36", "#dba27a"], 7);
      // sulcos dos pneus ao longo de V
      g.globalAlpha = 0.18;
      g.fillStyle = "#7a3c22";
      for (const x of [64, 84, 172, 192]) g.fillRect(x + (r() - 0.5) * 6, 0, 7, 256);
      g.globalAlpha = 1;
      speckle(g, r, 300, 256, ["#f1d3b4", "#6b3420"], 1.2);
    },
    12,
    6,
  );
}

/** Asfalto velho, remendado, com a linha amarela meio apagada. */
export function asphaltTexture() {
  return canvasTex(
    256,
    (g, r) => {
      g.fillStyle = "#4a4a4c";
      g.fillRect(0, 0, 256, 256);
      speckle(g, r, 1600, 256, ["#3a3a3c", "#5e5e60", "#2f2f31", "#6a6a6a"], 2);
      // remendos e buracos
      for (let i = 0; i < 5; i++) {
        g.fillStyle = r() < 0.5 ? "#353537" : "#57575a";
        g.globalAlpha = 0.6;
        g.fillRect(r() * 220, r() * 220, 20 + r() * 40, 14 + r() * 30);
      }
      g.globalAlpha = 1;
      // areia vermelha que o vento trouxe
      speckle(g, r, 220, 256, ["#a8623e", "#c27a4e"], 4);
    },
    13,
    8,
  );
}

/** Reboco pintado: claro (multiplica pela cor da casa), com manchas de humidade e falhas. */
export function plasterTexture() {
  return canvasTex(
    256,
    (g, r) => {
      g.fillStyle = "#f2f2f2";
      g.fillRect(0, 0, 256, 256);
      speckle(g, r, 1200, 256, ["#e0e0e0", "#d2d2d2", "#ffffff", "#c8c8c8"], 3);
      // escorrências verticais
      g.globalAlpha = 0.12;
      g.fillStyle = "#7a6a5a";
      for (let i = 0; i < 10; i++) g.fillRect(r() * 256, 0, 2 + r() * 5, 40 + r() * 120);
      // falhas no reboco (bloco à vista)
      g.globalAlpha = 0.5;
      for (let i = 0; i < 4; i++) {
        g.fillStyle = "#a9a49c";
        g.beginPath();
        g.ellipse(r() * 256, 80 + r() * 176, 8 + r() * 20, 6 + r() * 12, r(), 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    },
    14,
    3,
  );
}

/** Blocos de cimento à vista (casa por acabar). */
export function blockTexture() {
  return canvasTex(
    256,
    (g, r) => {
      g.fillStyle = "#9a958c";
      g.fillRect(0, 0, 256, 256);
      // 40 × 20 cm por bloco: a textura cobre 2 m → 5 × 10 blocos
      const bw = 256 / 5;
      const bh = 256 / 10;
      for (let row = 0; row < 10; row++) {
        const off = row % 2 ? bw / 2 : 0;
        for (let col = -1; col < 6; col++) {
          const v = 140 + Math.floor(r() * 30);
          g.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
          g.fillRect(col * bw + off + 2, row * bh + 2, bw - 4, bh - 4);
        }
      }
      speckle(g, r, 500, 256, ["#7d786f", "#b5b0a6"], 1.5);
    },
    15,
    2,
  );
}

/** Chapa de zinco ondulada, com ferrugem. Ondas ao longo de U. */
export function zincTexture() {
  return canvasTex(
    256,
    (g, r) => {
      const waves = 16; // a textura cobre 2 m → ondas de 12,5 cm
      for (let x = 0; x < 256; x++) {
        const s = 0.5 + 0.5 * Math.sin((x / 256) * waves * Math.PI * 2);
        const v = Math.round(150 + s * 70);
        g.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
        g.fillRect(x, 0, 1, 256);
      }
      // ferrugem
      for (let i = 0; i < 26; i++) {
        g.globalAlpha = 0.25 + r() * 0.45;
        g.fillStyle = r() < 0.5 ? "#8a4b22" : "#a5602c";
        g.beginPath();
        g.ellipse(r() * 256, r() * 256, 6 + r() * 30, 4 + r() * 18, r() * 3, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    },
    16,
    2,
  );
}
