/**
 * Constrói a geometria urbana de Talatona a partir do MapDef (@maka/shared):
 * prédios de 2 a 4 andares (coral, creme, tijolo, carmesim e pedra) com terraços verdes,
 * trepadeiras a cair das fachadas, caixas d'água em pilares, painéis solares, outdoors,
 * toldos listrados, passeios elevados, faixas brancas e o viaduto elevado do metro com carruagens.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { makeRng, type MapDef, type Obstacle, type Point, type Rect } from "@maka/shared";

export const TALATONA_SUN_DIR = new THREE.Vector3(-0.6, 1.0, -0.4).normalize();

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
const ICO = new THREE.IcosahedronGeometry(1, 1);

function at(x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")),
    new THREE.Vector3(sx, sy, sz),
  );
}

class Batch {
  parts: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: string | THREE.Color, m: THREE.Matrix4) {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m);
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    const nor = g.getAttribute("normal") as THREE.BufferAttribute;
    const c = new THREE.Color(color);
    const colors = new Float32Array(pos.count * 3);
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
      const nx = Math.abs(nor.getX(i));
      const ny = Math.abs(nor.getY(i));
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (ny > 0.7) {
        uvs[i * 2] = x;
        uvs[i * 2 + 1] = z;
      } else if (nx > 0.7) {
        uvs[i * 2] = z;
        uvs[i * 2 + 1] = y;
      } else {
        uvs[i * 2] = x;
        uvs[i * 2 + 1] = y;
      }
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    this.parts.push(g);
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, color: string | THREE.Color, ry = 0, rx = 0, rz = 0) {
    this.add(BOX, color, at(x, y, z, w, h, d, rx, ry, rz));
  }

  merge(): THREE.BufferGeometry | null {
    if (this.parts.length === 0) return null;
    const g = mergeGeometries(this.parts, false);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    g?.computeBoundingSphere();
    return g;
  }
}

export interface TalatonaGeometry {
  plaster: THREE.BufferGeometry | null;
  concrete: THREE.BufferGeometry | null;
  solid: THREE.BufferGeometry | null;
  glass: THREE.BufferGeometry | null;
  foliage: THREE.BufferGeometry | null;
  shadows: THREE.BufferGeometry | null;
}

interface BuildingTheme {
  wall: string;
  cornice: string;
  base: string;
  awningA: string;
  awningB: string;
  rooftop: "tank" | "solar" | "billboard" | "ac" | "garden";
}

const THEMES: readonly BuildingTheme[] = [
  // Coral-terracota com toldo listrado vermelho/branco (Imagem 1)
  { wall: "#d9624b", cornice: "#f3ece1", base: "#323740", awningA: "#dc2626", awningB: "#f8fafc", rooftop: "ac" },
  // Branco creme moderno com terraço verde e trepadeiras (Imagem 1)
  { wall: "#f2ede4", cornice: "#dcd6ca", base: "#2b3038", awningA: "#1e40af", awningB: "#f8fafc", rooftop: "garden" },
  // Tijolo castanho quente com caixa d'água elevada (Imagem 2)
  { wall: "#a86440", cornice: "#57483d", base: "#362c26", awningA: "#b45309", awningB: "#fef3c7", rooftop: "tank" },
  // Comercial carmesim com outdoor no topo (Imagem 2)
  { wall: "#9e2a2b", cornice: "#3f2e2b", base: "#27272a", awningA: "#991b1b", awningB: "#f1f5f9", rooftop: "billboard" },
  // Pedra urbana cinza/areia com painel solar inclinado (Imagem 1)
  { wall: "#c2bdb4", cornice: "#e7e2d8", base: "#262b33", awningA: "#0284c7", awningB: "#f8fafc", rooftop: "solar" },
];

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

export function buildTalatonaGeometry(map: MapDef): TalatonaGeometry {
  const plaster = new Batch();
  const concrete = new Batch();
  const solid = new Batch();
  const glass = new Batch();
  const foliage = new Batch();
  const shadows = new Batch();
  const r = makeRng(0x7a1a704a);

  // 1. Passeios elevados e lancis sob os quarteirões (onde não passa rua nem praça)
  buildSidewalks(map, concrete, solid);

  // 2. Linhas brancas tracejadas e passadeiras no asfalto
  buildRoadMarkings(map, solid);

  // 3. Prédios multi-andares com janelas, toldos, terraços verdes e trepadeiras
  const houses = map.obstacles.filter((o) => o.kind === "house");
  for (const o of houses) {
    buildUrbanBuilding(o, { plaster, concrete, solid, glass, foliage, shadows }, r, true);
  }

  // 4. Prédios dos arredores (fora do limite jogável para fechar o diorama)
  for (const o of outskirts(map, r)) {
    buildUrbanBuilding(o, { plaster, concrete, solid, glass, foliage, shadows }, r, false);
  }

  // 5. Quiosques (estilo entrada verde do metro da Imagem 2) e bancas urbanas
  for (const o of map.obstacles) {
    if (o.kind === "kiosk") buildMetroKiosk(o, { concrete, solid, glass, shadows });
    if (o.kind === "stall") buildUrbanStall(o, { solid, shadows });
  }

  // 6. Árvores urbanas e canteiros
  for (const t of map.trees) {
    buildUrbanTree(t, concrete, solid, foliage, shadows, r);
  }

  // 7. Viaduto elevado do metro + carruagens na avenida norte (z = -27, Imagem 2)
  buildElevatedMetro(map, concrete, solid, glass, shadows);

  return {
    plaster: plaster.merge(),
    concrete: concrete.merge(),
    solid: solid.merge(),
    glass: glass.merge(),
    foliage: foliage.merge(),
    shadows: shadows.merge(),
  };
}

function overlapsRect(a: Rect, b: Rect, pad = 0): boolean {
  return (
    Math.abs(a.x - b.x) * 2 < a.width + b.width + pad * 2 &&
    Math.abs(a.z - b.z) * 2 < a.depth + b.depth + pad * 2
  );
}

function buildSidewalks(map: MapDef, concrete: Batch, solid: Batch) {
  const b = map.bounds;
  const xStreets = map.streets.filter((s) => s.width > s.depth * 2).sort((a, c) => a.z - c.z);
  const zStreets = map.streets.filter((s) => s.depth > s.width * 2).sort((a, c) => a.x - c.x);

  const zGaps: Array<[number, number]> = [];
  let curZ = b.minZ;
  for (const s of xStreets) {
    const a = s.z - s.depth / 2;
    if (a > curZ) zGaps.push([curZ, a]);
    curZ = Math.max(curZ, s.z + s.depth / 2);
  }
  if (curZ < b.maxZ) zGaps.push([curZ, b.maxZ]);

  const xGaps: Array<[number, number]> = [];
  let curX = b.minX;
  for (const s of zStreets) {
    const a = s.x - s.width / 2;
    if (a > curX) xGaps.push([curX, a]);
    curX = Math.max(curX, s.x + s.width / 2);
  }
  if (curX < b.maxX) xGaps.push([curX, b.maxX]);

  for (const [x0, x1] of xGaps) {
    for (const [z0, z1] of zGaps) {
      const w = x1 - x0;
      const d = z1 - z0;
      if (w < 2 || d < 2) continue;
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      if (map.plaza && overlapsRect({ x: cx, z: cz, width: w, depth: d }, map.plaza)) continue;
      concrete.box(w, 0.08, d, cx, 0.04, cz, "#d4d0c7");
      solid.box(w + 0.08, 0.06, 0.16, cx, 0.03, z0 + 0.08, "#94a3b8");
      solid.box(w + 0.08, 0.06, 0.16, cx, 0.03, z1 - 0.08, "#94a3b8");
    }
  }
}

function buildRoadMarkings(map: MapDef, solid: Batch) {
  const xStreets = map.streets.filter((s) => s.width > s.depth * 2);
  const zStreets = map.streets.filter((s) => s.depth > s.width * 2);

  for (const s of xStreets) {
    for (let x = map.bounds.minX - 6; x <= map.bounds.maxX + 6; x += 5) {
      const inCross = zStreets.some((zs) => Math.abs(x - zs.x) < zs.width / 2 + 1.4);
      if (inCross) continue;
      solid.box(2.2, 0.02, 0.16, x, 0.035, s.z, "#f1f5f9");
    }
  }

  for (const s of zStreets) {
    for (let z = map.bounds.minZ - 2; z <= 22; z += 5) {
      const inCross = xStreets.some((xs) => Math.abs(z - xs.z) < xs.depth / 2 + 1.4);
      if (inCross) continue;
      solid.box(0.16, 0.02, 2.2, s.x, 0.035, z, "#f1f5f9");
    }
  }

  // Passadeiras brancas perto dos cruzamentos principais
  for (const xs of xStreets) {
    for (const zs of zStreets) {
      for (const side of [-1, 1]) {
        const px = zs.x + side * (zs.width / 2 + 1.2);
        for (let dz = -xs.depth / 2 + 0.8; dz <= xs.depth / 2 - 0.8; dz += 0.9) {
          solid.box(1.5, 0.02, 0.38, px, 0.035, xs.z + dz, "#f8fafc");
        }
      }
    }
  }
}

function buildUrbanBuilding(
  o: Obstacle,
  b: { plaster: Batch; concrete: Batch; solid: Batch; glass: Batch; foliage: Batch; shadows: Batch },
  r: () => number,
  detail: boolean,
) {
  const h = Math.max(4.6, o.look?.height ?? 6.4);
  const theme = THEMES[hashStr(o.id) % THEMES.length]!;
  const wallColor = theme.wall;

  // Corpo do prédio + rodapé comercial escuro + cornija superior
  b.plaster.box(o.width, h, o.depth, o.x, h / 2, o.z, wallColor);
  b.solid.box(o.width + 0.06, 2.1, o.depth + 0.06, o.x, 1.05, o.z, theme.base);
  b.concrete.box(o.width + 0.24, 0.34, o.depth + 0.24, o.x, h + 0.12, o.z, theme.cornice);

  // Sombra projectada no chão
  const sx = -TALATONA_SUN_DIR.x / TALATONA_SUN_DIR.y;
  const sz = -TALATONA_SUN_DIR.z / TALATONA_SUN_DIR.y;
  const len = Math.min(h * 0.72, 4.4);
  b.shadows.box(
    o.width + len * Math.abs(sx),
    0.01,
    o.depth + len * Math.abs(sz),
    o.x + (sx * len) / 2,
    0.025,
    o.z + (sz * len) / 2,
    "#0f172a",
  );

  const front = o.look?.front ?? "s";
  const fz = front === "n" ? -1 : front === "s" ? 1 : 0;
  const fx = front === "e" ? 1 : front === "w" ? -1 : 0;
  const faceLen = fz !== 0 ? o.width : o.depth;

  const facadeBox = (u: number, y: number, w: number, hh: number, t: number, target: Batch, color: string) => {
    const out = t / 2;
    const x = fz !== 0 ? o.x + u : o.x + fx * (o.width / 2 + out);
    const z = fz !== 0 ? o.z + fz * (o.depth / 2 + out) : o.z + u;
    if (fz !== 0) target.box(w, hh, t, x, y, z, color);
    else target.box(t, hh, w, x, y, z, color);
  };

  // Grelha de janelas em vários andares na fachada principal (e laterais)
  const floors = Math.max(1, Math.floor((h - 2.4) / 2.0));
  const winCols = Math.max(2, Math.floor((faceLen - 0.8) / 1.35));
  for (let f = 0; f < floors; f++) {
    const wy = 3.0 + f * 2.0;
    if (wy + 0.7 > h) break;
    for (let c = 0; c < winCols; c++) {
      const u = ((c + 0.5) / winCols - 0.5) * (faceLen - 0.9);
      facadeBox(u, wy, 0.72, 0.98, 0.08, b.glass, "#1e293b");
      facadeBox(u, wy - 0.54, 0.82, 0.1, 0.14, b.concrete, theme.cornice);
    }
  }

  // Janelas nas laterais (para ficar rico de qualquer ângulo da câmara)
  const sideLen = fz !== 0 ? o.depth : o.width;
  const sideCols = Math.max(1, Math.floor((sideLen - 0.8) / 1.5));
  for (let f = 0; f < floors; f++) {
    const wy = 3.0 + f * 2.0;
    if (wy + 0.7 > h) break;
    for (let c = 0; c < sideCols; c++) {
      const u = ((c + 0.5) / sideCols - 0.5) * (sideLen - 0.9);
      for (const sgn of [-1, 1]) {
        if (fz !== 0) {
          b.glass.box(0.08, 0.98, 0.68, o.x + sgn * (o.width / 2 + 0.04), wy, o.z + u, "#1e293b");
        } else {
          b.glass.box(0.68, 0.98, 0.08, o.x + u, wy, o.z + sgn * (o.depth / 2 + 0.04), "#1e293b");
        }
      }
    }
  }

  if (!detail) return;

  // Loja térrea + toldo listrado na fachada principal
  const shopW = Math.min(faceLen - 0.6, 2.8);
  facadeBox(0, 1.0, shopW * 0.42, 1.9, 0.08, b.glass, "#0f172a");
  const awningSegments = 5;
  const segW = shopW / awningSegments;
  for (let s = 0; s < awningSegments; s++) {
    const u = -shopW / 2 + (s + 0.5) * segW;
    const col = s % 2 === 0 ? theme.awningA : theme.awningB;
    const out = 0.55;
    const x = fz !== 0 ? o.x + u : o.x + fx * (o.width / 2 + out);
    const z = fz !== 0 ? o.z + fz * (o.depth / 2 + out) : o.z + u;
    if (fz !== 0) b.solid.box(segW, 0.14, 1.05, x, 2.15, z, col, 0, fz * 0.25);
    else b.solid.box(1.05, 0.14, segW, x, 2.15, z, col, 0, 0, -fx * 0.25);
  }

  // Telhado verde com arbustos e trepadeiras a cair da borda (estilo Imagem 1)
  const hasGarden = theme.rooftop === "garden" || r() < 0.62;
  if (hasGarden) {
    b.foliage.box(o.width - 0.25, 0.22, o.depth - 0.25, o.x, h + 0.26, o.z, "#72a13b");
    const bushes = 2 + Math.floor(r() * 3);
    for (let k = 0; k < bushes; k++) {
      const bx = o.x + (r() - 0.5) * (o.width - 1.2);
      const bz = o.z + (r() - 0.5) * (o.depth - 1.2);
      const rad = 0.45 + r() * 0.4;
      b.foliage.add(ICO, r() < 0.5 ? "#7db042" : "#5e8f2c", at(bx, h + 0.48, bz, rad, rad * 0.85, rad));
    }
    // Trepadeiras verdes pendentes nas fachadas
    const vineCount = 2 + Math.floor(r() * 3);
    for (let v = 0; v < vineCount; v++) {
      const vu = (r() - 0.5) * (faceLen - 0.8);
      const vh = 0.9 + r() * 1.4;
      facadeBox(vu, h - vh / 2 + 0.2, 0.36 + r() * 0.32, vh, 0.1, b.foliage, r() < 0.5 ? "#72a13b" : "#84b848");
    }
  } else {
    b.solid.box(o.width - 0.2, 0.12, o.depth - 0.2, o.x, h + 0.18, o.z, "#3b3f47");
  }

  // Elementos característicos no topo (Caixa d'água, Painel solar, Outdoor ou AC)
  const ry = h + 0.32;
  if (theme.rooftop === "tank") {
    for (const lx of [-0.45, 0.45]) {
      for (const lz of [-0.45, 0.45]) {
        b.solid.box(0.1, 1.0, 0.1, o.x + lx, ry + 0.5, o.z + lz, "#3f4652");
      }
    }
    b.solid.add(CYL, "#4b5563", at(o.x, ry + 1.45, o.z, 1.15, 1.0, 1.15));
    b.solid.box(1.2, 0.14, 1.2, o.x, ry + 1.0, o.z, "#27272a");
  } else if (theme.rooftop === "billboard") {
    const bw = Math.min(o.width - 0.8, 3.6);
    b.solid.box(0.12, 1.8, 0.12, o.x - bw * 0.38, ry + 0.9, o.z, "#3b3028");
    b.solid.box(0.12, 1.8, 0.12, o.x + bw * 0.38, ry + 0.9, o.z, "#3b3028");
    b.solid.box(bw, 1.45, 0.14, o.x, ry + 1.35, o.z, "#d97706");
    b.solid.box(bw * 0.88, 1.1, 0.18, o.x, ry + 1.35, o.z, "#fef3c7");
  } else if (theme.rooftop === "solar") {
    b.solid.box(1.9, 0.08, 1.25, o.x, ry + 0.45, o.z, "#1e3a5f", 0, 0.35);
    b.solid.box(2.0, 0.12, 0.1, o.x, ry + 0.25, o.z, "#64748b");
  } else {
    b.concrete.box(1.1, 0.65, 0.95, o.x + (r() - 0.5) * 0.8, ry + 0.32, o.z, "#9ca3af");
    b.solid.box(0.45, 0.38, 0.45, o.x - 0.6, ry + 0.19, o.z + 0.4, "#64748b");
  }
}

function outskirts(map: MapDef, r: () => number): Obstacle[] {
  const b = map.bounds;
  const out: Obstacle[] = [];
  let n = 0;
  for (let x = b.minX - 6; x <= b.maxX + 6; x += 9) {
    if (Math.abs(x - 31) < 5) continue;
    out.push(
      { id: `out-n-${n++}`, kind: "house", x, z: b.minZ - 7, width: 6.5 + r() * 2, depth: 5.5, look: { height: 6 + r() * 3, front: "s" } },
      { id: `out-s-${n++}`, kind: "house", x, z: b.maxZ + 7, width: 6.5 + r() * 2, depth: 5.5, look: { height: 5.5 + r() * 2.5, front: "n" } },
    );
  }
  for (let z = b.minZ; z <= b.maxZ; z += 9.5) {
    if (Math.abs(z - 28) < 6) continue;
    out.push(
      { id: `out-w-${n++}`, kind: "house", x: b.minX - 7, z, width: 5.5, depth: 6.5 + r() * 2, look: { height: 6 + r() * 2.5, front: "e" } },
      { id: `out-e-${n++}`, kind: "house", x: b.maxX + 7, z, width: 5.5, depth: 6.5 + r() * 2, look: { height: 6 + r() * 2.5, front: "w" } },
    );
  }
  return out;
}

function buildMetroKiosk(
  o: Obstacle,
  b: { concrete: Batch; solid: Batch; glass: Batch; shadows: Batch },
) {
  // Quiosque estilo entrada de metro inclinada verde-oliva (Imagem 2)
  b.concrete.box(o.width + 0.3, 0.25, o.depth + 0.3, o.x, 0.125, o.z, "#cbd5e1");
  b.solid.box(o.width, 1.5, o.depth, o.x, 0.9, o.z, "#3f5c45");
  b.solid.box(o.width + 0.2, 0.14, o.depth + 0.25, o.x, 1.85, o.z, "#4d7054", 0, -0.22);
  b.glass.box(o.width * 0.72, 1.0, o.depth + 0.06, o.x, 0.9, o.z, "#0f172a");
  b.shadows.box(o.width + 0.8, 0.01, o.depth + 0.8, o.x + 0.4, 0.025, o.z + 0.4, "#0f172a");
}

function buildUrbanStall(o: Obstacle, b: { solid: Batch; shadows: Batch }) {
  b.solid.box(o.width, 0.9, o.depth, o.x, 0.45, o.z, "#78350f");
  b.solid.box(o.width + 0.3, 0.12, o.depth + 0.3, o.x, 2.1, o.z, "#0284c7");
  for (const sx of [-o.width * 0.42, o.width * 0.42]) {
    b.solid.box(0.08, 2.0, 0.08, o.x + sx, 1.0, o.z, "#475569");
  }
  b.shadows.box(o.width + 0.5, 0.01, o.depth + 0.5, o.x + 0.3, 0.025, o.z + 0.3, "#0f172a");
}

function buildUrbanTree(p: Point, concrete: Batch, solid: Batch, foliage: Batch, shadows: Batch, r: () => number) {
  concrete.box(1.5, 0.16, 1.5, p.x, 0.08, p.z, "#cbd5e1");
  solid.add(CYL, "#6b4423", at(p.x, 1.35, p.z, 0.36, 2.7, 0.36));
  const green = r() < 0.5 ? "#5c8f32" : "#6ca13d";
  foliage.add(ICO, green, at(p.x, 3.2, p.z, 1.5, 1.25, 1.5));
  foliage.add(ICO, "#7eb548", at(p.x + 0.5, 2.8, p.z - 0.3, 1.0, 0.9, 1.0));
  shadows.add(CYL, "#0f172a", at(p.x + 1.0, 0.025, p.z + 0.8, 2.8, 0.01, 2.8));
}

function buildElevatedMetro(
  map: MapDef,
  concrete: Batch,
  solid: Batch,
  glass: Batch,
  shadows: Batch,
) {
  const z = -27; // avenida norte (longe dos cruzamentos e longe da zona de combate central)
  const deckY = 6.2;
  const spanW = 108;

  // Estrutura e trilhos do viaduto
  concrete.box(spanW, 0.45, 3.4, 0, deckY, z, "#94a3b8");
  solid.box(spanW, 0.55, 0.22, 0, deckY + 0.15, z - 1.65, "#3f5c45");
  solid.box(spanW, 0.55, 0.22, 0, deckY + 0.15, z + 1.65, "#3f5c45");
  solid.box(spanW, 0.08, 0.14, 0, deckY + 0.26, z - 0.65, "#475569");
  solid.box(spanW, 0.08, 0.14, 0, deckY + 0.26, z + 0.65, "#475569");

  // Pilares na berma norte da rua (fora da faixa de passagem)
  for (let x = -44; x <= 44; x += 13) {
    if (Math.abs(x - 31) < 4) continue;
    const pz = z - 2.6;
    solid.box(0.45, deckY, 0.45, x, deckY / 2, pz, "#3f5c45");
    solid.box(0.4, 0.5, 2.8, x, deckY - 0.35, z - 1.3, "#3f5c45");
    concrete.box(0.8, 0.2, 0.8, x, 0.1, pz, "#cbd5e1");
  }

  // Sombra da ponte sobre a avenida norte
  shadows.box(spanW, 0.01, 3.6, 1.8, 0.03, z + 1.4, "#0f172a");

  // 2 carruagens de metro pintadas com riscas azuis/vermelhas e graffiti estilizado (Imagem 2)
  for (const carX of [-11.5, -1.2]) {
    const cy = deckY + 1.55;
    solid.box(9.4, 2.3, 2.4, carX, cy, z, "#d8dce0");
    solid.box(9.6, 0.22, 2.48, carX, cy - 1.0, z, "#2563eb");
    solid.box(3.2, 0.45, 2.46, carX + 1.4, cy - 0.3, z, "#dc2626");
    solid.box(1.8, 0.35, 2.46, carX - 2.1, cy - 0.25, z, "#0284c7");
    for (let wx = -3.6; wx <= 3.6; wx += 1.44) {
      glass.box(0.95, 0.85, 2.46, carX + wx, cy + 0.2, z, "#1e293b");
    }
    solid.box(2.2, 0.28, 1.4, carX - 2.2, cy + 1.28, z, "#64748b");
    solid.box(2.2, 0.28, 1.4, carX + 2.2, cy + 1.28, z, "#64748b");
  }
  void map;
}
