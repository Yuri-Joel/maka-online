import { MapSchema, Schema, type } from "@colyseus/schema";
import {
  DEFAULT_MAP_ID,
  HP_PER_LIFE,
  MATCH_DURATION_MS,
  MAX_LIVES,
  type Anim,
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
  @type("uint8") weaponUses = 0;
  @type("uint16") actionId = 0;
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
  @type("uint32") timeLeftMs = MATCH_DURATION_MS;
  @type("string") winner: "" | Team | "draw" = "";
  @type({ map: Player }) players = new MapSchema<Player>();
  @type({ map: Npc }) npcs = new MapSchema<Npc>();
  @type({ map: Vehicle }) vehicles = new MapSchema<Vehicle>();
  @type({ map: WeaponDrop }) weapons = new MapSchema<WeaponDrop>();
  /** MAKA: 0..HEAT_MAX */
  @type("uint8") heat = 0;
}
