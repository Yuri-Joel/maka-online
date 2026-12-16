import type { FootwearKind } from "@maka/shared";
import * as THREE from "three";

export type KenneyVariant = "small" | "medium" | "large" | "feminine";
export type ShirtStyle = "tank" | "tee" | "street" | "police" | "zungueira";
export type HairStyle = "fade" | "hightop" | "braids" | "puffs" | "buzz" | "headwrap";

export interface SkinSpec {
  variant: KenneyVariant;
  sex: "male" | "female";
  skin: string;
  shirt: string;
  pants: string;
  shoes: string;
  hair: string;
  footwear: FootwearKind;
  shorts: boolean;
  camo: boolean;
  shirtStyle: ShirtStyle;
  hairStyle: HairStyle;
  accentColor?: string;
}

const MAX_CACHE = 64;
const texCache = new Map<string, THREE.CanvasTexture>();

function parseHex(hex: string): [number, number, number] {
  if (!hex) return [128, 128, 128];
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = parseHex(hex);
  if (factor >= 0) {
    return toHex(r + (255 - r) * factor, g + (255 - g) * factor, b + (255 - b) * factor);
  }
  const k = 1 + factor;
  return toHex(r * k, g * k, b * k);
}

function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  return toHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

function isLightColor(hex: string): boolean {
  const [r, g, b] = parseHex(hex);
  return (r * 299 + g * 587 + b * 114) / 1000 > 165;
}

function cacheKey(s: SkinSpec): string {
  return [
    s.variant,
    s.sex,
    s.skin,
    s.shirt,
    s.pants,
    s.shoes,
    s.hair,
    s.footwear,
    s.shorts ? "1" : "0",
    s.camo ? "1" : "0",
    s.shirtStyle,
    s.hairStyle,
    s.accentColor ?? "",
  ].join("|");
}

function drawHeadAndFace(ctx: CanvasRenderingContext2D, s: SkinSpec) {
  const skinBase = s.skin;
  const skinShadow = shadeHex(skinBase, -0.24);
  const skinDeep = shadeHex(skinBase, -0.38);
  const skinLight = shadeHex(skinBase, 0.14);

  // Base da cabeça e pescoço (0..639, 0..490)
  ctx.fillStyle = skinBase;
  ctx.fillRect(0, 0, 640, 490);

  // Sombreamento do pescoço e queixo
  const neckGrad = ctx.createLinearGradient(0, 290, 0, 485);
  neckGrad.addColorStop(0, skinShadow);
  neckGrad.addColorStop(0.35, mixHex(skinBase, skinShadow, 0.45));
  neckGrad.addColorStop(1, skinBase);
  ctx.fillStyle = neckGrad;
  ctx.fillRect(244, 292, 152, 195);

  // Sombra suave da linha do maxilar e orelhas
  ctx.fillStyle = skinShadow;
  ctx.beginPath();
  ctx.ellipse(186, 232, 20, 26, 0, 0, Math.PI * 2);
  ctx.ellipse(455, 232, 20, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = skinDeep;
  ctx.beginPath();
  ctx.ellipse(186, 234, 10, 14, 0, 0, Math.PI * 2);
  ctx.ellipse(455, 234, 10, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  // Bochechas com calor e destaque na testa/maçãs do rosto
  ctx.fillStyle = mixHex(skinLight, "#d97757", 0.22);
  ctx.globalAlpha = 0.26;
  ctx.beginPath();
  ctx.ellipse(252, 248, 22, 13, 0, 0, Math.PI * 2);
  ctx.ellipse(390, 248, 22, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Olhos expressivos (287, 220) e (356, 220)
  const eyeScale = s.variant === "small" || s.variant === "medium" ? 1.12 : 1.0;
  for (const [ex, dir] of [
    [287, -1],
    [356, 1],
  ] as const) {
    // Esclera branca
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.ellipse(ex, 220, 15 * eyeScale, 12.5 * eyeScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Íris castanha escura
    ctx.fillStyle = "#2b1911";
    ctx.beginPath();
    ctx.arc(ex, 221, 9.8 * eyeScale, 0, Math.PI * 2);
    ctx.fill();

    // Pupila
    ctx.fillStyle = "#0b0706";
    ctx.beginPath();
    ctx.arc(ex, 221, 5.4 * eyeScale, 0, Math.PI * 2);
    ctx.fill();

    // Brilho nos olhos
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(ex - 3.2 * eyeScale, 217, 2.7 * eyeScale, 0, Math.PI * 2);
    ctx.fill();

    // Pálpebra superior marcada (estilo mais definido nas mulheres)
    ctx.strokeStyle = "#160d09";
    ctx.lineWidth = s.sex === "female" ? 4.4 : 3.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.ellipse(ex, 220, 15.5 * eyeScale, 12.5 * eyeScale, 0, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();

    if (s.sex === "female") {
      ctx.beginPath();
      ctx.moveTo(ex + dir * 13 * eyeScale, 215);
      ctx.lineTo(ex + dir * 20 * eyeScale, 210);
      ctx.stroke();
    }
  }

  // Sobrancelhas expressivas
  ctx.strokeStyle = "#140d0a";
  ctx.lineWidth = s.sex === "female" ? 5.2 : 7.0;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(268, 198);
  ctx.quadraticCurveTo(286, 191, 303, 197);
  ctx.moveTo(339, 197);
  ctx.quadraticCurveTo(356, 191, 374, 198);
  ctx.stroke();

  // Nariz com ponte de luz e sombra inferior
  ctx.fillStyle = skinLight;
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  ctx.ellipse(322, 234, 4.5, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.fillStyle = skinShadow;
  ctx.beginPath();
  ctx.ellipse(322, 246, 11, 6.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Boca confiante / sorriso ligeiro
  const lipColor = mixHex(skinDeep, "#7f3330", 0.45);
  ctx.fillStyle = lipColor;
  ctx.beginPath();
  ctx.ellipse(322, 267, 17, 6.5, 0, 0, Math.PI);
  ctx.fill();
  ctx.strokeStyle = skinDeep;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(306, 265);
  ctx.quadraticCurveTo(322, 271, 338, 265);
  ctx.stroke();

  // Cabelo / Lenço / Fade
  const hairCol = s.hairStyle === "headwrap" ? s.hair : "#161110";
  const hairHighlight = shadeHex(hairCol, 0.22);

  // Parte superior e traseira da cabeça
  ctx.fillStyle = hairCol;
  ctx.fillRect(0, 0, 640, 152);
  // Laterais / têmporas e parte de trás
  ctx.fillRect(0, 150, 176, 165);
  ctx.fillRect(464, 150, 176, 165);
  ctx.fillRect(176, 150, 44, 52);
  ctx.fillRect(420, 150, 44, 52);

  if (s.hairStyle === "headwrap") {
    // Capulana na testa (zungueira / lenço feminino)
    ctx.fillStyle = s.hair;
    ctx.fillRect(175, 128, 290, 56);
    const stripeCol = s.accentColor ?? "#FFD100";
    ctx.fillStyle = stripeCol;
    for (let x = 0; x < 640; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 168);
      ctx.lineTo(x + 20, 136);
      ctx.lineTo(x + 40, 168);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 120, 640, 6);
  } else {
    // Corte bem marcado na testa + patilhas
    ctx.fillStyle = hairCol;
    if (s.hairStyle === "braids" || s.hairStyle === "puffs") {
      ctx.beginPath();
      ctx.moveTo(212, 162);
      ctx.quadraticCurveTo(322, 146, 430, 162);
      ctx.lineTo(430, 120);
      ctx.lineTo(212, 120);
      ctx.closePath();
      ctx.fill();
      // Riscos das tranças
      ctx.strokeStyle = hairHighlight;
      ctx.lineWidth = 4;
      for (let x = 60; x < 580; x += 26) {
        ctx.beginPath();
        ctx.moveTo(x, 8);
        ctx.lineTo(x + 6, 148);
        ctx.stroke();
      }
    } else {
      // Corte régua angolano (line-up limpo + degradê lateral)
      ctx.fillRect(212, 140, 220, 26);
      ctx.fillStyle = shadeHex(skinShadow, -0.15);
      ctx.fillRect(170, 200, 16, 48);
      ctx.fillRect(454, 200, 16, 48);
      // Textura de caracolinho no topo
      ctx.fillStyle = hairHighlight;
      for (let y = 18; y < 146; y += 20) {
        for (let x = (y % 40 === 0 ? 16 : 26); x < 620; x += 26) {
          ctx.beginPath();
          ctx.arc(x, y, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
}

function drawTorsoAndArms(ctx: CanvasRenderingContext2D, s: SkinSpec) {
  const skinBase = s.skin;
  const skinShadow = shadeHex(skinBase, -0.2);
  const shirtBase = s.shirtStyle === "police" ? "#13294B" : s.shirt;
  const shirtDark = shadeHex(shirtBase, -0.24);
  const shirtLight = shadeHex(shirtBase, 0.16);

  // Fundo base de pele para todo o bloco tronco/braços (0..639, 490..1024)
  ctx.fillStyle = skinBase;
  ctx.fillRect(0, 490, 640, 534);

  // Sombreamento leve dos braços (0..152 e 486..639)
  ctx.fillStyle = skinShadow;
  ctx.fillRect(0, 740, 92, 18);
  ctx.fillRect(548, 740, 92, 18);

  if (s.shirtStyle === "tank") {
    // Camisola sem mangas (regata): tronco coberto, braços em pele
    ctx.fillStyle = shirtBase;
    ctx.fillRect(152, 490, 334, 534);

    // Sombras laterais da camisola
    ctx.fillStyle = shirtDark;
    ctx.fillRect(152, 490, 28, 534);
    ctx.fillRect(458, 490, 28, 534);

    // Decote fundo frontal (pele no peito superior)
    ctx.fillStyle = skinBase;
    ctx.beginPath();
    ctx.ellipse(320, 765, 62, 68, 0, 0, Math.PI * 2);
    ctx.fill();

    // Debrum canelado da gola e cavas
    const trim = isLightColor(shirtBase) ? "#0057B8" : "#FFD100";
    ctx.strokeStyle = trim;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.ellipse(320, 765, 65, 71, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Faixa desportiva no peito
    ctx.fillStyle = trim;
    ctx.fillRect(210, 882, 220, 24);
    ctx.fillStyle = shirtLight;
    ctx.fillRect(210, 912, 220, 8);

    // Decote traseiro
    ctx.fillStyle = skinBase;
    ctx.beginPath();
    ctx.ellipse(320, 685, 50, 38, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (s.shirtStyle === "police") {
    // Farda oficial da polícia
    ctx.fillStyle = shirtBase;
    ctx.fillRect(152, 490, 334, 534);
    // Mangas curtas
    ctx.fillRect(92, 490, 60, 534);
    ctx.fillRect(486, 490, 60, 534);

    // Punho das mangas + crachá de manga azul/ouro
    ctx.fillStyle = "#0B1933";
    ctx.fillRect(92, 490, 10, 534);
    ctx.fillRect(536, 490, 10, 534);
    ctx.fillStyle = "#FFD100";
    ctx.fillRect(112, 690, 22, 28);
    ctx.fillRect(504, 690, 22, 28);

    // Gola aberta + camisa branca interior
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.moveTo(286, 738);
    ctx.lineTo(354, 738);
    ctx.lineTo(320, 818);
    ctx.closePath();
    ctx.fill();

    // Carcela central + botões metálicos
    ctx.fillStyle = shirtDark;
    ctx.fillRect(311, 808, 18, 216);
    ctx.fillStyle = "#cbd5e1";
    for (const by of [838, 882, 926, 970]) {
      ctx.beginPath();
      ctx.arc(320, by, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dois bolsos no peito
    ctx.fillStyle = shirtDark;
    ctx.fillRect(216, 876, 68, 60);
    ctx.fillRect(356, 876, 68, 60);
    ctx.fillStyle = shirtLight;
    ctx.fillRect(216, 876, 68, 14);
    ctx.fillRect(356, 876, 68, 14);

    // Distintivo prateado/dourado no peito esquerdo
    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.arc(390, 846, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#FFD100";
    ctx.beginPath();
    ctx.arc(390, 846, 9, 0, Math.PI * 2);
    ctx.fill();

    // Letreiro POLÍCIA atrás
    ctx.fillStyle = "#0B1933";
    ctx.fillRect(220, 576, 200, 42);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(236, 593, 168, 10);
  } else {
    // T-shirt / Streetwear / Zungueira com mangas curtas
    ctx.fillStyle = shirtBase;
    ctx.fillRect(152, 490, 334, 534);
    ctx.fillRect(92, 490, 60, 534);
    ctx.fillRect(486, 490, 60, 534);

    // Sombras laterais e dobra das mangas
    ctx.fillStyle = shirtDark;
    ctx.fillRect(152, 490, 26, 534);
    ctx.fillRect(460, 490, 26, 534);
    ctx.fillRect(92, 490, 8, 534);
    ctx.fillRect(538, 490, 8, 534);

    // Gola com pele e rebordo contrastante
    ctx.fillStyle = skinBase;
    ctx.beginPath();
    ctx.ellipse(320, 742, 48, 36, 0, 0, Math.PI * 2);
    ctx.fill();

    const trim =
      s.shirtStyle === "zungueira"
        ? "#FFD100"
        : isLightColor(shirtBase)
          ? "#1e293b"
          : "#ffffff";
    ctx.strokeStyle = trim;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.ellipse(320, 742, 51, 39, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (s.shirtStyle === "zungueira") {
      // Bordado tradicional no peito
      ctx.fillStyle = "#E11D48";
      ctx.fillRect(226, 825, 188, 18);
      ctx.fillStyle = "#FFD100";
      for (let x = 236; x <= 398; x += 24) {
        ctx.beginPath();
        ctx.arc(x, 834, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (s.shirtStyle === "street") {
      // Listra streetwear dupla no peito + bolso
      ctx.fillStyle = trim;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(178, 868, 282, 22);
      ctx.fillStyle = s.accentColor ?? "#FFD100";
      ctx.fillRect(178, 894, 282, 10);
      ctx.globalAlpha = 1;
    } else {
      // Tee simples com grafismo limpo no peito
      ctx.fillStyle = isLightColor(shirtBase) ? "#0057B8" : "#FFD100";
      ctx.beginPath();
      ctx.arc(320, 875, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = shirtBase;
      ctx.beginPath();
      ctx.arc(320, 875, 20, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pulseira urbana no pulso esquerdo
    ctx.fillStyle = trim;
    ctx.fillRect(14, 710, 62, 14);
  }
}

function drawHands(ctx: CanvasRenderingContext2D, s: SkinSpec) {
  const skinBase = s.skin;
  const skinShadow = shadeHex(skinBase, -0.2);

  // Área de reserva superior + zona das mãos (824..1024, 134..764 e 639..824, 524..764)
  ctx.fillStyle = skinBase;
  ctx.fillRect(639, 0, 385, 134);
  ctx.fillRect(639, 524, 385, 240);
  ctx.fillRect(824, 134, 200, 390);

  // Sombreamento subtil entre dedos
  ctx.fillStyle = skinShadow;
  ctx.fillRect(639, 640, 385, 10);
  ctx.fillRect(824, 320, 200, 12);

  // Relógio preto para adultos / polícia
  if (s.variant === "large" || s.shirtStyle === "police") {
    ctx.fillStyle = "#111827";
    ctx.fillRect(834, 495, 180, 18);
  }
}

function drawPantsOrShorts(ctx: CanvasRenderingContext2D, s: SkinSpec) {
  const px = 611;
  const py = 764;
  const pw = 413;
  const ph = 260;

  const pantsCol = s.shirtStyle === "police" ? "#0E1C36" : s.pants;
  const pantsDark = shadeHex(pantsCol, -0.28);
  const pantsLight = shadeHex(pantsCol, 0.14);

  if (s.shirtStyle === "zungueira") {
    // Capulana / Samakaka vibrante
    ctx.fillStyle = pantsCol;
    ctx.fillRect(px, py, pw, ph);

    ctx.fillStyle = "#FFD100";
    ctx.fillRect(px, py + 12, pw, 22);
    ctx.fillRect(px, py + 148, pw, 20);

    ctx.fillStyle = "#E11D48";
    for (let x = px + 18; x < 1020; x += 52) {
      ctx.beginPath();
      ctx.moveTo(x, py + 52);
      ctx.lineTo(x + 22, py + 95);
      ctx.lineTo(x, py + 138);
      ctx.lineTo(x - 22, py + 95);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x, py + 95, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#E11D48";
    }

    // Faixa preta de contraste em baixo
    ctx.fillStyle = "#111827";
    ctx.fillRect(px, py + 210, pw, 26);
    return;
  }

  // Fundo total: calças compridas, ou calções + canelas em pele
  const legSplitY = 904;
  ctx.fillStyle = pantsCol;
  ctx.fillRect(px, py, pw, s.shorts ? legSplitY - py : ph);

  if (s.camo) {
    // Padrão tropa / camuflado
    const spots = [
      [645, 815, 34, 18, "#2b361a"],
      [735, 845, 42, 22, "#7c724c"],
      [840, 810, 38, 20, "#232a17"],
      [940, 855, 40, 22, "#7c724c"],
      [680, 935, 44, 24, "#232a17"],
      [810, 955, 46, 22, "#2b361a"],
      [925, 930, 36, 24, "#7c724c"],
    ] as const;
    for (const [cx, cy, rx, ry, col] of spots) {
      if (s.shorts && cy > legSplitY - 12) continue;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Textura vertical de ganga / pano e costuras laterais
    ctx.fillStyle = pantsLight;
    ctx.globalAlpha = 0.25;
    ctx.fillRect(675, py + 55, 68, s.shorts ? 65 : 150);
    ctx.fillRect(885, py + 55, 68, s.shorts ? 65 : 150);
    ctx.globalAlpha = 1;
  }

  if (s.shorts) {
    // Bainha dobrada dos calções
    ctx.fillStyle = pantsDark;
    ctx.fillRect(px, legSplitY - 14, pw, 14);
    // Pernas abaixo do joelho em pele
    ctx.fillStyle = s.skin;
    ctx.fillRect(px, legSplitY, pw, 1024 - legSplitY);
    ctx.fillStyle = shadeHex(s.skin, -0.18);
    ctx.fillRect(px, legSplitY, pw, 8);
  } else {
    // Bainha inferior das calças
    ctx.fillStyle = pantsDark;
    ctx.fillRect(px, 1004, pw, 20);
  }

  // Cinto / cós e fivela
  ctx.fillStyle = s.shirtStyle === "police" ? "#090d16" : "#1f1612";
  ctx.fillRect(px, py, pw, 30);
  ctx.fillStyle = s.shirtStyle === "police" ? "#cbd5e1" : "#d4a017";
  ctx.fillRect(712, py + 4, 28, 22);

  // Bolsos frontais desenhados
  ctx.strokeStyle = pantsDark;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(640, py + 34);
  ctx.quadraticCurveTo(662, py + 70, 692, py + 42);
  ctx.moveTo(760, py + 42);
  ctx.quadraticCurveTo(790, py + 70, 812, py + 34);
  ctx.stroke();
}

function drawFootwear(ctx: CanvasRenderingContext2D, s: SkinSpec) {
  // Região dos sapatos: x 639..824, y 134..524
  ctx.fillStyle = s.skin;
  ctx.fillRect(639, 134, 185, 390);

  if (s.shirtStyle === "police") {
    // Botas tácticas pretas
    for (const topY of [150, 324]) {
      ctx.fillStyle = "#111827";
      ctx.fillRect(644, topY, 174, 150);
      ctx.fillStyle = "#030712";
      ctx.fillRect(644, topY + 114, 174, 36);
      ctx.fillStyle = "#475569";
      for (const ly of [topY + 58, topY + 76, topY + 94]) {
        ctx.fillRect(696, ly, 70, 6);
      }
    }
    return;
  }

  if (s.footwear === "chinelos") {
    // Chinelos com pé à mostra + sola colorida + tira em V
    for (const topY of [150, 324]) {
      // Base da sola de borracha
      ctx.fillStyle = shadeHex(s.shoes, -0.25);
      ctx.fillRect(646, topY + 122, 170, 28);
      ctx.fillStyle = s.shoes;
      ctx.fillRect(646, topY + 112, 170, 12);

      // Pé em pele + dedos subtis
      ctx.fillStyle = s.skin;
      ctx.fillRect(648, topY, 166, 112);

      // Tira em V do chinelo
      ctx.strokeStyle = s.shoes;
      ctx.lineWidth = 14;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(676, topY + 92);
      ctx.lineTo(731, topY + 34);
      ctx.lineTo(786, topY + 92);
      ctx.stroke();
    }
    return;
  }

  // Ténis urbanos detalhados (topo y: 151..300, fundo y: 325..475)
  const shoeMain = s.shoes;
  const shoeDark = shadeHex(shoeMain, -0.25);
  const laceColor = isLightColor(shoeMain) ? "#1e293b" : "#ffffff";

  for (const topY of [150, 324]) {
    ctx.fillStyle = shoeMain;
    ctx.fillRect(644, topY, 174, 124);

    // Biqueira branca clássica + calcanhar
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(644, topY, 174, 34);
    ctx.fillStyle = shoeDark;
    ctx.fillRect(644, topY + 96, 174, 28);

    // Sola de borracha branca
    ctx.fillStyle = "#f1f5f9";
    ctx.fillRect(644, topY + 124, 174, 26);
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(644, topY + 142, 174, 8);

    // 3 atacadores nítidos
    ctx.fillStyle = laceColor;
    for (const ly of [topY + 58, topY + 74, topY + 90]) {
      ctx.fillRect(694, ly, 74, 7);
    }
  }
}

export function getKenneySkinTexture(spec: SkinSpec): THREE.CanvasTexture {
  const key = cacheKey(spec);
  const existing = texCache.get(key);
  if (existing) {
    // Renovar posição LRU
    texCache.delete(key);
    texCache.set(key, existing);
    return existing;
  }

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.save();
    ctx.scale(0.5, 0.5);
    drawHeadAndFace(ctx, spec);
    drawTorsoAndArms(ctx, spec);
    drawFootwear(ctx, spec);
    drawHands(ctx, spec);
    drawPantsOrShorts(ctx, spec);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;

  if (texCache.size >= MAX_CACHE) {
    const oldestKey = texCache.keys().next().value;
    if (oldestKey !== undefined) {
      texCache.get(oldestKey)?.dispose();
      texCache.delete(oldestKey);
    }
  }
  texCache.set(key, tex);
  return tex;
}
