/**
 * Endereços da api e do game-server.
 *
 * Em desenvolvimento o computador tem vários nomes (localhost, 127.0.0.1, o IP da rede para o telemóvel).
 * O cookie de sessão só vai para a api se ela estiver no MESMO nome que a página; por isso, quando o .env
 * aponta para um endereço local, trocamos o nome pelo que está na barra do browser (a porta mantém-se).
 * Em produção (domínio público no .env) usa-se o .env tal como está.
 */
function isLocalHost(host: string): boolean {
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    /^192\.168\.\d+\.\d+$/.test(host) ||
    /^10\.\d+\.\d+\.\d+$/.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(host)
  );
}

function resolve(fromEnv: string | undefined, defaultPort: number): string {
  const fallback = `http://localhost:${defaultPort}`;
  const raw = fromEnv || fallback;
  if (typeof window === "undefined") return raw;
  try {
    const url = new URL(raw);
    const pageHost = window.location.hostname;
    if (isLocalHost(url.hostname) && isLocalHost(pageHost) && url.hostname !== pageHost) {
      url.hostname = pageHost;
    }
    return url.origin;
  } catch {
    return raw;
  }
}

export const apiUrl = () => resolve(process.env.NEXT_PUBLIC_API_URL, 4100);
export const colyseusUrl = () => resolve(process.env.NEXT_PUBLIC_COLYSEUS_URL, 2567);
