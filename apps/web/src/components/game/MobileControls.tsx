"use client";

import { useEffect, useRef, useState } from "react";
import { SQUAD_ORDERS, SQUAD_ORDER_LABEL, type SquadOrder } from "@maka/shared";
import { FistIcon, RotatePhoneIcon } from "@/components/icons/MakaIcons";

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
}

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
}: MobileControlsProps) {
  const zoneRef = useRef<HTMLDivElement>(null);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);

  useEffect(() => {
    const checkDevice = () => {
      const hasTouch =
        "ontouchstart" in window || navigator.maxTouchPoints > 0;
      setIsTouchDevice(hasTouch);
      setIsPortrait(hasTouch && window.innerHeight > window.innerWidth);
    };

    checkDevice();
    window.addEventListener("resize", checkDevice);
    window.addEventListener("orientationchange", checkDevice);
    return () => {
      window.removeEventListener("resize", checkDevice);
      window.removeEventListener("orientationchange", checkDevice);
    };
  }, []);

  useEffect(() => {
    if (!isTouchDevice || !zoneRef.current) return;

    let manager: import("nipplejs").JoystickManager | null = null;
    let cancelled = false;

    import("nipplejs").then((mod) => {
      if (cancelled || !zoneRef.current) return;
      const nipplejs = mod.default ?? mod;
      manager = nipplejs.create({
        zone: zoneRef.current,
        mode: "static",
        position: { left: "78px", bottom: "78px" },
        color: "#FFD100",
        size: 112,
      });

      manager.on("move", (_, data) => {
        if (!data.vector) return;
        // Em Three.js: +X é direita, +Z é para baixo (sul), logo invertemos Y do joystick
        onMoveVector(data.vector.x, -data.vector.y);
      });

      manager.on("end", () => {
        onMoveVector(0, 0);
      });
    });

    return () => {
      cancelled = true;
      manager?.destroy();
    };
  }, [isTouchDevice, onMoveVector]);

  async function handleTryLandscape() {
    try {
      await document.documentElement.requestFullscreen?.();
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (type: string) => Promise<void>;
      };
      await orientation.lock?.("landscape");
    } catch {
      // Alguns browsers iOS/Android não permitem lock programático fora de PWA
    }
  }

  if (!isTouchDevice) return null;

  return (
    <>
      {/* Aviso de Modo Paisagem em ecrãs verticais */}
      {isPortrait && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-candongueiro-navy/95 px-6 text-center backdrop-blur-sm">
          <RotatePhoneIcon className="h-16 w-16 animate-pulse text-accent-yellow" />
          <h2 className="mt-4 font-display text-2xl tracking-wide text-candongueiro-white">
            RODA O TELEMÓVEL
          </h2>
          <p className="mt-2 max-w-xs text-lg font-semibold text-text-muted">
            O Maka Online joga-se em modo paisagem (horizontal) para controlares
            melhor a fila da água.
          </p>
          <button
            type="button"
            onClick={handleTryLandscape}
            className="mt-5 rounded-xl border-b-4 border-accent-yellow-dark bg-accent-yellow px-5 py-3 font-display text-base text-text-dark"
          >
            ATIVAR PAISAGEM
          </button>
        </div>
      )}

      {/* Joystick Virtual (Esquerda) */}
      <div
        ref={zoneRef}
        className="fixed bottom-0 left-0 z-20 h-44 w-44 touch-none select-none"
        aria-label="Joystick de movimento"
      />

      {/* Esquadrões: três botões pequenos com as ordens, por cima dos botões de acção */}
      {onOrder && (
        <div className="fixed bottom-56 right-4 z-20 flex select-none gap-1.5">
          {SQUAD_ORDERS.map((o, i) => (
            <button
              key={o}
              type="button"
              onTouchStart={(e) => {
                e.preventDefault();
                onOrder(o);
              }}
              onClick={() => onOrder(o)}
              className="rounded-lg border-2 border-candongueiro-white/70 bg-candongueiro-navy/85 px-2 py-1 text-[10px] font-extrabold uppercase tracking-wide text-candongueiro-white active:scale-95"
            >
              {i + 1} {SQUAD_ORDER_LABEL[o]}
            </button>
          ))}
        </div>
      )}

      {/* Botões de acção (direita): soco grande, e à volta agarrar, guarda, água e atirar */}
      <div className="fixed bottom-6 right-6 z-20 select-none">
        {onGrab && (
          <ActionButton label="MOROTE" ariaLabel="Morote de Jiu-Jitsu (projectar)" className="absolute -top-20 right-0" onPress={onGrab} />
        )}
        {onUse && (
          <button
            type="button"
            aria-label={nearWeaponLabel ? `Apanhar ${nearWeaponLabel}` : "Água: comprar, dar ou beber"}
            onTouchStart={(e) => {
              e.preventDefault();
              onUse();
            }}
            onClick={onUse}
            className={`absolute -left-36 bottom-2 flex h-12 w-12 items-center justify-center rounded-full border-4 font-display text-[10px] tracking-wider shadow-xl transition active:scale-95 ${
              nearWeaponLabel
                ? "animate-pulse border-accent-yellow bg-amber-500 text-text-dark"
                : useHighlighted
                  ? "animate-pulse border-accent-yellow bg-sky-500 text-white"
                  : "border-candongueiro-white/70 bg-sky-900/80 text-sky-200"
            }`}
          >
            {nearWeaponLabel ? "PEGAR" : "ÁGUA"}
          </button>
        )}
        {onThrow && (
          <button
            type="button"
            aria-label="Atirar: premir para carregar, largar para atirar"
            onTouchStart={(e) => {
              e.preventDefault();
              onThrow(true);
            }}
            onTouchEnd={() => onThrow(false)}
            onTouchCancel={() => onThrow(false)}
            onMouseDown={() => onThrow(true)}
            onMouseUp={() => onThrow(false)}
            onMouseLeave={() => onThrow(false)}
            className={`absolute -left-36 -top-12 flex h-14 w-14 items-center justify-center rounded-full border-4 font-display text-[10px] tracking-wider shadow-xl transition active:scale-95 ${
              canThrow
                ? "border-candongueiro-white bg-orange-500 text-white"
                : "border-candongueiro-white/40 bg-orange-950/70 text-orange-200/50"
            }`}
          >
            ATIRAR
          </button>
        )}
        {onSwap && (
          <button
            type="button"
            aria-label="Trocar o objecto da mão com o guardado"
            onTouchStart={(e) => {
              e.preventDefault();
              onSwap();
            }}
            onMouseDown={onSwap}
            className="absolute -left-52 top-4 flex h-11 w-11 items-center justify-center rounded-full border-2 border-candongueiro-white/70 bg-stone-800/85 font-display text-[9px] tracking-wider text-white shadow-xl transition active:scale-95"
          >
            TROCA
          </button>
        )}
        {onBlock && (
          <button
            type="button"
            aria-label="Guarda"
            onTouchStart={(e) => {
              e.preventDefault();
              onBlock(true);
            }}
            onTouchEnd={() => onBlock(false)}
            onTouchCancel={() => onBlock(false)}
            onMouseDown={() => onBlock(true)}
            onMouseUp={() => onBlock(false)}
            onMouseLeave={() => onBlock(false)}
            className="absolute -left-16 -top-16 flex h-14 w-14 items-center justify-center rounded-full border-4 border-candongueiro-white bg-candongueiro-blue font-display text-[10px] tracking-wider text-white shadow-xl transition active:scale-95"
          >
            GUARDA
          </button>
        )}
        <button
          type="button"
          onTouchStart={(e) => {
            e.preventDefault();
            onPunch();
            onFire?.(true);
          }}
          onTouchEnd={() => onFire?.(false)}
          onTouchCancel={() => onFire?.(false)}
          onClick={onPunch}
          aria-label={gunLoaded ? "Disparar" : "Dar soco"}
          className="flex h-20 w-20 flex-col items-center justify-center rounded-full border-4 border-candongueiro-white bg-accent-red text-white shadow-2xl transition active:scale-95"
        >
          <FistIcon className="h-8 w-8" />
          <span className="font-display text-xs tracking-wider">{gunLoaded ? "DISPARA" : "SOCO"}</span>
        </button>
      </div>
    </>
  );
}

function ActionButton({
  label,
  ariaLabel,
  className,
  onPress,
}: {
  label: string;
  ariaLabel: string;
  className: string;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onTouchStart={(e) => {
        e.preventDefault();
        onPress();
      }}
      onClick={onPress}
      className={`${className} flex h-16 w-16 items-center justify-center rounded-full border-4 border-candongueiro-white bg-accent-yellow font-display text-xs tracking-wider text-text-dark shadow-xl transition active:scale-95`}
    >
      {label}
    </button>
  );
}
