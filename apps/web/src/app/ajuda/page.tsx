import type { Metadata } from "next";
import Link from "next/link";
import {
  ARREST_MS,
  POLICE_JAIL_MS,
  SQUAD_MAX_LEADERS,
  CREW_MAX_JOINED,
  CREW_MAX_OWNED,
  CREWS_MIN_CREWS,
  CREWS_MIN_PER_CREW,
  FIREARM_WAVES_MS,
  HP_PER_LIFE,
  ITEMS,
  MATCH_DURATION_MS,
  MAX_LIVES,
  MAX_PLAYERS,
  QUICK_FILL_BOTS,
  SQUAD_SIZE_MAX,
  SQUAD_SIZE_MIN,
  type ItemKind,
} from "@maka/shared";
import { LOBBY_MAP_CARDS } from "@/lib/mapsRegistry";

export const metadata: Metadata = {
  title: "Ajuda · Maka Online",
  description: "Como se joga o Maka Online: controlos, modos, grupos, armas, polícia e XP.",
};

/**
 * Ajuda: todas as regras do jogo numa página. Os números vêm do @maka/shared (os mesmos que o servidor usa),
 * por isso não ficam desactualizados quando se afinam as regras.
 */

const minutes = Math.round(MATCH_DURATION_MS / 60_000);
const mmss = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.round((ms % 60_000) / 1000)).padStart(2, "0")}`;
const firearmTimes = FIREARM_WAVES_MS.map((ms) => (ms < 60_000 ? `${ms / 1000} s` : mmss(ms))).join(" e aos ");

const SECTIONS = [
  { id: "objectivo", title: "O objectivo" },
  { id: "controlos", title: "Controlos" },
  { id: "modos", title: "Modos de jogo" },
  { id: "grupos", title: "Grupos e amigos" },
  { id: "vidas", title: "Vidas, KOs e aura" },
  { id: "objectos", title: "Objectos e armas" },
  { id: "armas-de-fogo", title: "Armas de fogo" },
  { id: "agua", title: "Água e zungueira" },
  { id: "policia", title: "MAKA e polícia" },
  { id: "rua", title: "Figurantes e carros" },
  { id: "xp", title: "XP, níveis e rankings" },
  { id: "mapas", title: "Mapas" },
  { id: "problemas", title: "Problemas e dicas" },
] as const;

const KEYS: Array<[string, string]> = [
  ["W A S D", "andar (nas câmaras de trás, relativo à câmara)"],
  ["J ou clique esquerdo", "soco, golpe com a arma na mão (combo: esquerdo, direito, gancho) ou disparar"],
  ["L", "agarrar e projectar (morote)"],
  ["Espaço ou clique direito", "defender; com bidão ou tábua, levantar o escudo"],
  ["Q (manter)", "atirar o objecto da mão; quanto mais tempo, mais longe"],
  ["E", "apanhar objecto · comprar, dar ou beber água"],
  ["R", "trocar o objecto da mão pelo guardado"],
  ["G", "largar o que tens na mão"],
  ["V", "mudar a câmara: normal, 2ª pessoa (por cima do ombro), 1ª pessoa"],
  ["Rato / ← →", "nas câmaras de 2ª e 1ª pessoa: rodar a vista (o 1º clique prende o rato, Esc solta)"],
  ["1 · 2 · 3", "esquadrões: ordens aos bots (segue-me, ataca, defende)"],
  ["M", "mostrar ou esconder o mapa"],
  ["T", "abrir o chat"],
];

const ITEM_ORDER: ItemKind[] = ["pedra", "garrafa", "faca", "pau", "catana", "tabua", "bidao", "remo", "bloco"];
const ITEM_NOTE: Partial<Record<ItemKind, string>> = {
  pedra: "Empilham-se até 3. Só se atira.",
  garrafa: "Parte-se ao bater e atordoa 1 s.",
  faca: "Rápida a bater.",
  catana: "A mais forte à mão.",
  tabua: "Escudo: aguenta 7 golpes.",
  bidao: "Escudo: aguenta 3 golpes. Atirado, ressalta.",
  remo: "Só na Ilha.",
  bloco: "Só no Golf 2. Pesado e lento: atira longe quem leva.",
};

function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="mt-10 scroll-mt-6 font-display text-2xl tracking-wide text-accent-yellow">
      {children}
    </h2>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return <p className="mt-2 text-[15px] font-semibold leading-relaxed text-candongueiro-white/85">{children}</p>;
}

function Li({ children }: { children: React.ReactNode }) {
  return <li className="text-[15px] font-semibold leading-relaxed text-candongueiro-white/85">{children}</li>;
}

export default function HelpPage() {
  return (
    <main className="flex min-h-screen flex-col bg-candongueiro-navy text-candongueiro-white">
      <div className="candongueiro-stripe h-3 w-full shrink-0" />
      <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-8">
        <Link href="/" className="text-sm font-extrabold uppercase tracking-wider text-text-muted hover:text-candongueiro-white">
          ← Início
        </Link>
        <h1 className="mt-4 font-display text-4xl tracking-wide text-accent-yellow">AJUDA</h1>
        <p className="mt-1 text-base font-bold text-candongueiro-white/80">Tudo o que precisas de saber para não levar porrada à toa.</p>

        <nav aria-label="Secções" className="mt-6 rounded-2xl border-2 border-white/10 bg-surface-card/70 p-4">
          <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
            {SECTIONS.map((s, i) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-sm font-extrabold text-candongueiro-white hover:text-accent-yellow">
                  {i + 1}. {s.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <H2 id="objectivo">O OBJECTIVO</H2>
        <P>
          Partidas de {minutes} minutos, até {MAX_PLAYERS} lutadores, na rua. Derruba os rivais (KO), não fiques no chão
          e não deixes a polícia apanhar-te. As vidas são infinitas: cais e voltas, e a partida dura sempre os {minutes}{" "}
          minutos. Ganha quem fizer mais KOs. Empate em KOs: ganha quem caiu menos vezes.
        </P>

        <H2 id="controlos">CONTROLOS</H2>
        <h3 className="mt-3 text-sm font-extrabold uppercase tracking-wider text-candongueiro-white">Computador</h3>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-2xl bg-surface-card/70 p-4">
          {KEYS.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-sm font-extrabold text-accent-yellow">{k}</dt>
              <dd className="text-sm font-semibold text-candongueiro-white/85">{v}</dd>
            </div>
          ))}
        </dl>
        <h3 className="mt-4 text-sm font-extrabold uppercase tracking-wider text-candongueiro-white">Telemóvel</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <Li>Põe o telemóvel deitado. O joystick aparece onde puseres o polegar, na metade esquerda.</Li>
          <Li>Os botões à direita: SOCO (ou DISPARA, com arma de fogo) no meio e à volta GUARDA, MOROTE (agarrar), ATIRAR, TROCA e ÁGUA (PEGAR, ao pé de um objecto).</Li>
          <Li>Nas câmaras de 2ª e 1ª pessoa, arrasta o dedo no lado direito para rodar a vista.</Li>
          <Li>Toca em “Ecrã inteiro”, ou instala a app (“Adicionar ao ecrã principal” no menu do browser).</Li>
        </ul>

        <H2 id="modos">MODOS DE JOGO</H2>
        <ul className="mt-2 space-y-3">
          <Li>
            <strong className="text-candongueiro-white">Jogo rápido (todos contra todos).</strong> Entras numa sala aberta
            com gente do teu nível. Quem é do teu grupo fica do teu lado; o resto é rival. Se estiveres sozinho 10 s,
            entram {QUICK_FILL_BOTS} bots para animar.
          </Li>
          <Li>
            <strong className="text-candongueiro-white">Grupo contra grupo (modo amigos).</strong> Cada um joga pelo seu
            grupo. A partida começa quando houver pelo menos {CREWS_MIN_CREWS} grupos com {CREWS_MIN_PER_CREW} jogadores
            cada; os grupos podem ser desiguais (3 contra 2 também dá). Quem chegar durante a contagem ainda entra. Ganha o
            grupo com mais KOs somados. Sem grupo não se entra.
          </Li>
          <Li>
            <strong className="text-candongueiro-white">Esquadrões.</strong> Até {SQUAD_MAX_LEADERS} jogadores, cada um com{" "}
            {SQUAD_SIZE_MIN} a {SQUAD_SIZE_MAX} bots, todos contra todos (cada esquadrão tem a sua cor). Dás ordens com 1, 2
            e 3. Os bots voltam 10 s depois de caírem. Com 2 ou 3 jogadores começa daqui a pouco; com {SQUAD_MAX_LEADERS},
            começa logo. Quem chegar com o código a meio da partida entra com o seu esquadrão. Se estiveres sozinho 30 s,
            entra um líder bot; o primeiro amigo que chegar fica com o lugar dele.
          </Li>
          <Li>
            <strong className="text-candongueiro-white">Salas com código.</strong> Cria uma sala e manda o código (ou o
            link) aos amigos. Também os podes convidar directamente, se forem teus amigos no jogo.
          </Li>
        </ul>

        <H2 id="grupos">GRUPOS E AMIGOS</H2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <Li>
            Em <Link href="/grupos" className="font-extrabold text-accent-yellow underline">Grupos</Link> crias o teu (Os
            Tribal, A Maving, A UDC…), procuras outros e entras. Cada jogador cria até {CREW_MAX_OWNED} grupos e está em até{" "}
            {CREW_MAX_JOINED}.
          </Li>
          <Li>Jogas sempre pelo grupo “activo” (o que escolhes em “Jogar por este”). O nome aparece por baixo do teu.</Li>
          <Li>Os do mesmo grupo não se magoam (socos, objectos atirados e tiros) e vestem a mesma cor.</Li>
          <Li>“+ Convidar” num grupo manda um convite aos teus amigos; eles entram com um toque.</Li>
          <Li>
            Em <Link href="/amigos" className="font-extrabold text-accent-yellow underline">Amigos</Link> procuras jogadores
            pelo nome, vês quem está online e convidas para a tua sala.
          </Li>
        </ul>

        <H2 id="vidas">VIDAS, KOS E AURA</H2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <Li>
            As vidas são infinitas: cada vida tem {HP_PER_LIFE} de energia; ao perdê-la cais (KO) e voltas a seguir. Nunca
            ficas de fora da partida.
          </Li>
          <Li>Defender (Espaço) reduz muito o dano à frente, mas um agarrão passa a defesa.</Li>
          <Li>
            <strong className="text-candongueiro-white">Aura:</strong> 3 KOs seguidos sem cair acendem a aura (+10% de
            dano); 5 seguidos, aura máxima (+20%). Figurantes e polícia derrubados também contam. Ao caíres, perdes a
            sequência.
          </Li>
          <Li>O teu nível também dá dano: +1% a cada 5 níveis, até +10%.</Li>
        </ul>

        <H2 id="objectos">OBJECTOS E ARMAS</H2>
        <P>
          Há objectos espalhados pelo mapa; voltam a aparecer uns segundos depois. Tens 2 lugares: um na mão e um
          guardado (R troca). Tudo se atira com Q. Ao cair, largas tudo.
        </P>
        <div className="mt-3 overflow-x-auto rounded-2xl bg-surface-card/70">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-xs font-extrabold uppercase tracking-wider text-accent-yellow">
                <th className="px-3 py-2">Objecto</th>
                <th className="px-3 py-2">Na mão</th>
                <th className="px-3 py-2">Atirado</th>
                <th className="px-3 py-2">Nota</th>
              </tr>
            </thead>
            <tbody>
              {ITEM_ORDER.map((k) => {
                const it = ITEMS[k];
                return (
                  <tr key={k} className="border-t border-white/10 font-semibold text-candongueiro-white/85">
                    <td className="px-3 py-2 font-extrabold text-candongueiro-white">{it.label}</td>
                    <td className="px-3 py-2">{it.melee ? `${it.melee.damage} de dano` : "—"}</td>
                    <td className="px-3 py-2">
                      {it.thrown.damage} · {it.thrown.range} m
                    </td>
                    <td className="px-3 py-2 text-candongueiro-white/70">{ITEM_NOTE[k] ?? ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <P>
          A mira ao atirar: a linha no chão fica vermelha quando há um rival na direcção certa e ao alcance. Não atravessa
          paredes.
        </P>

        <H2 id="armas-de-fogo">ARMAS DE FOGO</H2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <Li>
            Aparecem em todas as partidas, em sítios ao acaso, aos {firearmTimes}: uma 38 e uma AK de cada vez. Procura o
            feixe de luz no chão e o ponto a piscar no mapa.
          </Li>
          <Li>
            <strong className="text-candongueiro-white">38:</strong> {ITEMS.pistola.gun?.damage} de dano por tiro (3 tiros
            tiram uma vida), {ITEMS.pistola.durability} balas.
          </Li>
          <Li>
            <strong className="text-candongueiro-white">AK-47:</strong> automática (mantém J ou o clique),{" "}
            {ITEMS.ak.gun?.damage} de dano por tiro, {ITEMS.ak.durability} balas.
          </Li>
          <Li>Não há recarga: sem balas, a arma só serve para atirar. Os escudos param alguns tiros (bidão 1, tábua 4).</Li>
        </ul>

        <H2 id="agua">ÁGUA E ZUNGUEIRA</H2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <Li>Ao pé da zungueira, carrega E (ou ÁGUA) para comprar água: recuperas uma vida.</Li>
          <Li>Com as vidas cheias, guardas a garrafa para depois, ou dás a um colega que esteja ao pé de ti.</Li>
        </ul>

        <H2 id="policia">MAKA E POLÍCIA</H2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <Li>A barra de MAKA (em cima) sobe com cada golpe e com os tiros, e desce devagar quando a rua acalma.</Li>
          <Li>
            Aos 100% chega a polícia, atrás do PROCURADO (quem mais bateu). Os agentes batem em todos e prendem quem estiver
            no chão ou com pouca energia: {ARREST_MS / 1000} s agarrado e estás preso. Preso, ou derrubado por um agente,
            ficas {POLICE_JAIL_MS / 1000} s fora e depois voltas ao jogo.
          </Li>
          <Li>Os agentes correm um pouco menos do que tu: se fugires a sério (sem te encurralares), escapas.</Li>
          <Li>Um golpe no agente solta quem ele está a prender. Derrubar um agente dá XP, mas traz reforços.</Li>
          <Li>
            <strong className="text-candongueiro-white">Resgate:</strong> o preso fica com o agente que o prendeu. Se
            alguém derrubar esse agente, o preso volta ao jogo ali mesmo, sem esperar. Salva os teus kambas!
          </Li>
          <Li>
            <strong className="text-candongueiro-white">Muito alvoroço?</strong> Se derrubarem agentes ou o MAKA ficar
            preso nos 100%, a coisa sobe de nível: primeiro chega a <strong>SIC</strong> (à paisana, alguns com a 38),
            depois os <strong>militares</strong> (verde tropa, todos armados). Os armados disparam de longe e vêm
            prender-te quando estiveres fraco.
          </Li>
          <Li>A polícia vai-se embora quando o MAKA baixa.</Li>
        </ul>

        <H2 id="rua">FIGURANTES E CARROS</H2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <Li>Os figurantes andam pela rua e fogem da porrada. Com a confusão no máximo, alguns entram na briga, outros atiram coisas.</Li>
          <Li>
            Os carros travam e buzinam se estiveres à frente, mas um carro rápido atropela: perdes uma vida. Cuidado na
            estrada.
          </Li>
          <Li>No Golf 2 há uma bola no campo. Não conta para nada, é só para a zueira.</Li>
        </ul>

        <H2 id="xp">XP, NÍVEIS E RANKINGS</H2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <Li>
            Cada KO dá XP: à mão dá mais (30), com armas fortes dá menos. No fim da partida: +20 por jogar, +100 por
            ganhar, +40 por empate.
          </Li>
          <Li>Os níveis desbloqueiam roupas e partes do boneco no editor do lutador.</Li>
          <Li>
            Em <Link href="/rankings" className="font-extrabold text-accent-yellow underline">Rankings</Link> vês os
            melhores da semana e de sempre, por KOs ou XP, e por província.
          </Li>
        </ul>

        <H2 id="mapas">MAPAS</H2>
        <ul className="mt-2 space-y-1.5">
          {LOBBY_MAP_CARDS.map((m) => (
            <Li key={m.id}>
              <strong className="text-candongueiro-white">{m.name}:</strong> {m.subtitle}.
            </Li>
          ))}
        </ul>
        <P>Lama e água rasa fazem andar mais devagar.</P>

        <H2 id="problemas">PROBLEMAS E DICAS</H2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <Li>Está lento? Põe os gráficos em BAIXA (botão no topo durante o jogo). O jogo também baixa a resolução sozinho.</Li>
          <Li>Saíste da sala sem querer? Volta a abrir o link: tens 10 s para regressar e manter o lugar.</Li>
          <Li>Abriste o jogo noutro separador? O separador antigo sai da sala; só a última janela conta.</Li>
          <Li>Um amigo não consegue entrar? Confirma o código e o modo da sala (em grupo contra grupo ele precisa de um grupo).</Li>
          <Li>
            Viste um bug ou tens uma ideia? Depois de 2 partidas aparece a avaliação: escreve lá, chega directo aos devs.
          </Li>
        </ul>

        <div className="mt-10 text-center">
          <Link
            href="/"
            className="inline-block rounded-xl border-b-4 border-accent-yellow-dark bg-accent-yellow px-6 py-2.5 font-display text-lg text-text-dark"
          >
            BORA JOGAR
          </Link>
        </div>
      </div>
      <div className="candongueiro-stripe h-3 w-full shrink-0" />
    </main>
  );
}
