import type { AvatarPart } from "@maka/shared";

export type ArtworkOption = {
  id: string;
  label: string;
  level: number;
  color?: string;
  sex?: "male" | "female";
  kind?: string | null;
  build?: { w: number; h: number };
};

export type LockerPart = Exclude<AvatarPart, "accent">;

export function ItemArtwork({
  part,
  option,
  className = "h-14 w-14",
}: {
  part: LockerPart;
  option?: ArtworkOption;
  className?: string;
}) {
  const fill = option?.color && option.id !== "nenhum" ? option.color : "#e2e8f0";

  if (part === "skin") {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        <defs>
          <radialGradient id={`skin-${option?.id ?? "def"}`} cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.42" />
            <stop offset="45%" stopColor={fill} stopOpacity="1" />
            <stop offset="100%" stopColor="#071933" stopOpacity="0.45" />
          </radialGradient>
        </defs>
        <circle cx="32" cy="32" r="21" fill={fill} stroke="rgba(255,255,255,0.8)" strokeWidth="2.5" />
        <circle cx="32" cy="32" r="21" fill={`url(#skin-${option?.id ?? "def"})`} />
        <ellipse cx="24" cy="22" rx="6" ry="3.5" transform="rotate(-25 24 22)" fill="rgba(255,255,255,0.45)" />
      </svg>
    );
  }

  if (part === "body") {
    const isFemale = option?.sex === "female";
    const scaleX = option?.build?.w ?? 1;
    const torsoW = Math.round(24 * scaleX);
    const leftX = 32 - torsoW / 2;
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        {/* Cabeça */}
        <circle cx="32" cy="15" r="7.5" fill={isFemale ? "#ffd100" : "#f8fafc"} />
        {/* Ombros e tronco */}
        <path
          d={
            isFemale
              ? `M${leftX + 2} 26 Q32 23 ${leftX + torsoW - 2} 26 L${leftX + torsoW - 4} 42 L${leftX + 4} 42 Z`
              : `M${leftX} 25 Q32 22 ${leftX + torsoW} 25 L${leftX + torsoW - 2} 42 L${leftX + 2} 42 Z`
          }
          fill={isFemale ? "#ffd100" : "#f8fafc"}
          opacity="0.95"
        />
        {/* Braços */}
        <rect x={leftX - 5} y="26" width="4.5" height="15" rx="2.2" fill={isFemale ? "#fde047" : "#dbeafe"} />
        <rect x={leftX + torsoW + 0.5} y="26" width="4.5" height="15" rx="2.2" fill={isFemale ? "#fde047" : "#dbeafe"} />
        {/* Pernas */}
        <rect x={24} y="43" width="6.5" height="15" rx="2.5" fill={isFemale ? "#fde047" : "#e2e8f0"} />
        <rect x={33.5} y="43" width="6.5" height="15" rx="2.5" fill={isFemale ? "#fde047" : "#e2e8f0"} />
      </svg>
    );
  }

  if (part === "shirt") {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        {/* Camisola sombreada com gola e mangas */}
        <path
          d="M21 12 L27 15 Q32 18 37 15 L43 12 L55 20 L50 31 L44 28 L44 53 L20 53 L20 28 L14 31 L9 20 Z"
          fill={fill}
          stroke="rgba(7,25,51,0.45)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Gola */}
        <path d="M26.5 14.5 Q32 20 37.5 14.5" fill="none" stroke="rgba(7,25,51,0.45)" strokeWidth="2.5" strokeLinecap="round" />
        {/* Brilho lateral */}
        <path d="M23 23 L23 48" stroke="rgba(255,255,255,0.28)" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }

  if (part === "pants") {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        {/* Cós e pernas */}
        <path
          d="M19 11 L45 11 L47 54 L36 54 L32 29 L28 54 L17 54 Z"
          fill={fill}
          stroke="rgba(7,25,51,0.45)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Cinto / dobra */}
        <rect x="19" y="11" width="26" height="4.5" rx="1" fill="rgba(7,25,51,0.28)" />
        {/* Bolsos */}
        <path d="M21 19 Q25 22 25 26" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M43 19 Q39 22 39 26" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }

  if (part === "hat") {
    const kind = option?.kind ?? null;
    if (!kind || option?.id === "nenhum") {
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <circle cx="32" cy="32" r="18" fill="rgba(7,25,51,0.35)" stroke="rgba(255,255,255,0.35)" strokeWidth="2" strokeDasharray="4 4" />
          <path d="M23 32h18" stroke="rgba(248,250,252,0.75)" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    }
    if (kind === "bone") {
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path d="M14 37 C14 22 23 16 32 16 C42 16 49 24 49 36 L14 37 Z" fill={fill} stroke="rgba(7,25,51,0.45)" strokeWidth="2" />
          <path d="M35 35 L56 38 C55 42 46 43 32 41 L14 39 Z" fill={fill} stroke="rgba(7,25,51,0.45)" strokeWidth="2" strokeLinejoin="round" />
          <circle cx="31" cy="16" r="2.2" fill="rgba(255,255,255,0.45)" />
        </svg>
      );
    }
    if (kind === "gorro") {
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path d="M16 40 C16 22 22 15 32 15 C42 15 48 22 48 40 Z" fill={fill} stroke="rgba(7,25,51,0.45)" strokeWidth="2" />
          <rect x="14" y="36" width="36" height="9" rx="4" fill={fill} stroke="rgba(7,25,51,0.5)" strokeWidth="2" />
          <path d="M24 22 L24 35 M32 19 L32 35 M40 22 L40 35" stroke="rgba(255,255,255,0.22)" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    }
    if (kind === "chifres") {
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path d="M22 44 C14 38 11 28 14 16 C18 24 23 30 28 34 Z" fill={fill} stroke="rgba(7,25,51,0.45)" strokeWidth="2" strokeLinejoin="round" />
          <path d="M42 44 C50 38 53 28 50 16 C46 24 41 30 36 34 Z" fill={fill} stroke="rgba(7,25,51,0.45)" strokeWidth="2" strokeLinejoin="round" />
          <path d="M17 26 L21 27 M47 26 L43 27" stroke="rgba(7,25,51,0.3)" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    }
    if (kind === "lenco") {
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path d="M13 33 C13 21 21 17 32 17 C43 17 50 22 50 33 L13 33 Z" fill={fill} stroke="rgba(7,25,51,0.45)" strokeWidth="2" />
          <path d="M47 31 L56 41 L50 45 L42 34 Z" fill={fill} stroke="rgba(7,25,51,0.45)" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M15 31 L48 31" stroke="rgba(255,255,255,0.3)" strokeWidth="2" />
        </svg>
      );
    }
    // chapéu de palha
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        <path d="M20 35 L23 19 C23 17 41 17 41 19 L44 35 Z" fill={fill} stroke="rgba(7,25,51,0.45)" strokeWidth="2" />
        <rect x="20.5" y="30" width="23" height="4" fill="#92400e" />
        <ellipse cx="32" cy="37" rx="24" ry="6" fill={fill} stroke="rgba(7,25,51,0.45)" strokeWidth="2" />
      </svg>
    );
  }

  // calçado
  const footKind = option?.kind ?? "tenis";
  if (footKind === "chinelos") {
    return (
      <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
        {/* Par de chinelos */}
        <rect x="15" y="14" width="14" height="36" rx="7" fill={fill} stroke="rgba(7,25,51,0.5)" strokeWidth="2" />
        <path d="M17 28 L22 21 L27 28" fill="none" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="35" y="17" width="14" height="36" rx="7" fill={fill} stroke="rgba(7,25,51,0.5)" strokeWidth="2" />
        <path d="M37 31 L42 24 L47 31" fill="none" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      {/* Ténis estilizado */}
      <path
        d="M12 24 L20 22 L28 29 C32 32 36 33 41 33 L51 36 C54 37 55 40 54 44 L12 44 Z"
        fill={fill}
        stroke="rgba(7,25,51,0.45)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Sola branca */}
      <rect x="11" y="42" width="44" height="5" rx="2" fill="#f8fafc" stroke="rgba(7,25,51,0.35)" strokeWidth="1.5" />
      {/* Atacadores */}
      <path d="M27 30 L31 27 M31 32 L35 29" stroke="#f8fafc" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
