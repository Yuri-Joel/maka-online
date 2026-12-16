"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { SQUAD_ORDERS, SQUAD_ORDER_LABEL, type SquadOrder } from "@maka/shared";
import { FistIcon, RotatePhoneIcon } from "@/components/icons/MakaIcons";
import { isTouchDevice } from "@/components/game/QualityMonitor";

interface MobileControlsProps {
  onMoveVector: (dx: number, dz: number) => void;
  onPunch: () => void;
  onGrab?: () => void;
  /** true enquanto o botão de guarda está premido */
  onBlock?: (down: boolean) => void;
  /** água: comprar à zungueira, dar a um colega ou beber */
  onUse?: () => void;
  /** destaca o botão de usar (zungueira perto, objecto perto ou garrafa na mão) */
  useHighlighted?: boolean;
  /** nome do objecto perto para apanhar */
  nearWeaponLabel?: string | null;
  /** atirar: true ao premir (começa a carregar), false ao largar (atira) */
  onThrow?: (down: boolean) => void;
  /** tem alguma coisa para atirar */
  canThrow?: boolean;
  /** trocar o objecto activo com o guardado (R) */
  onSwap?: () => void;
  /** botão de soco premido/largado (a AK dispara enquanto estiver premido) */
  onFire?: (down: boolean) => void;
  /** arma de fogo com balas na mão: o botão de soco passa a DISPARA */
  gunLoaded?: boolean;
  /** esquadrões: ordens ao esquadrão (Segue-me, Ataca, Defende) */
  onOrder?: (order: SquadOrder) => void;
  /** 1ª/2ª pessoa: arrastar o dedo do lado direito roda a câmara (píxeis na horizontal) */
  onLook?: (dxPx: number) => void;
}

/** vibração curta (Android); o iOS ignora */
function buzz(ms = 12) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // sem vibração
  }
}

/** a página já está instalada como app (PWA) */
function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: fullscreen)").matches ||
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** margem das bordas, contando com o entalhe do ecrã (safe area) */
const EDGE = 14;
const right = (px: number) => `calc(${px + EDGE}px + env(safe-area-inset-right))`;
const bottom = (px: number) => `calc(${px + EDGE}px + env(safe-area-inset-bottom))`;

export function MobileControls({
  onMoveVector,
  onPunch,
  onGrab,
  onBlock,
  onUse,
  useHighlighted,
  nearWeaponLabel,
  onThrow,
  canThrow,
  onSwap,
  onFire,
  gunLoaded,
  onOrder,
  onLook,
}: MobileControlsProps) {
  const zoneRef = useRef<HTMLDivElement>(null);
  const [touch, setTouch] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [fullscreen, setFullscreen] = useState(true);

  useEffect(() => {
    const check = () => {
      const t = isTouchDevice() || "ontouchstart" in window;
      setTouch(t);
      setIsPortrait(t && window.innerHeight > window.innerWidth);
      setFullscreen(!!document.fullscreenElement || isStandalone() || !document.documentElement.requestFullscreen);
    };
    check();
    window.addEventListener("resize", check);
    window.addEventListener("orientationchange", check);
    document.addEventListener("fullscreenchange", check);
    return () => {
      window.removeEventListener("resize", check);
      window.removeEventListener("orientationchange", check);
      document.removeEventListener("fullscreenchange", check);
    };
  }, []);

  // Joystick dinâmico: aparece onde o polegar toca, em qualquer sítio da metade esquerda do ecrã
  useEffect(() => {
    if (!touch || !zoneRef.current) return;
    let manager: import("nipplejs").JoystickManager | null = null;
    let cancelled = false;

    import("nipplejs").then((mod) => {
      if (cancelled || !zoneRef.current) return;
      const nipplejs = mod.default ?? mod;
      manager = nipplejs.create({
        zone: zoneRef.current,
        mode: "dynamic",
        color: "#FFD100",
        size: 120,
        threshold: 0.08,
        fadeTime: 120,
      });
      manager.on("move", (_, data) => {
        if (!data.vector) return;
        // zona morta pequena e resposta cheia a partir de 85% do raio (correr sem esticar o polegar até ao fim)
        const len = Math.hypot(data.vector.x, data.vector.y);
        if (len < 0.12) return onMoveVector(0, 0);
        const k = Math.min(1, len / 0.85) / len;
        // Em Three.js: +X é direita, +Z é para baixo (sul), logo invertemos o Y do joystick
        onMoveVector(data.vector.x * k, -data.vector.y * k);
      });
      manager.on("end", () => onMoveVector(0, 0));
    });

    return () => {
      cancelled = true;
      manager?.destroy();
      onMoveVector(0, 0);
    };
  }, [touch, onMoveVector]);

  async function goFullscreen() {
    try {
      await document.documentElement.requestFullscreen?.({ navigationUI: "hide" });
      const orientation = screen.orientation as ScreenOrientation & { lock?: (type: string) => Promise<void> };
      await orientation.lock?.("landscape");
    } catch {
      // alguns browsers (iOS) não deixam: instalar a app (Adicionar ao ecrã principal) resolve
    }
  }

  if (!touch) return null;

  return (
    <>
      {/* Aviso de modo paisagem em ecrãs verticais */}
      {isPortrait && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-candongueiro-navy/95 px-6 text-center backdrop-blur-sm">
          <RotatePhoneIcon className="h-16 w-16 animate-pulse text-accent-yellow" />
          <h2 className="mt-4 font-display text-2xl tracking-wide text-candongueiro-white">RODA O TELEMÓVEL</h2>
          <p className="mt-2 max-w-xs text-lg font-semibold text-text-muted">
            O Maka Online joga-se deitado (horizontal): o polegar esquerdo anda, o direito bate.
          </p>
          <button
            type="button"
            onClick={goFullscreen}
            className="mt-5 rounded-xl border-b-4 border-accent-yellow-dark bg-accent-yellow px-5 py-3 font-display text-base text-text-dark"
          >
            ECRÃ INTEIRO + DEITADO
          </button>
          <p className="mt-3 max-w-xs text-sm text-text-muted">
            Dica: no menu do browser, &quot;Adicionar ao ecrã principal&quot; instala o jogo como app.
          </p>
        </div>
      )}

      {/* Metade esquerda: joystick (aparece onde se toca) */}
      <div
        ref={zoneRef}
        className="fixed bottom-0 left-0 z-10 h-[78%] w-[46%] touch-none select-none"
        style={{ WebkitTouchCallout: "none" }}
        aria-label="Joystick de movimento: toca e arrasta na metade esquerda do ecrã"
      />

      {/* Metade direita (por baixo dos botões): arrastar roda a câmara em 1ª/2ª pessoa */}
      {onLook && <LookZone onLook={onLook} />}

      {/* Ecrã inteiro (no browser, fora da app instalada) */}
      {!fullscreen && !isPortrait && (
        <button
          type="button"
          onClick={goFullscreen}
          className="fixed left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/40 bg-black/55 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white/90"
          style={{ bottom: bottom(0) }}
        >
          Ecrã inteiro
        </button>
      )}

      {/* Esquadrões: três botões pequenos com as ordens, por cima dos botões de acção */}
      {onOrder && (
        <div className="fixed z-20 flex select-none gap-1.5" style={{ right: right(0), bottom: bottom(250) }}>
          {SQUAD_ORDERS.map((o, i) => (
            <button
              key={o}
              type="button"
              onTouchStart={(e) => {
                e.preventDefault();
                buzz();
                onOrder(o);
              }}
              onClick={() => onOrder(o)}
              className="touch-none rounded-lg border-2 border-candongueiro-white/70 bg-candongueiro-navy/85 px-2.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wide text-candongueiro-white active:scale-95"
            >
              {i + 1} {SQUAD_ORDER_LABEL[o]}
            </button>
          ))}
        </div>
      )}

      {/* Botões de acção em arco à volta do SOCO (polegar direito) */}
      <PadButton
        size={92}
        r={0}
        b={0}
        ariaLabel={gunLoaded ? "Disparar" : "Dar soco"}
        className={`border-candongueiro-white text-white ${gunLoaded ? "bg-red-700" : "bg-accent-red"}`}
        onDown={() => {
          buzz(gunLoaded ? 20 : 12);
          onPunch();
          onFire?.(true);
        }}
        onUp={() => onFire?.(false)}
      >
        <FistIcon className="h-8 w-8" />
        <span className="font-display text-xs tracking-wider">{gunLoaded ? "DISPARA" : "SOCO"}</span>
      </PadButton>

      {onBlock && (
        <PadButton
          size={66}
          r={106}
          b={2}
          ariaLabel="Guarda"
          className="border-candongueiro-white bg-candongueiro-blue text-white"
          onDown={() => onBlock(true)}
          onUp={() => onBlock(false)}
        >
          <span className="font-display text-[10px] tracking-wider">GUARDA</span>
        </PadButton>
      )}

      {onGrab && (
        <PadButton
          size={64}
          r={14}
          b={106}
          ariaLabel="Morote de Jiu-Jitsu (projectar)"
          className="border-candongueiro-white bg-accent-yellow text-text-dark"
          onDown={() => {
            buzz();
            onGrab();
          }}
        >
          <span className="font-display text-[10px] tracking-wider">MOROTE</span>
        </PadButton>
      )}

      {onThrow && (
        <PadButton
          size={60}
          r={96}
          b={86}
          ariaLabel="Atirar: premir para carregar, largar para atirar"
          className={
            canThrow
              ? "border-candongueiro-white bg-orange-500 text-white"
              : "border-candongueiro-white/40 bg-orange-950/70 text-orange-200/50"
          }
          onDown={() => onThrow(true)}
          onUp={() => onThrow(false)}
        >
          <span className="font-display text-[10px] tracking-wider">ATIRAR</span>
        </PadButton>
      )}

      {onUse && (
        <PadButton
          size={58}
          r={186}
          b={6}
          ariaLabel={nearWeaponLabel ? `Apanhar ${nearWeaponLabel}` : "Água: comprar, dar ou beber"}
          className={
            nearWeaponLabel
              ? "animate-pulse border-accent-yellow bg-amber-500 text-text-dark"
              : useHighlighted
                ? "animate-pulse border-accent-yellow bg-sky-500 text-white"
                : "border-candongueiro-white/70 bg-sky-900/80 text-sky-200"
          }
          onDown={() => {
            buzz();
            onUse();
          }}
        >
          <span className="font-display text-[10px] tracking-wider">{nearWeaponLabel ? "PEGAR" : "ÁGUA"}</span>
        </PadButton>
      )}

      {onSwap && (
        <PadButton
          size={48}
          r={176}
          b={84}
          ariaLabel="Trocar o objecto da mão com o guardado"
          className="border-candongueiro-white/70 bg-stone-800/85 text-white"
          onDown={() => {
            buzz();
            onSwap();
          }}
        >
          <span className="font-display text-[9px] tracking-wider">TROCA</span>
        </PadButton>
      )}
    </>
  );
}

/**
 * Botão redondo do comando. Usa pointer events com captura: cada dedo é seguido à parte (dá para andar, bater e
 * defender ao mesmo tempo) e largar fora do botão também conta como largar.
 */
function PadButton({
  size,
  r,
  b,
  ariaLabel,
  className,
  onDown,
  onUp,
  children,
}: {
  size: number;
  r: number;
  b: number;
  ariaLabel: string;
  className: string;
  onDown: () => void;
  onUp?: () => void;
  children: ReactNode;
}) {
  const held = useRef(false);
  const style: CSSProperties = { width: size, height: size, right: right(r), bottom: bottom(b), WebkitTouchCallout: "none" };
  const release = () => {
    if (!held.current) return;
    held.current = false;
    onUp?.();
  };
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      style={style}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        held.current = true;
        onDown();
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
      className={`fixed z-20 flex touch-none select-none flex-col items-center justify-center rounded-full border-4 shadow-xl transition-transform active:scale-90 ${className}`}
    >
      {children}
    </button>
  );
}

/** Zona do lado direito (atrás dos botões): arrastar roda a câmara. Segue só o primeiro dedo que lá tocar. */
function LookZone({ onLook }: { onLook: (dxPx: number) => void }) {
  const finger = useRef<{ id: number; x: number } | null>(null);
  return (
    <div
      className="fixed right-0 top-[18%] z-10 h-[82%] w-[54%] touch-none select-none"
      aria-hidden
      onPointerDown={(e) => {
        if (finger.current) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        finger.current = { id: e.pointerId, x: e.clientX };
      }}
      onPointerMove={(e) => {
        const f = finger.current;
        if (!f || f.id !== e.pointerId) return;
        onLook(e.clientX - f.x);
        f.x = e.clientX;
      }}
      onPointerUp={(e) => {
        if (finger.current?.id === e.pointerId) finger.current = null;
      }}
      onPointerCancel={() => {
        finger.current = null;
      }}
    />
  );
}
