import { MapSchema, Schema, type } from "@colyseus/schema";
import {
  DEFAULT_MAP_ID,
  HP_PER_LIFE,
  MATCH_DURATION_MS,
  MAX_LIVES,
  type Anim,
  type GameMode,
  type MapId,
  type MatchPhase,
  type NpcAnim,
  type NpcKind,
  type Team,
  type VehicleKind,
  type WeaponKind,
} from "@maka/shared";

/** Espelha PlayerState de @maka/shared. Ao mudar um campo aqui, muda-o também lá. */
export class Player extends Schema {
  @type("string") id = "";
  @type("string") name = "";
  @type("float32") x = 0;
  @type("float32") z = 0;
  @type("float32") dir = 0;
  @type("string") anim: Anim = "idle";
  @type("string") team: Team = "red";
  @type("uint32") lastSeq = 0;
  @type("boolean") connected = true;
  @type("uint8") hp = HP_PER_LIFE;
  @type("uint8") lives = MAX_LIVES;
  @type("boolean") out = false;
  @type("boolean") water = false;
  @type("string") weapon: WeaponKind | "" = "";
  /** figurante (neutro para todos) e o papel na confusão: calm, brawler, runner, thrower */
  @type("boolean") npc = false;
  @type("string") npcRole = "";
  @type("uint8") weaponUses = 0;
  /** pedras empilhadas no lugar activo (1 para o resto) */
  @type("uint8") weaponCount = 0;
  /** objecto no bolso (pedra, garrafa ou faca) */
  @type("string") pocket: WeaponKind | "" = "";
  @type("uint8") pocketUses = 0;
  @type("uint8") pocketCount = 0;
  @type("uint16") actionId = 0;
  /** aparência em forma curta (encodeLook do @maka/shared); vazio = o cliente escolhe pelo nome */
  @type("string") look = "";
  /** id da conta (Player.id da api), para "Adicionar amigo" no fim da partida */
  @type("string") uid = "";
  /** grupo por que joga (do bilhete; "" sozinho): do mesmo grupo = do mesmo lado */
  @type("string") crewId = "";
  @type("string") crewName = "";
  @type("uint16") kos = 0;
  @type("uint16") downs = 0;
  /** ordem de entrada: a cor em todos contra todos */
  @type("uint8") slot = 0;
  @type("boolean") bot = false;
  /** id (na sala) do líder, nos bots de esquadrão */
  @type("string") leaderId = "";
  /** nível do jogador (do bilhete), para o bónus de dano */
  @type("uint8") level = 1;
  /** KOs seguidos sem cair (o cliente mostra a aura a partir de 3) */
  @type("uint8") streak = 0;
  /** XP dos KOs desta partida */
  @type("uint16") matchXp = 0;
  /** agente da polícia (o servidor controla-o; fora das equipas e das pontuações) */
  @type("boolean") police = false;
  /** nível do agente: 1 polícia, 2 SIC, 3 militares (0 = não é agente) */
  @type("uint8") policeTier = 0;
  /** foi preso: está fora da partida, a ver */
  @type("boolean") arrested = false;
}

/** Espelha NpcState de @maka/shared. */
export class Npc extends Schema {
  @type("string") id = "";
  @type("string") kind: NpcKind = "pedestrian";
  @type("float32") x = 0;
  @type("float32") z = 0;
  @type("float32") dir = 0;
  @type("string") anim: NpcAnim = "walk";
  @type("uint8") variant = 0;
  @type("uint8") stock = 0;
}

/** Espelha VehicleState de @maka/shared. */
export class Vehicle extends Schema {
  @type("string") id = "";
  @type("string") kind: VehicleKind = "candongueiro";
  @type("float32") x = 0;
  @type("float32") z = 0;
  @type("float32") dir = 0;
  @type("float32") speed = 0;
  /** a buzinar (travou por causa de alguém à frente) */
  @type("boolean") horn = false;
}

/** Bola do Campo do Bairro (Golf 2), só diversão. Posição escrita 10 vezes por segundo (BALL_SYNC_HZ). */
export class Ball extends Schema {
  @type("boolean") active = false;
  @type("float32") x = 0;
  @type("float32") z = 0;
}

/** Espelha WeaponDropState de @maka/shared. */
export class WeaponDrop extends Schema {
  @type("string") id = "";
  @type("string") kind: WeaponKind = "pau";
  @type("float32") x = 0;
  @type("float32") z = 0;
}

export class StreetState extends Schema {
  @type("string") mapId: MapId = DEFAULT_MAP_ID;
  @type("string") phase: MatchPhase = "playing";
  @type("string") mode: GameMode = "team";
  /** código da sala ("" se não tem), para mostrar e convidar amigos */
  @type("string") roomCode = "";
  /** polícia na rua (o MAKA chegou a 100%) */
  /** partida especial com armas de fogo */
  @type("boolean") firearms = false;
  @type("boolean") policeActive = false;
  /** nível da polícia na rua (1 polícia, 2 SIC, 3 militares; 0 sem polícia) */
  @type("uint8") policeTier = 0;
  /** vidas infinitas (cai-se e volta-se; a partida dura sempre os 5 minutos) */
  @type("boolean") infiniteLives = true;
  /** o PROCURADO ("" sem polícia) */
  @type("string") wantedId = "";
  @type("uint32") countdownMs = 0;
  @type("uint8") teamSize = 0;
  @type("uint32") timeLeftMs = MATCH_DURATION_MS;
  @type("string") winner: "" | Team | "draw" | "player" | "crew" = "";
  @type({ map: Player }) players = new MapSchema<Player>();
  @type({ map: Npc }) npcs = new MapSchema<Npc>();
  @type({ map: Vehicle }) vehicles = new MapSchema<Vehicle>();
  @type({ map: WeaponDrop }) weapons = new MapSchema<WeaponDrop>();
  @type(Ball) ball = new Ball();
  /** MAKA: 0..HEAT_MAX */
  @type("uint8") heat = 0;
}
