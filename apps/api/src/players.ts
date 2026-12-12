import { DEFAULT_AVATAR, levelFromXp, type AvatarConfig, type PublicPlayer } from "@maka/shared";

export interface PlayerRecord {
  id: string;
  nickname: string;
  isGuest: boolean;
  xp: number;
  kos: number;
  wins: number;
  province: string | null;
  createdAt: Date;
  /** null enquanto o jogador não escolheu (usa-se DEFAULT_AVATAR) */
  avatar: AvatarConfig | null;
}

/** O nome já é de outro jogador (a chave nicknameKey é única). */
export const NICKNAME_TAKEN = "taken" as const;

/** Interface mínima sobre o Prisma, para os testes poderem usar uma versão em memória. */
export interface PlayerRepo {
  /** Cria o convidado. "taken" se o nome já for de outro. */
  createGuest(nickname: string, key: string): Promise<PlayerRecord | typeof NICKNAME_TAKEN>;
  findById(id: string): Promise<PlayerRecord | null>;
  /** null se o jogador não existe; "taken" se o nome já for de outro. */
  updateNickname(id: string, nickname: string, key: string): Promise<PlayerRecord | null | typeof NICKNAME_TAKEN>;
  /** true se o nome (pela chave) já é de outro jogador que não exceptId. */
  isNicknameTaken(key: string, exceptId?: string): Promise<boolean>;
  setAvatar(id: string, avatar: AvatarConfig): Promise<PlayerRecord | null>;
  setProvince(id: string, province: string | null): Promise<PlayerRecord | null>;
}

export function avatarOf(p: PlayerRecord): AvatarConfig {
  return p.avatar ?? DEFAULT_AVATAR;
}

export function toPublic(p: PlayerRecord): PublicPlayer {
  return {
    id: p.id,
    nickname: p.nickname,
    isGuest: p.isGuest,
    createdAt: p.createdAt.toISOString(),
    xp: p.xp,
    level: levelFromXp(p.xp),
    avatar: avatarOf(p),
    province: p.province,
    kos: p.kos,
    wins: p.wins,
  };
}

export function randomGuestNickname(): string {
  return `Kamba${Math.floor(1000 + Math.random() * 9000)}`;
}
