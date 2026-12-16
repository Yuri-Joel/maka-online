import { resolveLook, type AvatarConfig } from "@maka/shared";
import type { AvatarLook } from "@/components/game/avatar/Avatar";
import type { HairStyle, KenneyVariant, ShirtStyle } from "@/components/game/avatar/kenneySkin";
import { matchAvatarPreset, type AvatarPreset } from "@/lib/avatarCatalog";

/**
 * Converte a configuração partilhada (@maka/shared) num AvatarLook detalhado para o motor 3D,
 * escolhendo modelo adolescente/adulto, calções/calças, estilo de camisola e calçado.
 */
export function avatarLookFromConfig(
  cfg: AvatarConfig,
  teamColor?: string,
  preset?: AvatarPreset | null,
): AvatarLook {
  const r = resolveLook(cfg, teamColor);
  const matched = preset ?? matchAvatarPreset(cfg);
  const isChinelos = r.footwear === "chinelos";

  let modelVariant: KenneyVariant;
  let shirtStyle: ShirtStyle;
  let hairStyle: HairStyle;
  let shorts: boolean;

  if (matched) {
    modelVariant = matched.modelVariant;
    shirtStyle = matched.shirtStyle;
    hairStyle = matched.hairStyle;
    shorts = matched.shorts;
  } else {
    const isTeen = cfg.body === "homem_magro" || cfg.body === "mulher_magra";
    modelVariant =
      cfg.body === "homem_magro"
        ? isChinelos
          ? "small"
          : "medium"
        : cfg.body === "mulher_magra"
          ? "medium"
          : r.sex === "female"
            ? "feminine"
            : "large";
    shorts = isTeen || (isChinelos && cfg.pants !== "camuflado");
    shirtStyle = isTeen && isChinelos ? "tank" : isTeen ? "tee" : "street";
    hairStyle =
      r.sex === "female"
        ? isTeen
          ? "puffs"
          : "braids"
        : modelVariant === "small"
          ? "hightop"
          : "fade";
  }

  return {
    sex: r.sex,
    shirt: r.shirt,
    pants: r.pants,
    shoes: r.shoes,
    hair: r.hair,
    skin: r.skin,
    build: r.build,
    hat: r.hat,
    modelVariant,
    footwear: r.footwear,
    shorts,
    camo: cfg.pants === "camuflado",
    shirtStyle,
    hairStyle,
  };
}
