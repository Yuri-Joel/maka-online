"use client";

import { useEffect, useRef, useState } from "react";
import { FistIcon, RotatePhoneIcon } from "@/components/icons/MakaIcons";

interface MobileControlsProps {
  onMoveVector: (dx: number, dz: number) => void;
  onPunch: () => void;
  onKick?: () => void;
  onGrab?: () => void;
  /** true enquanto o botão de guarda está premido */
  onBlock?: (down: boolean) => void;
  /** água: comprar à zungueira, dar a um colega ou beber */
  onUse?: () => void;
  /** destaca o botão de água (zungueira perto ou garrafa na mão) */
  useHighlighted?: boolean;
}

export function MobileControls({ onMoveVector, onPunch, onKick, onGrab, onBlock, onUse, useHighlighted }: MobileControlsProps) {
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

      {/* Botões de acção (direita): soco grande, e à volta pontapé, agarrar e guarda */}
      <div className="fixed bottom-6 right-6 z-20 select-none">
        {onKick && (
          <ActionButton label="PÉ" ariaLabel="Dar pontapé" className="absolute -left-20 bottom-0" onPress={onKick} />
        )}
        {onGrab && (
          <ActionButton label="AGARRA" ariaLabel="Agarrar e projectar" className="absolute -top-20 right-0" onPress={onGrab} />
        )}
        {onUse && (
          <button
            type="button"
            aria-label="Água: comprar, dar ou beber"
            onTouchStart={(e) => {
              e.preventDefault();
              onUse();
            }}
            onClick={onUse}
            className={`absolute -left-36 bottom-2 flex h-12 w-12 items-center justify-center rounded-full border-4 font-display text-[10px] tracking-wider shadow-xl transition active:scale-95 ${
              useHighlighted
                ? "animate-pulse border-accent-yellow bg-sky-500 text-white"
                : "border-candongueiro-white/70 bg-sky-900/80 text-sky-200"
            }`}
          >
            ÁGUA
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
          }}
          onClick={onPunch}
          aria-label="Dar soco"
          className="flex h-20 w-20 flex-col items-center justify-center rounded-full border-4 border-candongueiro-white bg-accent-red text-white shadow-2xl transition active:scale-95"
        >
          <FistIcon className="h-8 w-8" />
          <span className="font-display text-xs tracking-wider">SOCO</span>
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
