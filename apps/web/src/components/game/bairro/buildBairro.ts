/**
 * Constrói a geometria do bairro a partir do MapDef (@maka/shared), juntando tudo em poucas malhas
 * (uma por material), para o telemóvel desenhar o bairro inteiro em ~8 draw calls.
 *
 * Detalhes de Luanda: barrado escuro na base das paredes, chapas de zinco com pedras e pneus por cima,
 * lajes por acabar com ferros à vista, tanques de água e antenas parabólicas nos telhados,
 * grades nas janelas, portas de ferro, bidões amarelos, postes de madeira com puxadas.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { makeRng, type MapDef, type Obstacle, type Point } from "@maka/shared";

export const WALL_COLORS = [
  "#d2b48c", "#dfd5c2", "#7da0b5", "#c88d74", "#d4b362", "#9bb08b",
  "#c6c3bb", "#b87f6d", "#7492a6", "#c29aa7", "#e2dbd0", "#b6aa90",
];
const BARRADO_COLORS = ["#662a20", "#2d4c39", "#243d59", "#4f3426", "#3f4144", "#594b28"];
const DOOR_COLORS = ["#31363c", "#592828", "#273f59", "#444e2b", "#646669", "#1e5355"];
const KIOSK_COLORS = ["#c76123", "#aa2a2a", "#2b7a44", "#225a9c", "#cca226", "#6f3c80", "#1b7882", "#9c2754"];

/** Sol da tarde, a vir de noroeste: as sombras no chão vão para sudeste. */
export const SUN_DIR = new THREE.Vector3(-0.55, 1, -0.35).normalize();

type Part = THREE.BufferGeometry;

class Batch {
  parts: Part[] = [];
  add(geo: THREE.BufferGeometry, color: string | THREE.Color, m: THREE.Matrix4, worldUv = true) {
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
      if (worldUv) {
        // UV em metros, conforme a face: assim as texturas têm sempre a mesma escala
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
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    if (worldUv) g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    else if (!g.getAttribute("uv")) g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    this.parts.push(g);
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: string | THREE.Color, rotY = 0, rotX = 0) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, 0, "YXZ")),
      new THREE.Vector3(1, 1, 1),
    );
    this.add(BOX, color, m.multiply(new THREE.Matrix4().makeScale(w, h, d)));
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

const BOX = new THREE.BoxGeometry(1, 1, 1);
// poucos segmentos: de cima, a 12 m, não se nota (e o telemóvel agradece)
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
const ICO = new THREE.IcosahedronGeometry(1, 1);
const STONE = new THREE.IcosahedronGeometry(1, 0);
const SHARD = new THREE.TetrahedronGeometry(1, 0);
const CONE = new THREE.ConeGeometry(1, 1, 8);
const TORUS = new THREE.TorusGeometry(0.32, 0.12, 3, 8);

function at(x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")),
    new THREE.Vector3(sx, sy, sz),
  );
}

export interface BairroGeometry {
  plaster: THREE.BufferGeometry | null;
  block: THREE.BufferGeometry | null;
  zinc: THREE.BufferGeometry | null;
  solid: THREE.BufferGeometry | null;
  foliage: THREE.BufferGeometry | null;
  shadows: THREE.BufferGeometry | null;
  wires: THREE.BufferGeometry;
}

/** Triângulos do lote "solid" por parte, do último buildBairroGeometry (para medir). */
export const BAIRRO_STATS: { solidTris: Record<string, number> } = { solidTris: {} };

export function buildBairroGeometry(map: MapDef, skipObstacleIds?: ReadonlySet<string>): BairroGeometry {
  const plaster = new Batch();
  const block = new Batch();
  const zinc = new Batch();
  const solid = new Batch();
  const foliage = new Batch();
  const shadows = new Batch();
  const r = makeRng(0xb41220);

  // contagem de triângulos por parte (para afinar o desempenho; ver BAIRRO_STATS)
  const tris = () => solid.parts.reduce((n, g) => n + g.getAttribute("position").count / 3, 0);
  const stats: Record<string, number> = {};
  let before = 0;
  const mark = (k: string) => {
    const now = tris();
    stats[k] = Math.round(now - before);
    before = now;
  };
  const houses = map.obstacles.filter((o) => o.kind === "house");
  for (const o of houses) {
    if (skipObstacleIds?.has(o.id)) {
      houseShadowOnly(o, shadows, r);
      continue;
    }
    house(o, { plaster, block, zinc, solid, shadows }, r);
  }
  mark("casas");
  for (const o of outskirts(map, r)) house(o, { plaster, block, zinc, solid, shadows }, r, false);
  mark("arredores");
  for (const o of map.obstacles) {
    if (o.kind === "kiosk") kiosk(o, { plaster, zinc, solid, shadows }, r);
    if (o.kind === "stall") stall(o, solid, r);
  }
  mark("quiosques e bancas");
  for (const t of map.trees) mangoTree(t, solid, foliage, shadows, r);
  mark("árvores");
  streetClutter(map, solid, r);
  mark("tralha da rua");
  perimeterWall(map, { plaster, block, solid }, r);
  mark("muro");
  const wires = poles(map, houses, solid, r);
  mark("postes");
  BAIRRO_STATS.solidTris = stats;

  return {
    plaster: plaster.merge(),
    block: block.merge(),
    zinc: zinc.merge(),
    solid: solid.merge(),
    foliage: foliage.merge(),
    shadows: shadows.merge(),
    wires,
  };
}

// ── Casas ────────────────────────────────────────────────────────────────

interface HouseBatches {
  plaster: Batch;
  block: Batch;
  zinc: Batch;
  solid: Batch;
  shadows: Batch;
}

/** Sombra no chão para casas substituídas por modelos Kenney 3D. */
function houseShadowOnly(o: Obstacle, shadows: Batch, r: () => number) {
  const h = o.look?.height ?? r() * 0 + 2.8;
  const sx = -SUN_DIR.x / SUN_DIR.y;
  const sz = -SUN_DIR.z / SUN_DIR.y;
  const len = Math.min(h, 3.5);
  shadows.box(
    o.width + len * Math.abs(sx),
    0.01,
    o.depth + len * Math.abs(sz),
    o.x + (sx * len) / 2,
    0.02,
    o.z + (sz * len) / 2,
    "#000000",
  );
}

/** detail: portas, janelas, degraus, pedras e antenas. As casas de fora do muro (só se vêem de longe) vão sem. */
function house(o: Obstacle, b: HouseBatches, r: () => number, detail = true) {
  const look = o.look ?? {};
  const h = look.height ?? 2.8;
  const seed = look.seed ?? r();
  const unfinished = seed < 0.22;
  const wallColor = WALL_COLORS[(look.color ?? 0) % WALL_COLORS.length]!;
  const walls = unfinished ? b.block : b.plaster;
  walls.box(o.width, h, o.depth, o.x, h / 2, o.z, unfinished ? "#ffffff" : wallColor);

  // barrado escuro (ou lama vermelha salpicada nas casas por pintar)
  if (!unfinished && seed > 0.3) {
    const bc = BARRADO_COLORS[Math.floor(seed * 97) % BARRADO_COLORS.length]!;
    b.plaster.box(o.width + 0.04, 0.75, o.depth + 0.04, o.x, 0.375, o.z, bc);
  } else {
    b.plaster.box(o.width + 0.03, 0.35, o.depth + 0.03, o.x, 0.175, o.z, "#9a5434");
  }

  // sombra no chão, deslocada para o lado contrário ao sol
  const sx = -SUN_DIR.x / SUN_DIR.y;
  const sz = -SUN_DIR.z / SUN_DIR.y;
  const len = Math.min(h, 3.5);
  b.shadows.box(o.width + len * Math.abs(sx), 0.01, o.depth + len * Math.abs(sz), o.x + (sx * len) / 2, 0.02, o.z + (sz * len) / 2, "#000000");

  const front = look.front ?? "n";
  const fz = front === "n" ? -1 : front === "s" ? 1 : 0;
  const fx = front === "e" ? 1 : front === "w" ? -1 : 0;
  const faceLen = fz !== 0 ? o.width : o.depth;
  /** ponto na fachada: u ao longo da fachada (-faceLen/2..faceLen/2) */
  const facade = (u: number, y: number, out: number) =>
    fz !== 0
      ? new THREE.Vector3(o.x + u, y, o.z + fz * (o.depth / 2 + out))
      : new THREE.Vector3(o.x + fx * (o.width / 2 + out), y, o.z + u);
  const facadeBox = (u: number, y: number, w: number, hh: number, t: number, color: string) => {
    const p = facade(u, y, t / 2);
    if (fz !== 0) b.solid.box(w, hh, t, p.x, p.y, p.z, color);
    else b.solid.box(t, hh, w, p.x, p.y, p.z, color);
  };

  if (!detail) {
    // de longe: só paredes e telhado
    const roofY = h + 0.12;
    if (look.roof === "slab") b.plaster.box(o.width + 0.2, 0.22, o.depth + 0.2, o.x, h + 0.11, o.z, "#b9b4aa");
    else b.zinc.add(BOX, rustTint(r), at(o.x, roofY, o.z, o.width + 0.5, 0.05, o.depth + 0.5, fz * 0.09, 0, -fx * 0.09), true);
    return;
  }

  // porta de ferro e janelas com grades
  const doorU = (r() - 0.5) * Math.max(0, faceLen - 2.2);
  const doorColor = DOOR_COLORS[Math.floor(r() * DOOR_COLORS.length)]!;
  facadeBox(doorU, 1.0, 0.95, 2.0, 0.06, doorColor);
  facadeBox(doorU, 2.05, 1.05, 0.1, 0.08, "#2b2b2b");
  const floors = h > 5 ? 2 : 1;
  for (let f = 0; f < floors; f++) {
    const y = 1.5 + f * 2.8;
    for (const side of [-1, 1]) {
      const u = doorU + side * (0.95 + 0.6 + r() * 0.4);
      if (Math.abs(u) > faceLen / 2 - 0.6) continue;
      if (f === 0 && r() < 0.25) continue;
      facadeBox(u, y, 0.9, 0.85, 0.04, "#26303a");
      for (const k of [-0.3, -0.1, 0.1, 0.3]) facadeBox(u + k, y, 0.035, 0.85, 0.09, "#c9c9c9");
      facadeBox(u, y + 0.47, 1.0, 0.08, 0.12, unfinished ? "#8d887f" : "#ffffff");
    }
  }

  // degrau à porta e, às vezes, um bidão amarelo ou uma cadeira de plástico
  const step = facade(doorU, 0.08, 0.3);
  if (fz !== 0) b.solid.box(1.3, 0.16, 0.6, step.x, step.y, step.z, "#8d887f");
  else b.solid.box(0.6, 0.16, 1.3, step.x, step.y, step.z, "#8d887f");
  if (r() < 0.35) {
    const p = facade(doorU + (r() < 0.5 ? -1 : 1) * 0.9, 0.3, 0.3);
    b.solid.box(0.32, 0.45, 0.22, p.x, 0.225, p.z, "#f2c200", r());
    b.solid.box(0.08, 0.08, 0.08, p.x, 0.49, p.z, "#c23b22");
  } else if (r() < 0.2) {
    const p = facade(doorU + 1.2, 0.3, 0.45);
    const col = r() < 0.5 ? "#e8e8e8" : "#d62828";
    b.solid.box(0.45, 0.05, 0.45, p.x, 0.42, p.z, col);
    b.solid.box(0.45, 0.45, 0.05, p.x, 0.65, p.z + (fz || 0) * 0.2, col);
  }

  // telhado
  if (look.roof === "slab") {
    b.plaster.box(o.width + 0.2, 0.22, o.depth + 0.2, o.x, h + 0.11, o.z, "#b9b4aa");
    // ferros à vista: a casa vai ganhar outro andar "um dia"
    const rebar = "#6b3a22";
    for (const cx of [-1, 1])
      for (const cz of [-1, 1]) {
        const x = o.x + cx * (o.width / 2 - 0.15);
        const z = o.z + cz * (o.depth / 2 - 0.15);
        for (const d of [-0.06, 0.06]) b.solid.box(0.025, 0.9, 0.025, x + d, h + 0.65, z + d, rebar);
      }
    if (r() < 0.5) {
      // meia parede do andar de cima por acabar
      const ww = o.width * (0.4 + r() * 0.4);
      b.block.box(ww, 0.6 + r() * 0.8, 0.2, o.x - o.width / 2 + ww / 2 + 0.1, h + 0.6, o.z + (o.depth / 2 - 0.2) * (r() < 0.5 ? -1 : 1), "#ffffff");
    }
  } else {
    // zinco com um pouco de inclinação para trás e beirado
    const tilt = 0.09;
    const ow = o.width + 0.5;
    const od = o.depth + 0.5;
    const rx = fz !== 0 ? fz * tilt : 0;
    const rz = fx !== 0 ? -fx * tilt : 0;
    const roofY = h + 0.12;
    const m = at(o.x, roofY, o.z, ow, 0.05, od, rx, 0, rz);
    b.zinc.add(BOX, rustTint(r), m.multiply(new THREE.Matrix4()), true);
    // pedras e pneus para o vento não levar a chapa
    const n = 2 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) {
      const px = o.x + (r() - 0.5) * (o.width - 0.6);
      const pz = o.z + (r() - 0.5) * (o.depth - 0.6);
      const py = roofY + 0.12 + (fz !== 0 ? -(pz - o.z) * fz * tilt : (px - o.x) * fx * tilt);
      if (r() < 0.45) b.solid.add(TORUS, "#1e1e1e", at(px, py, pz, 1, 1, 1, Math.PI / 2, 0, 0));
      else b.solid.add(STONE, r() < 0.5 ? "#8d887f" : "#a39b8c", at(px, py, pz, 0.2, 0.15, 0.18));
    }
  }

  const roofTop = h + (look.roof === "slab" ? 0.22 : 0.3);
  // tanque de água (preto ou azul)
  if (r() < 0.35) {
    const tx = o.x + (r() - 0.5) * Math.max(0, o.width - 1.6);
    const tz = o.z + (r() - 0.5) * Math.max(0, o.depth - 1.6);
    const col = r() < 0.6 ? "#1f1f22" : "#2563a8";
    b.solid.box(1.0, 0.3, 1.0, tx, roofTop + 0.15, tz, "#5a5a5a");
    b.solid.add(CYL, col, at(tx, roofTop + 0.3 + 0.55, tz, 1.05, 1.1, 1.05));
  }
  // antena parabólica
  if (r() < 0.28) {
    const ax = o.x + (o.width / 2 - 0.4) * (r() < 0.5 ? -1 : 1);
    const az = o.z + (o.depth / 2 - 0.4) * (r() < 0.5 ? -1 : 1);
    b.solid.box(0.05, 0.7, 0.05, ax, roofTop + 0.35, az, "#9a9a9a");
    b.solid.add(CYL, "#e6e6e6", at(ax, roofTop + 0.8, az, 0.75, 0.06, 0.75, 0.9, r() * 6, 0));
  }
}

function rustTint(r: () => number): THREE.Color {
  // chapa nova (cinza-claro) a muito velha (castanho-ferrugem)
  const age = r();
  return new THREE.Color("#d8dde2").lerp(new THREE.Color("#9a6a4a"), age * age);
}

/** Casas à volta do mapa (só para ver: fora dos limites não se anda). */
function outskirts(map: MapDef, r: () => number): Obstacle[] {
  const b = map.bounds;
  const W = b.maxX - b.minX;
  const xStreets = map.streets.filter((s) => s.width >= W - 0.01);
  const zStreets = map.streets.filter((s) => s.width < W - 0.01);
  const out: Obstacle[] = [];
  const free = (x: number, z: number, w: number, d: number) =>
    !xStreets.some((s) => Math.abs(z - s.z) * 2 < d + s.depth + 1) &&
    !zStreets.some((s) => Math.abs(x - s.x) * 2 < w + s.width + 1);
  const row = (x0: number, x1: number, z0: number, z1: number, alongX: boolean) => {
    let c = alongX ? x0 : z0;
    const end = alongX ? x1 : z1;
    while (c < end) {
      const len = 3.5 + r() * 4;
      const w = alongX ? len : x1 - x0;
      const d = alongX ? z1 - z0 : len;
      const x = alongX ? c + len / 2 : (x0 + x1) / 2;
      const z = alongX ? (z0 + z1) / 2 : c + len / 2;
      if (free(x, z, w, d)) {
        out.push({
          id: "out",
          kind: "house",
          x,
          z,
          width: w - 0.2,
          depth: d - 0.2,
          look: { height: 2.6 + r() * 1.2, color: Math.floor(r() * 12), roof: r() < 0.25 ? "slab" : "zinc", seed: 0.3 + r() * 0.7 },
        });
      }
      c += len + (r() < 0.25 ? 1.6 : 0);
    }
  };
  for (const ring of [1.5, 9]) {
    const t = 6.5;
    row(b.minX - 30, b.maxX + 30, b.minZ - ring - t, b.minZ - ring, true);
    row(b.minX - 30, b.maxX + 30, b.maxZ + ring, b.maxZ + ring + t, true);
    row(b.minX - ring - t, b.minX - ring, b.minZ, b.maxZ, false);
    row(b.maxX + ring, b.maxX + ring + t, b.minZ, b.maxZ, false);
  }
  return out;
}

// ── Quiosques, bancadas, árvores ─────────────────────────────────────────

function kiosk(o: Obstacle, b: { plaster: Batch; zinc: Batch; solid: Batch; shadows: Batch }, r: () => number) {
  const h = o.look?.height ?? 2.4;
  const col = KIOSK_COLORS[(o.look?.color ?? 0) % KIOSK_COLORS.length]!;
  const fz = o.look?.front === "s" ? 1 : -1;
  b.plaster.box(o.width, h, o.depth, o.x, h / 2, o.z, col);
  // balcão aberto e toldo de zinco
  b.solid.box(o.width - 0.5, 0.9, 0.04, o.x, 1.55, o.z + fz * (o.depth / 2 + 0.02), "#1d1d1d");
  b.solid.box(o.width, 0.08, 0.45, o.x, 1.05, o.z + fz * (o.depth / 2 + 0.2), "#c9c9c9");
  b.zinc.add(BOX, rustTint(r), at(o.x, h + 0.1, o.z + fz * 0.5, o.width + 0.4, 0.05, o.depth + 1.2, fz * 0.18, 0, 0));
  // grades de cerveja e caixas no chão
  for (let i = 0; i < 3; i++) {
    const c = ["#d62828", "#1d6fd1", "#2a9d4b", "#f2c200"][Math.floor(r() * 4)]!;
    b.solid.box(0.45, 0.28, 0.32, o.x - o.width / 2 + 0.4 + i * 0.5, 0.14 + (i === 1 ? 0.28 : 0), o.z + fz * (o.depth / 2 + 0.45), c);
  }
  b.shadows.box(o.width + 1, 0.01, o.depth + 1, o.x + 0.4, 0.02, o.z + 0.3, "#000000");
}

function stall(o: Obstacle, solid: Batch, r: () => number) {
  // bancada de madeira com chapéu de sol e fruta
  solid.box(o.width, 0.08, o.depth, o.x, 0.85, o.z, "#8a5a32");
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) solid.box(0.07, 0.85, 0.07, o.x + dx * (o.width / 2 - 0.1), 0.425, o.z + dz * (o.depth / 2 - 0.1), "#5e3b1f");
  const fruit = ["#e8701a", "#f2c200", "#d62828", "#5aa02c", "#7a3e9d"];
  for (let i = 0; i < 9; i++) {
    solid.add(STONE, fruit[Math.floor(r() * fruit.length)]!, at(o.x + (r() - 0.5) * (o.width - 0.4), 0.98, o.z + (r() - 0.5) * (o.depth - 0.3), 0.12, 0.1, 0.12));
  }
  solid.box(0.05, 2.3, 0.05, o.x, 1.15, o.z, "#cfcfcf");
  const cols = o.look?.color && o.look.color % 2 ? ["#d62828", "#ffffff"] : ["#1d6fd1", "#f2c200"];
  solid.add(CONE, cols[0]!, at(o.x, 2.25, o.z, 1.5, 0.45, 1.5));
  solid.add(CONE, cols[1]!, at(o.x, 2.42, o.z, 0.5, 0.15, 0.5));
}

function mangoTree(t: Point, solid: Batch, foliage: Batch, shadows: Batch, r: () => number) {
  solid.add(CYL, "#5a3d27", at(t.x, 1.4, t.z, 0.45, 2.8, 0.45));
  solid.add(CYL, "#5a3d27", at(t.x + 0.5, 2.6, t.z, 0.22, 1.6, 0.22, 0, 0, -0.6));
  const greens = ["#2f6b2a", "#3b7d32", "#285a24", "#4a8a3a"];
  for (let i = 0; i < 7; i++) {
    const a = r() * Math.PI * 2;
    const d = i === 0 ? 0 : 1 + r() * 1.3;
    const s = i === 0 ? 2.2 : 1.3 + r() * 0.8;
    foliage.add(ICO, greens[Math.floor(r() * greens.length)]!, at(t.x + Math.sin(a) * d, 3.6 + r() * 1.2, t.z + Math.cos(a) * d, s, s * 0.8, s));
  }
  shadows.add(CYL, "#000000", at(t.x + 1.4, 0.02, t.z + 0.9, 6.2, 0.01, 6.2));
}

/** Lixo, pneus e bidões nos passeios: o bairro não está arrumado. */
function streetClutter(map: MapDef, solid: Batch, r: () => number) {
  const dirt = map.streets.filter((s) => s.surface === "dirt");
  for (const s of dirt) {
    const alongX = s.width > s.depth;
    const n = Math.floor((alongX ? s.width : s.depth) / 14);
    for (let i = 0; i < n; i++) {
      const t = (r() - 0.5) * ((alongX ? s.width : s.depth) - 4);
      const edge = (r() < 0.5 ? -1 : 1) * ((alongX ? s.depth : s.width) / 2 - 0.35);
      const x = alongX ? s.x + t : s.x + edge;
      const z = alongX ? s.z + edge : s.z + t;
      if (map.obstacles.some((o) => Math.abs(o.x - x) * 2 < o.width + 0.6 && Math.abs(o.z - z) * 2 < o.depth + 0.6)) continue;
      const k = r();
      if (k < 0.4) {
        // monte de lixo com sacos de várias cores
        solid.add(STONE, "#4a3a2c", at(x, 0.05, z, 0.8, 0.25, 0.6));
        for (let j = 0; j < 4; j++)
          solid.add(STONE, ["#1d1d1d", "#2a6bd1", "#e8e8e8", "#3a9d4b"][j]!, at(x + (r() - 0.5) * 0.9, 0.18, z + (r() - 0.5) * 0.7, 0.16, 0.13, 0.16));
      } else if (k < 0.7) {
        solid.add(TORUS, "#1a1a1a", at(x, 0.12, z, 1, 1, 1, Math.PI / 2 - 0.2, r() * 3, 0));
      } else {
        solid.box(0.32, 0.45, 0.22, x, 0.225, z, "#f2c200", r() * 3);
      }
    }
  }
}

// ── Muro à volta do bairro ───────────────────────────────────────────────

/**
 * Muro de bloco no limite do mapa (o limite onde o servidor pára os jogadores), com pilares,
 * partes rebocadas e pintadas, e cacos de garrafa no topo. Abre só onde entram os carros.
 */
function perimeterWall(map: MapDef, b: { plaster: Batch; block: Batch; solid: Batch }, r: () => number) {
  const { minX, maxX, minZ, maxZ } = map.bounds;
  const H = 2.6;
  const T = 0.3;
  const GAP = 3.2;
  // aberturas: onde cada faixa de carros atravessa um lado do mapa
  const gaps: Record<"n" | "s" | "w" | "e", Array<[number, number]>> = { n: [], s: [], w: [], e: [] };
  for (const l of map.lanes) {
    const horizontal = Math.abs(l.to.z - l.from.z) < 0.01;
    if (horizontal) {
      gaps.w.push([l.from.z - GAP, l.from.z + GAP]);
      gaps.e.push([l.from.z - GAP, l.from.z + GAP]);
    } else {
      gaps.n.push([l.from.x - GAP, l.from.x + GAP]);
      gaps.s.push([l.from.x - GAP, l.from.x + GAP]);
    }
  }
  const side = (key: "n" | "s" | "w" | "e", a0: number, a1: number, fixed: number, alongX: boolean) => {
    // junta aberturas que se tocam (os dois sentidos da avenida)
    const gs = gaps[key].sort((p, q) => p[0] - q[0]).reduce<Array<[number, number]>>((acc, g) => {
      const last = acc.at(-1);
      if (last && g[0] <= last[1]) last[1] = Math.max(last[1], g[1]);
      else acc.push([g[0], g[1]]);
      return acc;
    }, []);
    const pieces: Array<[number, number]> = [];
    let cur = a0;
    for (const [g0, g1] of gs) {
      if (g0 > cur) pieces.push([cur, g0]);
      cur = Math.max(cur, g1);
    }
    if (cur < a1) pieces.push([cur, a1]);

    const outward = key === "n" || key === "w" ? -1 : 1;
    const c = fixed + outward * (T / 2);
    const put = (batch: Batch, u0: number, u1: number, h: number, y: number, thick: number, color: string) => {
      const len = u1 - u0;
      const mid = (u0 + u1) / 2;
      if (alongX) batch.box(len, h, thick, mid, y, c, color);
      else batch.box(thick, h, len, c, y, mid, color);
    };
    for (const [p0, p1] of pieces) {
      // troços de 3 m: uns de bloco à vista, outros rebocados e pintados
      for (let u = p0; u < p1 - 0.01; u += 3) {
        const u1 = Math.min(p1, u + 3);
        const hh = H - (r() < 0.15 ? 0.4 : 0); // às vezes um troço mais baixo
        if (r() < 0.45) {
          put(b.block, u, u1, hh, hh / 2, T, "#ffffff");
        } else {
          const col = WALL_COLORS[Math.floor(r() * WALL_COLORS.length)]!;
          put(b.plaster, u, u1, hh, hh / 2, T, col);
          put(b.plaster, u, u1, 0.6, 0.3, T + 0.04, BARRADO_COLORS[Math.floor(r() * BARRADO_COLORS.length)]!);
        }
        // cacos de garrafa no topo
        for (let k = 0; k < 6; k++) {
          const uu = u + r() * (u1 - u);
          const color = ["#2f7d32", "#6b4423", "#cfe8e8", "#2f7d32"][Math.floor(r() * 4)]!;
          const m = alongX ? at(uu, hh + 0.06, c, 0.07, 0.12, 0.05, 0, r() * 3, (r() - 0.5) * 0.8) : at(c, hh + 0.06, uu, 0.05, 0.12, 0.07, (r() - 0.5) * 0.8, r() * 3, 0);
          b.solid.add(SHARD, color, m);
        }
        // pilar
        put(b.plaster, u - 0.2, u + 0.2, H + 0.15, (H + 0.15) / 2, T + 0.12, "#bdb6a8");
      }
      put(b.plaster, p1 - 0.2, p1 + 0.2, H + 0.15, (H + 0.15) / 2, T + 0.12, "#bdb6a8");
    }
  };
  side("n", minX - T, maxX + T, minZ, true);
  side("s", minX - T, maxX + T, maxZ, true);
  side("w", minZ, maxZ, minX, false);
  side("e", minZ, maxZ, maxX, false);
}

// ── Postes e fios ────────────────────────────────────────────────────────

function poles(map: MapDef, houses: Obstacle[], solid: Batch, r: () => number): THREE.BufferGeometry {
  const H = 6.5;
  const pts: number[] = [];
  const sag = (a: THREE.Vector3, b: THREE.Vector3, drop: number) => {
    const N = 8;
    let prev = a.clone();
    for (let i = 1; i <= N; i++) {
      const t = i / N;
      const p = a.clone().lerp(b, t);
      p.y -= Math.sin(t * Math.PI) * drop;
      pts.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
      prev = p;
    }
  };
  const sorted = [...map.poles].sort((a, b) => a.z - b.z || a.x - b.x);
  for (const p of sorted) {
    solid.add(CYL, "#4b3624", at(p.x, H / 2, p.z, 0.2, H, 0.2, (r() - 0.5) * 0.06, 0, (r() - 0.5) * 0.06));
    solid.box(1.2, 0.08, 0.08, p.x, H - 0.4, p.z, "#4b3624");
    // puxadas: fios do poste para as casas próximas
    const near = houses
      .map((h) => ({ h, d: Math.hypot(h.x - p.x, h.z - p.z) }))
      .filter((e) => e.d < 9)
      .sort((a, b) => a.d - b.d)
      .slice(0, 2 + Math.floor(r() * 3));
    for (const { h } of near) {
      const top = (h.look?.height ?? 2.8) + 0.2;
      sag(new THREE.Vector3(p.x + (r() - 0.5), H - 0.4, p.z), new THREE.Vector3(h.x + (r() - 0.5) * h.width * 0.6, top, h.z), 0.4 + r() * 0.5);
    }
  }
  // cabos entre postes da mesma rua
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!;
    const b = sorted[i + 1]!;
    if (Math.abs(a.z - b.z) > 0.01 || Math.abs(a.x - b.x) > 16) continue;
    for (const dy of [0, -0.25, -0.5]) sag(new THREE.Vector3(a.x, H - 0.4 + dy, a.z), new THREE.Vector3(b.x, H - 0.4 + dy, b.z), 0.6 + r() * 0.3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  return g;
}
