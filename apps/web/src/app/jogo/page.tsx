import JogoLoader from "./JogoLoader";

// O jogo é 100% cliente (WebGL, ssr: false), por isso não há nada para pré-renderizar nem validar.
export const instant = false;

export default function JogoPage() {
  return <JogoLoader />;
}
