import { describe, expect, it } from "vitest";
import {
  AVATAR_PARTS,
  AvatarConfigSchema,
  DEFAULT_AVATAR,
  decodeLook,
  encodeLook,
  levelFromXp,
  lockedParts,
  nicknameKey,
  nicknameProblem,
  randomAvatar,
  resolveLook,
  xpForLevel,
} from "../src";

describe("nome do jogador", () => {
  it("3 a 16 caracteres, só letras, números, espaço, _ . -", () => {
    expect(nicknameProblem("Yu")).toBe("short");
    expect(nicknameProblem("Yuri")).toBeNull();
    expect(nicknameProblem("Kamba_do-Bairro")).toBeNull();
    expect(nicknameProblem("Kinavuidi Gomes12")).toBe("long");
    expect(nicknameProblem("Yuri<script>")).toBe("chars");
    expect(nicknameProblem("João Mãe")).toBeNull();
  });

  it("apanha palavrões, também com números e letras repetidas", () => {
    for (const bad of ["caralho", "Fooodaaase", "f0d4se", "MERDA123", "fuckboy", "puta", "Puta Madre", "PutaMadre", "a cona"]) {
      expect(nicknameProblem(bad), bad).toBe("profanity");
    }
  });

  it("não bloqueia nomes normais que contêm sílabas parecidas", () => {
    for (const ok of ["Pilar", "Computador", "Cunha", "Picasso", "Rolando", "Bichano", "Cuca", "Assis", "Escudo", "Kamba9609"]) {
      expect(nicknameProblem(ok), ok).toBeNull();
    }
  });

  it("nomes reservados", () => {
    expect(nicknameProblem("Admin")).toBe("reserved");
    expect(nicknameProblem("M.A.K.A")).toBe("reserved");
  });

  it("a unicidade ignora maiúsculas, acentos e espaços a mais", () => {
    expect(nicknameKey(" Yúri  Joel ")).toBe(nicknameKey("yuri joel"));
    expect(nicknameKey("Yuri")).not.toBe(nicknameKey("Yuri2"));
  });
});

describe("aparência", () => {
  it("forma curta vai e volta; lixo dá null", () => {
    const a = randomAvatar(99, () => 0.7);
    expect(decodeLook(encodeLook(a))).toEqual(a);
    expect(decodeLook("homem|pele2")).toBeNull();
    expect(decodeLook("x|x|x|x|x|x|x")).toBeNull();
    expect(encodeLook(DEFAULT_AVATAR).split("|")).toHaveLength(AVATAR_PARTS.length);
  });

  it("opções que não existem são recusadas", () => {
    expect(AvatarConfigSchema.safeParse({ ...DEFAULT_AVATAR, shirt: "arco-iris" }).success).toBe(false);
    // cor da equipa no chapéu sem chapéu
    expect(AvatarConfigSchema.safeParse({ ...DEFAULT_AVATAR, accent: "chapeu" }).success).toBe(false);
  });

  it("peças bloqueadas pelo nível", () => {
    expect(lockedParts(DEFAULT_AVATAR, 1)).toEqual([]);
    const gold = { ...DEFAULT_AVATAR, shirt: "dourada" as const, hat: "bone_dourado" as const };
    expect(lockedParts(gold, 1)).toEqual(["shirt", "hat"]);
    expect(lockedParts(gold, 8)).toEqual(["hat"]);
    expect(lockedParts(gold, 10)).toEqual([]);
  });

  it("ao calhas só escolhe o que está desbloqueado", () => {
    for (let i = 0; i < 200; i++) {
      const a = randomAvatar(1);
      expect(lockedParts(a, 1)).toEqual([]);
      expect(AvatarConfigSchema.safeParse(a).success).toBe(true);
    }
  });

  it("a cor da equipa vai para a peça escolhida", () => {
    const cfg = { ...DEFAULT_AVATAR, hat: "bone_preto" as const, accent: "chapeu" as const };
    const r = resolveLook(cfg, "#e11d48");
    expect(r.hat?.color).toBe("#e11d48");
    expect(r.shirt).not.toBe("#e11d48");
    expect(resolveLook(DEFAULT_AVATAR, "#0057b8").shirt).toBe("#0057b8");
    expect(resolveLook(DEFAULT_AVATAR).shirt).not.toBe("#0057b8");
  });
});

describe("níveis", () => {
  it("nível a partir do XP", () => {
    expect(levelFromXp(0)).toBe(1);
    expect(levelFromXp(99)).toBe(1);
    expect(levelFromXp(100)).toBe(2);
    expect(levelFromXp(299)).toBe(2);
    expect(levelFromXp(300)).toBe(3);
    expect(levelFromXp(xpForLevel(10))).toBe(10);
    expect(levelFromXp(xpForLevel(10) - 1)).toBe(9);
  });
});
