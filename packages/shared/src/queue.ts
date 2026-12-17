/**
 * Fila de espera do servidor de jogo. Quando o servidor está cheio (processador ocupado, pouca memória, Redis cheio
 * ou lotação), quem tenta entrar fica numa fila em vez de estragar o jogo dos outros: o servidor recusa a entrada com
 * SERVER_BUSY_ERROR e o lugar na fila; o browser tenta outra vez a cada QUEUE_POLL_MS com o mesmo `queueId`
 * (opção de entrada) e entra quando chegar a sua vez. Quem deixa de perguntar durante QUEUE_STALE_MS sai da fila.
 */
import { z } from "zod";

export const SERVER_BUSY_ERROR = "server_busy";
/** código do erro de matchmaking (os do Colyseus vão até 4xxx; este é nosso) */
export const SERVER_BUSY_CODE = 4503;
export const QUEUE_POLL_MS = 3_000;
export const QUEUE_STALE_MS = 20_000;

/** id da vez na fila: gerado no browser, igual em todas as tentativas */
export const QueueIdSchema = z.string().regex(/^[A-Za-z0-9-]{8,40}$/);

export const QueueStatusSchema = z.object({
  /** 1 = é o próximo */
  position: z.int().min(1),
  total: z.int().min(1),
});
export type QueueStatus = z.infer<typeof QueueStatusSchema>;

/** Texto do erro que o servidor devolve: "server_busy:{"position":3,"total":10}". */
export function busyMessage(s: QueueStatus): string {
  return `${SERVER_BUSY_ERROR}:${JSON.stringify(s)}`;
}

/** Lê o lugar na fila de um erro de entrada; null se o erro for outro. */
export function parseBusy(message: unknown): QueueStatus | null {
  const text = String(message ?? "");
  const i = text.indexOf(`${SERVER_BUSY_ERROR}:`);
  if (i < 0) return null;
  try {
    const parsed = QueueStatusSchema.safeParse(JSON.parse(text.slice(i + SERVER_BUSY_ERROR.length + 1)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
