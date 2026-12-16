import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Desenvolvedores · Maka Online",
  description: "Quem faz o Maka Online.",
};

/** Quem fez (só os nomes de código). */
const DEVS = [
  { codename: "adobeCss", role: "Código, servidor e porrada" },
  { codename: "DevCC", role: "Mapas, bonecos e confusão" },
];

/** Frases de zueira (sem ofender ninguém). */
const ZUEIRA = [
  "Queres saber quem fez? Primeiro ganha uma partida, depois falamos kkkk",
  "O programador não dorme, só faz respawn.",
  "Se o teu boneco caiu, a culpa é da net, nunca do teu dedo kkk",
  "Bug não é bug, é a polícia do bairro a trabalhar.",
  "A zungueira vende água, nós vendemos confusão. Grátis.",
  "Levou 3 tiros de 38 e ainda quer falar? Volta pra fila kkkk",
  "Quem tem aura não discute, só bate.",
  "Este jogo foi testado no candongueiro, entre o Golf 2 e a Ilha.",
];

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

        <section className="mt-6 rounded-2xl border-3 border-candongueiro-blue bg-surface-card p-6 text-center">
          <p className="font-display text-3xl tracking-wide">QUERES SABER PORQUÊ?</p>
          <p className="mt-2 text-xl font-extrabold text-accent-yellow">Joga e diverte-te. kkkkk</p>
          <Link
            href="/"
            className="mt-5 inline-block rounded-xl border-b-4 border-accent-yellow-dark bg-accent-yellow px-6 py-2.5 font-display text-lg text-text-dark"
          >
            BORA JOGAR
          </Link>
        </section>

        <section className="mt-8">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-accent-yellow">Feito por</h2>
          <ul className="mt-2 grid gap-3 sm:grid-cols-2">
            {DEVS.map((d) => (
              <li key={d.codename} className="rounded-2xl border-2 border-white/10 bg-surface-card/70 px-4 py-3">
                <p className="text-3xl font-extrabold tracking-wide">{d.codename}</p>
                <p className="text-sm font-semibold text-text-muted">{d.role}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-8">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-accent-yellow">Palavras dos devs</h2>
          <ul className="mt-2 space-y-2">
            {ZUEIRA.map((z) => (
              <li key={z} className="rounded-xl border-l-4 border-accent-yellow bg-surface-card/70 px-4 py-2.5 text-base font-bold">
                {z}
              </li>
            ))}
          </ul>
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
