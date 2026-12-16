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
    g.globalAlpha = 0.14 + r() * 0.32;
    const rad = 0.5 + r() * maxR;
    g.beginPath();
    g.arc(r() * size, r() * size, rad, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

/** Terra vermelha realista de Luanda (musseque), com cascalho, poeira seca e manchas húmidas. */
export function dirtTexture() {
  return canvasTex(
    256,
    (g, r) => {
      g.fillStyle = "#944d2f";
      g.fillRect(0, 0, 256, 256);
      speckle(g, r, 950, 256, ["#814127", "#a65b3a", "#713820", "#b36b48", "#8d492c"], 6.5);
      speckle(g, r, 420, 256, ["#c99672", "#592b18", "#d6ad8c"], 1.4);
    },
    11,
    4,
  );
}

/** Rua de terra batida compactada, com marcas de pneus e poeira nas bermas. */
export function streetDirtTexture() {
  return canvasTex(
    256,
    (g, r) => {
      g.fillStyle = "#a6653f";
      g.fillRect(0, 0, 256, 256);
      speckle(g, r, 750, 256, ["#935634", "#b87952", "#834b2c", "#c3865f"], 7);
      // sulcos de pneus ao longo de V
      g.globalAlpha = 0.22;
      g.fillStyle = "#66341d";
      for (const x of [64, 84, 172, 192]) g.fillRect(x + (r() - 0.5) * 6, 0, 8, 256);
      g.globalAlpha = 1;
      speckle(g, r, 320, 256, ["#d2a480", "#5b2d18"], 1.3);
    },
    12,
    6,
  );
}

/** Asfalto gasto realista, com agregado fino, rachaduras de alcatrão, desgaste de pneus e poeira vermelha nas bermas. */
export function asphaltTexture() {
  return canvasTex(
    256,
    (g, r) => {
      g.fillStyle = "#34373d";
      g.fillRect(0, 0, 256, 256);
      speckle(g, r, 1800, 256, ["#292c31", "#44484f", "#222428", "#51565e"], 1.8);
      // remendos de alcatrão e desgaste
      for (let i = 0; i < 6; i++) {
        g.fillStyle = r() < 0.5 ? "#26282d" : "#40444b";
        g.globalAlpha = 0.58;
        g.fillRect(r() * 215, r() * 215, 22 + r() * 44, 14 + r() * 32);
      }
      // rachaduras finas no alcatrão
      g.strokeStyle = "#1b1d21";
      g.lineWidth = 1.2;
      g.globalAlpha = 0.65;
      for (let i = 0; i < 6; i++) {
        let x = r() * 256;
        let y = r() * 256;
        g.beginPath();
        g.moveTo(x, y);
        for (let s = 0; s < 5; s++) {
          x += (r() - 0.5) * 28;
          y += (r() - 0.5) * 28;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      g.globalAlpha = 1;
      // areia vermelha trazida pelo vento
      speckle(g, r, 180, 256, ["#8c5033", "#a46442"], 3.2);
    },
    13,
    8,
  );
}

/** Reboco pintado realista (multiplica pela cor da casa), com textura mineral, humidade e descascados. */
export function plasterTexture() {
  return canvasTex(
    256,
    (g, r) => {
      g.fillStyle = "#e8e5de";
      g.fillRect(0, 0, 256, 256);
      speckle(g, r, 1300, 256, ["#d8d4cc", "#c9c4bb", "#f2efe8", "#bfbab0"], 2.8);
      // escorrências de chuva verticais
      g.globalAlpha = 0.14;
      g.fillStyle = "#6e6154";
      for (let i = 0; i < 12; i++) g.fillRect(r() * 256, 0, 2 + r() * 5, 45 + r() * 130);
      // falhas no reboco com cimento à vista
      g.globalAlpha = 0.55;
      for (let i = 0; i < 4; i++) {
        g.fillStyle = "#9b968d";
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

/** Blocos de cimento à vista realistas (casa por rebocar). */
export function blockTexture() {
  return canvasTex(
    256,
    (g, r) => {
      g.fillStyle = "#87837a";
      g.fillRect(0, 0, 256, 256);
      const bw = 256 / 5;
      const bh = 256 / 10;
      for (let row = 0; row < 10; row++) {
        const off = row % 2 ? bw / 2 : 0;
        for (let col = -1; col < 6; col++) {
          const v = 134 + Math.floor(r() * 26);
          g.fillStyle = `rgb(${v},${v - 3},${v - 9})`;
          g.fillRect(col * bw + off + 2, row * bh + 2, bw - 4, bh - 4);
        }
      }
      speckle(g, r, 600, 256, ["#6e6a61", "#a39e94"], 1.5);
    },
    15,
    2,
  );
}

/** Chapa de zinco galvanizado ondulada realista, com manchas de ferrugem natural. */
export function zincTexture() {
  return canvasTex(
    256,
    (g, r) => {
      const waves = 16;
      for (let x = 0; x < 256; x++) {
        const s = 0.5 + 0.5 * Math.sin((x / 256) * waves * Math.PI * 2);
        const v = Math.round(138 + s * 64);
        g.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
        g.fillRect(x, 0, 1, 256);
      }
      for (let i = 0; i < 30; i++) {
        g.globalAlpha = 0.25 + r() * 0.45;
        g.fillStyle = r() < 0.5 ? "#7d4423" : "#623319";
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

/** Areia de praia realista (Ilha de Luanda), com ondas suaves do vento e conchas. */
export function sandTexture() {
  return canvasTex(
    256,
    (g, r) => {
      g.fillStyle = "#d4b686";
      g.fillRect(0, 0, 256, 256);
      g.globalAlpha = 0.16;
      for (let y = 0; y < 256; y += 16) {
        g.fillStyle = y % 32 === 0 ? "#c3a06f" : "#e3c99d";
        g.fillRect(0, y, 256, 8);
      }
      g.globalAlpha = 1;
      speckle(g, r, 900, 256, ["#be9c6c", "#e4cb9f", "#ad8b5c"], 2.4);
      speckle(g, r, 140, 256, ["#f3ead8", "#8d714b"], 1.1);
    },
    17,
    5,
  );
}

/** Lajes de betão/cimento urbano (passeios, lancis, praça e passagens). */
export function concreteTexture() {
  return canvasTex(
    256,
    (g, r) => {
      g.fillStyle = "#8e8b84";
      g.fillRect(0, 0, 256, 256);
      speckle(g, r, 1100, 256, ["#7a7770", "#a19e96", "#6c6962"], 2.2);
      g.strokeStyle = "#625f58";
      g.lineWidth = 2;
      g.globalAlpha = 0.45;
      for (const p of [0, 128]) {
        g.beginPath();
        g.moveTo(p, 0);
        g.lineTo(p, 256);
        g.moveTo(0, p);
        g.lineTo(256, p);
        g.stroke();
      }
      g.globalAlpha = 1;
    },
    18,
    3,
  );
}
