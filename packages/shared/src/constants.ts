/** Regras e números do jogo. O servidor é a autoridade, e o cliente usa os mesmos valores na previsão. */

export const ROOM_NAME = "street" as const;

export const TICK_RATE = 20; // Hz
export const TICK_MS = 1000 / TICK_RATE; // 50 ms
export const TICK_DT = 1 / TICK_RATE; // segundos por tick

/** 6 contra 6 */
export const MAX_PLAYERS = 12;
export const MAX_PLAYERS_PER_TEAM = 6;
export const MATCH_DURATION_MS = 5 * 60 * 1000;
export const RECONNECT_TIMEOUT_S = 10;

/** Unidades do mundo = metros. Plano XZ, Y para cima. */
export const PLAYER_SPEED = 4.5; // m/s
export const PLAYER_RADIUS = 0.35;


/** Inputs que o servidor guarda por jogador; os excedentes são descartados. */
export const INPUT_QUEUE_MAX = 10;
/** Inputs consumidos no máximo por tick (para recuperar do jitter sem permitir speed hack). */
export const INPUTS_PER_TICK_MAX = 2;

/** O mapa é centrado na origem: x ∈ [-W/2, W/2], z ∈ [-D/2, D/2]. */
export const MAP = {
  width: 40,
  depth: 30,
} as const;

export const MAP_BOUNDS = {
  minX: -MAP.width / 2,
  maxX: MAP.width / 2,
  minZ: -MAP.depth / 2,
  maxZ: MAP.depth / 2,
} as const;

export type Bounds = typeof MAP_BOUNDS;

/** Rectângulo no plano XZ. x e z são o CENTRO; width é o tamanho em X, depth em Z. */
export interface Obstacle {
  id: string;
  kind: "tank" | "jerrycan" | "candongueiro" | "barraca" | "tree" | "wall" | "house" | "stall" | "kiosk" | "boat";
  x: number;
  z: number;
  width: number;
  depth: number;
  /** Só visual (o servidor ignora): altura, cor, tipo de telhado, lado da porta, semente de variação. */
  look?: ObstacleLook;
}

export interface ObstacleLook {
  height?: number;
  /** índice numa paleta do cliente */
  color?: number;
  roof?: "zinc" | "slab";
  /** lado virado para a rua (onde fica a porta) */
  front?: "n" | "s" | "e" | "w";
  seed?: number;
}

/** Cenário "fila da água": tanque ao centro-norte, fila de bidões, candongueiro estacionado, barracas. */
export const WATER_QUEUE_OBSTACLES: readonly Obstacle[] = [
  { id: "tank", kind: "tank", x: 0, z: -9, width: 4, depth: 4 },
  { id: "jerrycan-1", kind: "jerrycan", x: 0, z: -5.5, width: 0.6, depth: 0.6 },
  { id: "jerrycan-2", kind: "jerrycan", x: 0, z: -4.3, width: 0.6, depth: 0.6 },
  { id: "jerrycan-3", kind: "jerrycan", x: 0.2, z: -3.1, width: 0.6, depth: 0.6 },
  { id: "jerrycan-4", kind: "jerrycan", x: -0.1, z: -1.9, width: 0.6, depth: 0.6 },
  { id: "jerrycan-5", kind: "jerrycan", x: 0.1, z: -0.7, width: 0.6, depth: 0.6 },
  { id: "candongueiro", kind: "candongueiro", x: 11, z: 6, width: 5, depth: 2.2 },
  { id: "barraca-w", kind: "barraca", x: -15, z: -10, width: 6, depth: 4 },
  { id: "barraca-e", kind: "barraca", x: 15, z: -10, width: 6, depth: 4 },
  { id: "tree", kind: "tree", x: -10, z: 7, width: 1.2, depth: 1.2 },
  { id: "wall-s", kind: "wall", x: -2, z: 11, width: 10, depth: 0.4 },
];

/** Pontos de nascimento (livres de obstáculos, verificado nos testes). */
export const SPAWN_POINTS: readonly { x: number; z: number }[] = [
  { x: -6, z: 2 },
  { x: 6, z: 2 },
  { x: -6, z: -4 },
  { x: 6, z: -4 },
  { x: -3, z: 7 },
  { x: 3, z: 7 },
  { x: -12, z: 2 },
  { x: 12, z: 0 },
  { x: -16, z: -3 },
  { x: 17, z: -4 },
  { x: -8, z: 12.5 },
  { x: 8, z: 12.5 },
];

export const TEAMS = ["red", "blue"] as const;
export type Team = (typeof TEAMS)[number];
export type TeamOrDraw = Team | "draw";

/**
 * Animações que o servidor põe em player.anim:
 * idle, walk; golpes punch_l, punch_r, hook; grab (a agarrar ou a projectar); block (guarda);
 * hit (atordoado); down (no chão: projectado ou sem vida); out (eliminado, sem vidas).
 * Quando o mesmo golpe se repete, player.actionId muda, para o cliente recomeçar a animação.
 */
export const ANIMS = ["idle", "walk", "punch_l", "punch_r", "hook", "grab", "block", "throw", "hit", "down", "out"] as const;
export type Anim = (typeof ANIMS)[number];

/** waiting: contagem antes de começar (equipas) ou à espera do adversário (esquadrões) */
export const MATCH_PHASES = ["waiting", "playing", "ended"] as const;
export type MatchPhase = (typeof MATCH_PHASES)[number];
