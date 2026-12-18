# Imagem do site (apps/web, Next.js) do Maka Online, para correr no mesmo servidor que a api e o jogo.
# Constrói-se a partir da raiz do repositório:  docker build -f deploy/web.Dockerfile .
# Os endereços NEXT_PUBLIC_* ficam gravados no site durante a construção (vêm do compose, de deploy/.env).

FROM node:22-bookworm-slim AS build
RUN npm install -g pnpm@10.26.2
WORKDIR /repo
ENV CI=true NEXT_TELEMETRY_DISABLED=1

# primeiro só o que define as dependências (fica em cache enquanto não mudarem)
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter "web..."

COPY packages/shared packages/shared
COPY apps/web apps/web

ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_COLYSEUS_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_COLYSEUS_URL=$NEXT_PUBLIC_COLYSEUS_URL \
    MAKA_STANDALONE=1
RUN test -n "$NEXT_PUBLIC_API_URL" && test -n "$NEXT_PUBLIC_COLYSEUS_URL" \
  && pnpm --filter web build

# só o servidor que o Next preparou (.next/standalone), sem as ferramentas de construção
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
# corre sem ser administrador (root) dentro do contentor
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
