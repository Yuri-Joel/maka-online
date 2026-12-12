import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Desenvolvedores · Maka Online",
  description: "Quem faz o Maka Online.",
};

const CREDITS = [
  { what: "Bonecos e animações", who: "Quaternius (Universal Base Characters e Universal Animation Library)", license: "CC0" },
  { what: "Carros", who: "Kenney (Car Kit)", license: "CC0" },
];

export default function DevelopersPage() {
  return (
    <main className="flex min-h-screen flex-col bg-candongueiro-navy text-candongueiro-white">
      <div className="candongueiro-stripe h-3 w-full shrink-0" />
      <div className="mx-auto w-full max-w-2xl flex-1 px-5 py-8">
        <Link href="/" className="text-sm font-extrabold uppercase tracking-wider text-text-muted hover:text-candongueiro-white">
          ← Início
        </Link>
        <h1 className="mt-4 font-display text-4xl tracking-wide text-accent-yellow">DESENVOLVEDORES</h1>

        <section className="mt-6 flex flex-col items-center gap-5 rounded-2xl border-3 border-candongueiro-blue bg-surface-card p-6 sm:flex-row sm:items-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- foto de perfil, sem precisar de configurar o next/image */}
          <img
            src="https://avatars.githubusercontent.com/u/130356961?s=400&v=4"
            alt="Foto de Yuri Joel Kinavuidi Gomes"
            width={128}
            height={128}
            className="h-32 w-32 shrink-0 rounded-2xl border-4 border-accent-yellow object-cover"
          />
          <div className="text-center sm:text-left">
            <h2 className="text-2xl font-extrabold">Yuri Joel Kinavuidi Gomes</h2>
            <p className="mt-1 text-lg font-semibold text-text-muted">Criador e programador do Maka Online</p>
            <p className="mt-3 text-base font-bold">
              Queres saber para quê? Você joga só kkkkk.{" "}
              <span className="text-accent-yellow">Boa sorte, campeão!</span>
            </p>
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-accent-yellow">Recursos usados</h2>
          <ul className="mt-2 space-y-2">
            {CREDITS.map((c) => (
              <li key={c.what} className="rounded-xl border-2 border-white/10 bg-surface-card/70 px-4 py-2.5 text-sm">
                <span className="font-extrabold">{c.what}:</span> <span className="text-text-muted">{c.who}</span>{" "}
                <span className="text-xs font-bold text-text-muted">({c.license})</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <div className="candongueiro-stripe h-3 w-full shrink-0" />
    </main>
  );
}
