import type { AvatarConfig, WeaponKind } from "@maka/shared";
import type { HairStyle, KenneyVariant, ShirtStyle } from "@/components/game/avatar/kenneySkin";

const AVATAR_PRESET_KEY = "maka_selected_avatar_preset_v1";

export type AvatarAgeGroup = "adolescente" | "adulto";

export interface AvatarPreset {
  id: string;
  name: string;
  title: string;
  bairro: string;
  gender: "male" | "female";
  ageGroup: AvatarAgeGroup;
  modelVariant: KenneyVariant;
  shirtStyle: ShirtStyle;
  hairStyle: HairStyle;
  shorts: boolean;
  bio: string;
  portrait: string;
  unlockLevel: number;
  rarity: "comum" | "raro" | "epico";
  signatureWeapon: WeaponKind;
  backItem?: WeaponKind;
  config: AvatarConfig;
}

export const AVATAR_PRESETS: readonly AvatarPreset[] = [
  {
    id: "kizua",
    name: "Kizua",
    title: "Rei do Bidão",
    bairro: "Sambizanga",
    gender: "male",
    ageGroup: "adolescente",
    modelVariant: "small",
    shirtStyle: "tank",
    hairStyle: "hightop",
    shorts: true,
    bio: "Nunca perde o lugar na fila da água. Usa o bidão amarelo tanto para carregar água como para segurar porrada.",
    portrait: "/avatars/kizua.jpg",
    unlockLevel: 1,
    rarity: "comum",
    signatureWeapon: "bidao",
    config: {
      body: "homem_magro",
      skin: "pele2",
      shirt: "branca",
      pants: "ganga",
      hat: "nenhum",
      footwear: "chinelos_azuis",
      accent: "camisola",
    },
  },
  {
    id: "beto",
    name: "Beto",
    title: "Cobra do Cazenga",
    bairro: "Cazenga",
    gender: "male",
    ageGroup: "adolescente",
    modelVariant: "medium",
    shirtStyle: "tee",
    hairStyle: "fade",
    shorts: true,
    bio: "De camisola amarela e ténis limpos, entra sempre de frente quando o bairro aquece.",
    portrait: "/avatars/beto.jpg",
    unlockLevel: 1,
    rarity: "comum",
    signatureWeapon: "catana",
    config: {
      body: "homem",
      skin: "pele2",
      shirt: "amarela",
      pants: "preta",
      hat: "nenhum",
      footwear: "tenis_brancos",
      accent: "calcado",
    },
  },
  {
    id: "nadia",
    name: "Nádia",
    title: "Brava da Praça",
    bairro: "Golf 2",
    gender: "female",
    ageGroup: "adulto",
    modelVariant: "feminine",
    shirtStyle: "street",
    hairStyle: "braids",
    shorts: false,
    bio: "Boné preto enterrado, passo firme e pau na mão. Quem tenta passar à frente dela volta para trás.",
    portrait: "/avatars/nadia.jpg",
    unlockLevel: 1,
    rarity: "comum",
    signatureWeapon: "pau",
    config: {
      body: "mulher",
      skin: "pele2",
      shirt: "preta",
      pants: "caqui",
      hat: "bone_preto",
      footwear: "tenis_brancos",
      accent: "camisola",
    },
  },
  {
    id: "tito",
    name: "Tito",
    title: "Mira Rija",
    bairro: "Rangel",
    gender: "male",
    ageGroup: "adolescente",
    modelVariant: "small",
    shirtStyle: "tank",
    hairStyle: "buzz",
    shorts: true,
    bio: "Rápido nos becos e certeiro no arremesso. Tem sempre uma pedra no bolso e uma garrafa pronta.",
    portrait: "/avatars/tito.jpg",
    unlockLevel: 1,
    rarity: "comum",
    signatureWeapon: "garrafa",
    backItem: "pedra",
    config: {
      body: "homem_magro",
      skin: "pele3",
      shirt: "branca",
      pants: "ganga",
      hat: "nenhum",
      footwear: "chinelos_azuis",
      accent: "calcas",
    },
  },
  {
    id: "mauro",
    name: "Mauro",
    title: "Muralha da Rocha",
    bairro: "Rocha Pinto",
    gender: "male",
    ageGroup: "adulto",
    modelVariant: "large",
    shirtStyle: "street",
    hairStyle: "fade",
    shorts: false,
    bio: "O mais forte da zona. Segura a linha da frente com uma tábua como escudo e não recua nem um metro.",
    portrait: "/avatars/mauro.jpg",
    unlockLevel: 1,
    rarity: "comum",
    signatureWeapon: "tabua",
    config: {
      body: "homem_forte",
      skin: "pele1",
      shirt: "verde",
      pants: "cinza",
      hat: "bone_branco",
      footwear: "tenis_pretos",
      accent: "calcas",
    },
  },
  {
    id: "soraia",
    name: "Soraia",
    title: "Brisa da Ilha",
    bairro: "Ilha de Luanda",
    gender: "female",
    ageGroup: "adolescente",
    modelVariant: "medium",
    shirtStyle: "tank",
    hairStyle: "puffs",
    shorts: true,
    bio: "Cresceu entre a areia e as chatas da Ilha. O remo na mão dela tem alcance de sobra.",
    portrait: "/avatars/soraia.jpg",
    unlockLevel: 2,
    rarity: "raro",
    signatureWeapon: "remo",
    config: {
      body: "mulher_magra",
      skin: "pele4",
      shirt: "laranja",
      pants: "castanha",
      hat: "gorro",
      footwear: "chinelos_vermelhos",
      accent: "calcado",
    },
  },
  {
    id: "djony",
    name: "Djony",
    title: "Toque do Kuduro",
    bairro: "Maianga",
    gender: "male",
    ageGroup: "adulto",
    modelVariant: "large",
    shirtStyle: "street",
    hairStyle: "fade",
    shorts: false,
    bio: "Lenço vermelho na cabeça, gingado de palco e reflexos de rua. Luta como se estivesse num som.",
    portrait: "/avatars/djony.jpg",
    unlockLevel: 3,
    rarity: "raro",
    signatureWeapon: "faca",
    config: {
      body: "homem",
      skin: "pele3",
      shirt: "roxa",
      pants: "preta",
      hat: "lenco",
      footwear: "tenis_pretos",
      accent: "calcas",
    },
  },
  {
    id: "zuleica",
    name: "Zuleica",
    title: "Chefa do Bloco",
    bairro: "Kilamba",
    gender: "female",
    ageGroup: "adulto",
    modelVariant: "feminine",
    shirtStyle: "street",
    hairStyle: "puffs",
    shorts: false,
    bio: "Chapéu de palha, força bruta e sorriso perigoso. Carrega um bloco de cimento como se fosse leve.",
    portrait: "/avatars/zuleica.jpg",
    unlockLevel: 5,
    rarity: "epico",
    signatureWeapon: "bloco",
    config: {
      body: "mulher_forte",
      skin: "pele2",
      shirt: "rosa",
      pants: "camuflado",
      hat: "chapeu_palha",
      footwear: "tenis_amarelos",
      accent: "chapeu",
    },
  },
  {
    id: "dario",
    name: "Dario",
    title: "Chifrudo do Rangel",
    bairro: "Rangel",
    gender: "male",
    ageGroup: "adulto",
    modelVariant: "large",
    shirtStyle: "street",
    hairStyle: "fade",
    shorts: false,
    bio: "Diz que os chifres são de nascença. Ninguém acredita, mas também ninguém tem coragem de perguntar. Baixa a cabeça e só pára na parede.",
    portrait: "/avatars/dario.jpg",
    unlockLevel: 6,
    rarity: "epico",
    signatureWeapon: "tabua",
    config: {
      body: "homem_forte",
      skin: "pele3",
      shirt: "preta",
      pants: "castanha",
      hat: "chifres",
      footwear: "tenis_vermelhos",
      accent: "calcado",
    },
  },
];

export function getStoredAvatarPresetId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(AVATAR_PRESET_KEY);
  } catch {
    return null;
  }
}

export function saveStoredAvatarPresetId(id: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (id) window.localStorage.setItem(AVATAR_PRESET_KEY, id);
    else window.localStorage.removeItem(AVATAR_PRESET_KEY);
  } catch {
    // armazenamento indisponível
  }
}

export function findAvatarPreset(id: string | null | undefined): AvatarPreset | null {
  if (!id) return null;
  return AVATAR_PRESETS.find((p) => p.id === id) ?? null;
}

export function matchAvatarPreset(cfg: AvatarConfig): AvatarPreset | null {
  return (
    AVATAR_PRESETS.find(
      (p) =>
        p.config.body === cfg.body &&
        p.config.skin === cfg.skin &&
        p.config.shirt === cfg.shirt &&
        p.config.pants === cfg.pants &&
        p.config.hat === cfg.hat &&
        p.config.footwear === cfg.footwear &&
        p.config.accent === cfg.accent,
    ) ?? null
  );
}
