/**
 * O jogo escreve no endereço a sala onde entrou (room, rid, mode, map) com history.replaceState, para se poder
 * partilhar e recarregar. Isso muda o useSearchParams, mas NÃO é uma navegação: o jogo não pode recomeçar por isso
 * (recomeçar = sair da sala; sozinho, a sala fecha, o jogo cria outra, escreve outro rid… e assim em ciclo).
 * Aqui ficam os endereços escritos pelo próprio jogo, para o JogoLoader o distinguir de uma navegação a sério.
 */
// os últimos escritos (não só o último): o jogo escreve duas vezes seguidas (sem e com o modo) e o React pode ler
// a primeira quando a segunda já foi escrita
const selfWritten: string[] = [];

export function replaceGameUrl(path: string) {
  selfWritten.push(path.split("?")[1] ?? "");
  if (selfWritten.length > 20) selfWritten.shift();
  window.history.replaceState(null, "", path);
}

/** true se estes parâmetros foram escritos pelo próprio jogo (não por uma navegação). */
export function isSelfWrittenSearch(search: string): boolean {
  return selfWritten.includes(search);
}
