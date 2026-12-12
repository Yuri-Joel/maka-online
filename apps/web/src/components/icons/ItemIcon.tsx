import type { ItemKind } from "@maka/shared";

/** Ícones simples dos objectos (HUD), desenhados em SVG 24×24. */
export function ItemIcon({ kind, className = "h-5 w-5" }: { kind: ItemKind; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      {ICONS[kind]}
    </svg>
  );
}

const ICONS: Record<ItemKind, React.ReactNode> = {
  pistola: (
    <g>
      <path d="M3 8h16v4H9l-1 7H4l1-7H3z" fill="#334155" stroke="#cbd5e1" strokeWidth="0.8" />
      <rect x="17" y="7" width="3" height="2" fill="#cbd5e1" />
    </g>
  ),
  ak: (
    <g>
      <path d="M1 10h15l6-1v3H16l-1 2h-3l-1 6H8l1-6H5l-3 3H1z" fill="#3f2a14" stroke="#d6a15f" strokeWidth="0.7" />
      <path d="M11 12l2 6h-2.5l-1.5-6z" fill="#1f2937" />
    </g>
  ),
  pedra: <path d="M5 15l2-6 6-3 6 3 1 6-4 4H9z" fill="#9ca3af" stroke="#e5e7eb" strokeWidth="1" />,
  garrafa: (
    <g>
      <path d="M10 3h4v4l2 3v11H8V10l2-3z" fill="#22c55e" stroke="#bbf7d0" strokeWidth="1" />
      <rect x="9" y="12" width="6" height="4" fill="#fef9c3" />
    </g>
  ),
  faca: (
    <g transform="rotate(-45 12 12)">
      <rect x="10.5" y="14" width="3" height="7" rx="1" fill="#1f2937" stroke="#9ca3af" strokeWidth="0.8" />
      <path d="M10.5 14V5l3-2v11z" fill="#e5e7eb" />
    </g>
  ),
  catana: (
    <g transform="rotate(-45 12 12)">
      <rect x="10.5" y="17" width="3" height="5" rx="1" fill="#78350f" />
      <rect x="8.5" y="16" width="7" height="1.5" fill="#334155" />
      <path d="M10.5 16V3.5l3-1.5v14z" fill="#e2e8f0" />
    </g>
  ),
  pau: <rect x="10.5" y="2" width="3" height="20" rx="1.4" transform="rotate(-40 12 12)" fill="#b45309" stroke="#fcd34d" strokeWidth="0.6" />,
  tabua: (
    <g transform="rotate(-25 12 12)">
      <rect x="8" y="2" width="8" height="20" rx="0.5" fill="#c08a4e" stroke="#fde68a" strokeWidth="0.6" />
      <circle cx="13.5" cy="7" r="0.9" fill="#475569" />
    </g>
  ),
  remo: (
    <g transform="rotate(-40 12 12)">
      <rect x="11" y="2" width="2" height="14" rx="1" fill="#a16207" stroke="#fde68a" strokeWidth="0.5" />
      <rect x="9" y="15" width="6" height="7" rx="1.5" fill="#0ea5e9" stroke="#e0f2fe" strokeWidth="0.6" />
    </g>
  ),
  bloco: (
    <g>
      <rect x="3" y="7" width="18" height="10" rx="0.8" fill="#9ca3af" stroke="#e5e7eb" strokeWidth="0.8" />
      <rect x="6" y="9.5" width="4.5" height="5" fill="#4b5563" />
      <rect x="13.5" y="9.5" width="4.5" height="5" fill="#4b5563" />
    </g>
  ),
  bidao: (
    <g>
      <rect x="5" y="7" width="14" height="14" rx="2" fill="#facc15" stroke="#fef08a" strokeWidth="1" />
      <rect x="9" y="3.5" width="7" height="3.5" rx="1" fill="#eab308" />
      <circle cx="7.5" cy="5.5" r="1.4" fill="#1d4ed8" />
    </g>
  ),
};
