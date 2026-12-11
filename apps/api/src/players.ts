import type { PublicPlayer } from "@maka/shared";

export interface PlayerRecord {
  id: string;
  nickname: string;
  isGuest: boolean;
  createdAt: Date;
}

/** Interface mínima sobre o Prisma, para os testes poderem usar uma versão em memória. */
export interface PlayerRepo {
  createGuest(nickname: string): Promise<PlayerRecord>;
  findById(id: string): Promise<PlayerRecord | null>;
  updateNickname(id: string, nickname: string): Promise<PlayerRecord | null>;
}

export function toPublic(p: PlayerRecord): PublicPlayer {
  return { id: p.id, nickname: p.nickname, isGuest: p.isGuest, createdAt: p.createdAt.toISOString() };
}

export function randomGuestNickname(): string {
  return `Kamba${Math.floor(1000 + Math.random() * 9000)}`;
}
