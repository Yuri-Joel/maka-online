"use client";

import type { MapId } from "@maka/shared";
import { LOBBY_MAP_CARDS } from "@/lib/mapsRegistry";

export function MapIllustration({ id, className = "h-14 w-full" }: { id: MapId; className?: string }) {
  if (id === "ilha") {
    return (
      <svg viewBox="0 0 120 64" className={`${className} rounded-lg border-2 border-candongueiro-navy/40`}>
        {/* Céu pôr-do-sol */}
        <rect width="120" height="34" fill="#fb923c" />
        <circle cx="92" cy="18" r="9" fill="#fde047" />
        {/* Mar */}
        <rect y="34" width="120" height="14" fill="#0284c7" />
        {/* Areia */}
        <rect y="48" width="120" height="16" fill="#e7c697" />
        {/* Coqueiro */}
        <path d="M22 50 Q26 32 24 20" stroke="#78350f" strokeWidth="3.5" fill="none" />
        <path d="M24 20 L12 24 M24 20 L35 23 M24 20 L18 12 M24 20 L31 13" stroke="#15803d" strokeWidth="2.5" strokeLinecap="round" />
        {/* Chata */}
        <path d="M68 50 L96 50 L92 56 L72 56 Z" fill="#0284c7" stroke="#f8fafc" strokeWidth="1" />
        {/* Barraca */}
        <rect x="40" y="39" width="18" height="11" fill="#92400e" />
        <polygon points="37,39 61,39 58,33 40,33" fill="#0057B8" />
      </svg>
    );
  }

  if (id === "golf2") {
    return (
      <svg viewBox="0 0 120 64" className={`${className} rounded-lg border-2 border-candongueiro-navy/40`}>
        {/* Céu meio-dia */}
        <rect width="120" height="28" fill="#93c5fd" />
        {/* Terra vermelha */}
        <rect y="28" width="120" height="36" fill="#b95835" />
        {/* Casas de bloco e pintadas */}
        <rect x="6" y="14" width="22" height="18" fill="#78716c" />
        <rect x="5" y="12" width="24" height="3" fill="#94a3b8" />
        <rect x="90" y="12" width="24" height="20" fill="#f59e0b" />
        <rect x="89" y="10" width="26" height="3" fill="#94a3b8" />
        {/* Campo do Bairro e balizas */}
        <rect x="34" y="34" width="52" height="22" fill="#c96e46" stroke="#f8fafc" strokeWidth="1" strokeDasharray="3 2" />
        <path d="M35 41 L35 35 L38 35" stroke="#e2e8f0" strokeWidth="1.5" fill="none" />
        <path d="M85 41 L85 35 L82 35" stroke="#e2e8f0" strokeWidth="1.5" fill="none" />
        {/* Bola */}
        <circle cx="60" cy="45" r="2.6" fill="#f8fafc" />
      </svg>
    );
  }

  if (id === "viana") {
    return (
      <svg viewBox="0 0 120 64" className={`${className} rounded-lg border-2 border-candongueiro-navy/40`}>
        <rect width="120" height="28" fill="#8ec5e8" />
        <rect y="28" width="120" height="36" fill="#a8643a" />
        <rect x="6" y="10" width="24" height="20" fill="#cbd5e1" />
        <rect x="34" y="14" width="22" height="16" fill="#eab308" />
        <rect x="90" y="9" width="24" height="21" fill="#7492a6" />
        <rect y="45" width="120" height="10" fill="#475569" />
        <rect x="8" y="49" width="104" height="1" fill="#facc15" />
        <rect x="40" y="41" width="18" height="8" rx="1.5" fill="#0057B8" />
        <rect x="40" y="41" width="18" height="2.5" fill="#f8fafc" />
        <rect x="64" y="41" width="18" height="8" rx="1.5" fill="#0057B8" />
        <rect x="64" y="41" width="18" height="2.5" fill="#f8fafc" />
      </svg>
    );
  }

  if (id === "talatona") {
    return (
      <svg viewBox="0 0 120 64" className={`${className} rounded-lg border-2 border-candongueiro-navy/40`}>
        <rect width="120" height="28" fill="#8da4be" />
        <rect y="28" width="120" height="36" fill="#4b525c" />
        {/* Viaduto do metro */}
        <rect x="0" y="16" width="54" height="3.5" fill="#3f5c45" />
        <rect x="6" y="9" width="22" height="7" rx="1" fill="#d8dce0" />
        <rect x="6" y="13.5" width="22" height="1.5" fill="#2563eb" />
        {/* Prédios com terraço verde */}
        <rect x="30" y="10" width="20" height="24" fill="#d9624b" />
        <rect x="30" y="8" width="20" height="3" fill="#72a13b" />
        <rect x="56" y="6" width="26" height="28" fill="#f2ede4" />
        <rect x="56" y="4" width="26" height="3.5" fill="#72a13b" />
        <rect x="88" y="8" width="24" height="26" fill="#9e2a2b" />
        {/* Asfalto com faixas brancas e táxi */}
        <line x1="6" y1="50" x2="114" y2="50" stroke="#f8fafc" strokeWidth="1.2" strokeDasharray="6 4" />
        <rect x="64" y="42" width="16" height="6.5" rx="1.5" fill="#facc15" />
      </svg>
    );
  }

  if (id === "malueca") {
    return (
      <svg viewBox="0 0 120 64" className={`${className} rounded-lg border-2 border-candongueiro-navy/40`}>
        <rect width="120" height="28" fill="#93c5fd" />
        <rect y="28" width="120" height="36" fill="#944d2f" />
        <rect x="6" y="15" width="18" height="15" fill="#d2b48c" />
        <rect x="5" y="13" width="20" height="3" fill="#7c2d12" />
        <rect x="28" y="17" width="16" height="13" fill="#c88d74" />
        <rect x="27" y="15" width="18" height="3" fill="#94a3b8" />
        <rect x="88" y="14" width="22" height="16" fill="#7da0b5" />
        <rect x="87" y="12" width="24" height="3" fill="#7c2d12" />
        <ellipse cx="32" cy="44" rx="14" ry="4" fill="#5b351f" />
        <ellipse cx="82" cy="52" rx="16" ry="4.5" fill="#5b351f" />
      </svg>
    );
  }

  if (id === "cazenga") {
    return (
      <svg viewBox="0 0 120 64" className={`${className} rounded-lg border-2 border-candongueiro-navy/40`}>
        <rect width="120" height="24" fill="#93c5fd" />
        <rect y="24" width="120" height="40" fill="#a6653f" />
        {/* Muitas casas separadas por becos estreitos */}
        <rect x="4" y="10" width="14" height="16" fill="#d2b48c" />
        <rect x="22" y="12" width="12" height="14" fill="#c88d74" />
        <rect x="38" y="10" width="14" height="16" fill="#7da0b5" />
        <rect x="56" y="13" width="12" height="13" fill="#d4b362" />
        <rect x="72" y="11" width="14" height="15" fill="#9bb08b" />
        <rect x="90" y="10" width="12" height="16" fill="#e2dbd0" />
        <rect x="106" y="12" width="10" height="14" fill="#b87f6d" />
        {/* Labirinto de becos */}
        <path d="M20 26 V58 M36 26 V58 M54 26 V58 M70 26 V58 M88 26 V58 M104 26 V58" stroke="#7c3e1d" strokeWidth="2.5" />
        <path d="M4 37 H116 M4 49 H116" stroke="#7c3e1d" strokeWidth="2.5" />
      </svg>
    );
  }

  if (id === "bairro") {
    return (
      <svg viewBox="0 0 120 64" className={`${className} rounded-lg border-2 border-candongueiro-navy/40`}>
        {/* Céu */}
        <rect width="120" height="28" fill="#7dd3fc" />
        {/* Terra batida */}
        <rect y="28" width="120" height="36" fill="#b07a4f" />
        {/* Casas de bloco com zinco */}
        <rect x="6" y="12" width="20" height="20" fill="#e2e8f0" />
        <rect x="5" y="10" width="22" height="3" fill="#94a3b8" />
        <rect x="30" y="16" width="16" height="16" fill="#f59e0b" />
        <rect x="29" y="14" width="18" height="3" fill="#94a3b8" />
        <rect x="94" y="13" width="20" height="19" fill="#14b8a6" />
        <rect x="93" y="11" width="22" height="3" fill="#94a3b8" />
        {/* Avenida e um candongueiro */}
        <rect y="44" width="120" height="9" fill="#475569" />
        <rect x="10" y="48" width="100" height="1" fill="#facc15" />
        <rect x="62" y="41" width="22" height="9" fill="#0057B8" rx="2" />
        <rect x="62" y="41" width="22" height="3" fill="#f8fafc" />
        {/* Poça de lama */}
        <ellipse cx="30" cy="58" rx="12" ry="3" fill="#6b4a2f" />
      </svg>
    );
  }

  return null;
}

export function MapPicker({
  value,
  onChange,
  onQuickPlay,
}: {
  value: MapId;
  onChange: (id: MapId) => void;
  onQuickPlay?: () => void;
}) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-extrabold uppercase tracking-wider text-text-muted">
          Mapa do Bairro
        </span>
        {onQuickPlay && (
          <button
            type="button"
            onClick={onQuickPlay}
            className="rounded-lg border-2 border-accent-yellow bg-accent-yellow/15 px-2.5 py-0.5 text-xs font-extrabold uppercase tracking-wider text-accent-yellow transition hover:bg-accent-yellow hover:text-text-dark"
          >
            Jogo Rápido (Aleatório)
          </button>
        )}
      </div>

      <div className="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
        {LOBBY_MAP_CARDS.map((card) => {
          const active = value === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => onChange(card.id)}
              className={`group relative flex flex-col rounded-xl border-3 p-2 text-left transition ${
                active
                  ? "border-accent-yellow bg-candongueiro-blue-dark shadow-lg"
                  : "border-white/20 bg-candongueiro-navy/80 hover:border-white/50"
              }`}
            >
              <MapIllustration id={card.id} />
              <span
                className="mt-1.5 inline-block self-start rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white"
                style={{ backgroundColor: card.accentHex }}
              >
                {card.badge}
              </span>
              <span className="mt-1 font-display text-xs leading-tight tracking-wide text-candongueiro-white">
                {card.name}
              </span>
              <span className="mt-0.5 line-clamp-2 text-[11px] font-semibold leading-tight text-text-muted">
                {card.subtitle}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
