import { AvatarConfigSchema, type AvatarConfig, type Team } from "@maka/shared";

const LOADOUTS_KEY = "maka_saved_loadouts_v1";
const MAX_LOADOUTS = 6;

export interface SavedLoadout {
  id: string;
  name: string;
  avatar: AvatarConfig;
  team: Team;
  savedAt: number;
}

function readRaw(): SavedLoadout[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOADOUTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: SavedLoadout[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const avatar = AvatarConfigSchema.safeParse(item.avatar);
      if (!avatar.success) continue;
      const team: Team = item.team === "red" ? "red" : "blue";
      const name = typeof item.name === "string" && item.name.trim() ? item.name.trim().slice(0, 20) : "Conjunto";
      const id = typeof item.id === "string" && item.id ? item.id : `lo_${valid.length}`;
      const savedAt = typeof item.savedAt === "number" ? item.savedAt : Date.now();
      valid.push({ id, name, avatar: avatar.data, team, savedAt });
      if (valid.length >= MAX_LOADOUTS) break;
    }
    return valid;
  } catch {
    return [];
  }
}

function writeRaw(list: SavedLoadout[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOADOUTS_KEY, JSON.stringify(list.slice(0, MAX_LOADOUTS)));
  } catch {
    // armazenamento cheio ou indisponível
  }
}

export function getSavedLoadouts(): SavedLoadout[] {
  return readRaw();
}

export function saveLoadoutPreset(name: string, avatar: AvatarConfig, team: Team): SavedLoadout[] {
  const cleanName = name.trim().slice(0, 20) || "Meu Estilo";
  const nextItem: SavedLoadout = {
    id: `lo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    avatar,
    team,
    savedAt: Date.now(),
  };
  const next = [nextItem, ...readRaw()].slice(0, MAX_LOADOUTS);
  writeRaw(next);
  return next;
}

export function deleteLoadoutPreset(id: string): SavedLoadout[] {
  const next = readRaw().filter((item) => item.id !== id);
  writeRaw(next);
  return next;
}
