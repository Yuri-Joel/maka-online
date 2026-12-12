/**
 * Ligação em tempo real à api (WebSocket /ws, com o cookie da sessão): notificações dos amigos
 * (pedidos, aceitações, convites, presença). Uma só ligação por separador, partilhada por quem subscrever.
 * Enquanto está ligada, o jogador conta como online para os amigos.
 */
import { NotificationSchema, PRESENCE_HEARTBEAT_MS, type Notification } from "@maka/shared";
import { apiUrl } from "@/lib/serverUrls";

type Listener = (n: Notification) => void;

const listeners = new Set<Listener>();
let ws: WebSocket | null = null;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;
let backoffMs = 2000;
/** sem sessão (4001): só volta a tentar quando alguém pedir outra vez (p.ex. depois de criar o convidado) */
let stoppedNoSession = false;

function connect() {
  if (ws || typeof window === "undefined") return;
  const url = apiUrl().replace(/^http/, "ws") + "/ws";
  const sock = new WebSocket(url);
  ws = sock;
  sock.onopen = () => {
    backoffMs = 2000;
    heartbeat = setInterval(() => {
      if (sock.readyState === WebSocket.OPEN) sock.send(JSON.stringify({ type: "heartbeat" }));
    }, PRESENCE_HEARTBEAT_MS);
  };
  sock.onmessage = (ev) => {
    let data: unknown;
    try {
      data = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    const n = NotificationSchema.safeParse(data);
    if (n.success) for (const l of listeners) l(n.data);
  };
  sock.onclose = (ev) => {
    if (heartbeat) clearInterval(heartbeat);
    heartbeat = null;
    ws = null;
    if (ev.code === 4001) {
      stoppedNoSession = true;
      return;
    }
    if (!listeners.size) return;
    retry = setTimeout(() => {
      retry = null;
      connect();
    }, backoffMs);
    backoffMs = Math.min(30_000, backoffMs * 2);
  };
}

/** Recebe as notificações enquanto a função devolvida não for chamada. */
export function subscribeRealtime(listener: Listener): () => void {
  listeners.add(listener);
  connect();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      if (retry) clearTimeout(retry);
      retry = null;
      ws?.close();
    }
  };
}

/** Há uma sessão nova (convidado criado): tenta ligar outra vez. */
export function reconnectRealtime() {
  if (stoppedNoSession && listeners.size) {
    stoppedNoSession = false;
    connect();
  }
}
