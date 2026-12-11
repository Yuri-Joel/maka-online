import type { Team } from "@maka/shared";

const NICKNAME_KEY = "maka_guest_nickname";
const TEAM_KEY = "maka_guest_team";

export interface TeamVisualConfig {
  id: Team;
  label: string;
  primaryColor: string;
  secondaryColor: string;
}

export const TEAM_META: Record<Team, TeamVisualConfig> = {
  blue: {
    id: "blue",
    label: "Candongueiro Azul",
    primaryColor: "#0057B8",
    secondaryColor: "#F8FAFC",
  },
  red: {
    id: "red",
    label: "Bairro Vermelho",
    primaryColor: "#E11D48",
    secondaryColor: "#FFD100",
  },
};

export interface PlayerSession {
  nickname: string;
  team: Team;
}

export function getStoredSession(): PlayerSession {
  if (typeof window === "undefined") {
    return { nickname: "", team: "blue" };
  }
  const nickname = window.localStorage.getItem(NICKNAME_KEY) ?? "";
  const rawTeam = window.localStorage.getItem(TEAM_KEY);
  const team: Team = rawTeam === "red" ? "red" : "blue";
  return { nickname, team };
}

export function saveStoredSession(session: PlayerSession): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(NICKNAME_KEY, session.nickname.trim());
  window.localStorage.setItem(TEAM_KEY, session.team);
}

export function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}
