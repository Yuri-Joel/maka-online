/**
 * Só para servidores (api e game-server). Não importar no apps/web: o segredo nunca vai para o browser.
 * Importar de "@maka/shared/server".
 */
import { SignJWT, jwtVerify } from "jose";
import { JWT_AUDIENCE, JWT_ISSUER, JWT_SERVICE_AUDIENCE, TokenClaimsSchema, type TokenClaims } from "../auth";

const encoder = new TextEncoder();

function key(secret: string): Uint8Array {
  if (secret.length < 32) throw new Error("JWT_SECRET tem de ter pelo menos 32 caracteres");
  return encoder.encode(secret);
}

export async function signPlayerToken(
  claims: TokenClaims,
  secret: string,
  /** duração: segundos (número) ou texto do jose, p.ex. "30d" */
  expiresIn: string | number = "30d",
): Promise<string> {
  return new SignJWT({
    nickname: claims.nickname,
    guest: claims.guest,
    ...(claims.look ? { look: claims.look } : {}),
    ...(claims.level ? { level: claims.level } : {}),
    ...(claims.crew ? { crew: claims.crew } : {}),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    // atenção: no jose um número é um instante absoluto, por isso convertemos para duração
    .setExpirationTime(typeof expiresIn === "number" ? `${expiresIn}s` : expiresIn)
    .sign(key(secret));
}

/** Devolve as claims validadas ou null (token inválido, expirado ou mal formado). */
export async function verifyPlayerToken(token: string, secret: string): Promise<TokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      algorithms: ["HS256"],
    });
    const parsed = TokenClaimsSchema.safeParse(payload);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Token entre servidores (game-server → api): audiência própria, por isso um token de jogador nunca serve aqui
 * nem ao contrário. Curto (1 min): cria-se um por pedido.
 */
export async function signServiceToken(service: string, secret: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(service)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_SERVICE_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("60s")
    .sign(key(secret));
}

/** Nome do serviço (sub) ou null. */
export async function verifyServiceToken(token: string, secret: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      issuer: JWT_ISSUER,
      audience: JWT_SERVICE_AUDIENCE,
      algorithms: ["HS256"],
    });
    return typeof payload.sub === "string" && payload.sub ? payload.sub : null;
  } catch {
    return null;
  }
}

/** Lê um cookie de um header Cookie em bruto (o game-server não usa nenhuma lib de cookies). */
export function readCookie(header: string | undefined | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i === -1) continue;
    if (part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}
