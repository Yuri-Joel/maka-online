/**
 * Mapas no web: os dados (colisores, pontos, terreno) vêm todos de @maka/shared (MAPS, ILHA_LAYOUT, GOLF2_LAYOUT).
 * Aqui só ficam os cartões do lobby.
 */
import { MAP_IDS, QUICK_PLAY_MAPS, type MapId } from "@maka/shared";

export interface LobbyMapCardInfo {
  id: MapId;
  name: string;
  subtitle: string;
  badge: string;
  accentHex: string;
}

export const LOBBY_MAP_CARDS: readonly LobbyMapCardInfo[] = [
  {
    id: "bairro",
    name: "Bairro",
    subtitle: "Casas, becos, lama, praça e a avenida com carros",
    badge: "PRINCIPAL",
    accentHex: "#16A34A",
  },
  {
    id: "ilha",
    name: "Ilha de Luanda",
    subtitle: "Praia ao pôr-do-sol, barracas, chatas e asfalto",
    badge: "NOVO",
    accentHex: "#F97316",
  },
  {
    id: "golf2",
    name: "Golf 2",
    subtitle: "Campo do bairro, becos, cantina e valas",
    badge: "NOVO",
    accentHex: "#E11D48",
  },
];

export function isMapId(val: string | null): val is MapId {
  return !!val && (MAP_IDS as readonly string[]).includes(val);
}

/** Jogo rápido do lobby: um dos mapas da entrada rápida, ao acaso. */
export function pickRandomLobbyMap(): MapId {
  return QUICK_PLAY_MAPS[Math.floor(Math.random() * QUICK_PLAY_MAPS.length)] ?? "bairro";
}
