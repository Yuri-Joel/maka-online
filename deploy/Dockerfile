# Imagem dos servidores do Maka Online: a api e o game-server (a mesma imagem, comandos diferentes no compose).
# Constrói-se a partir da raiz do repositório:  docker build -f deploy/Dockerfile .
FROM node:22-bookworm-slim

# o Prisma precisa do openssl; os certificados servem para falar com o Resend (email)
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g pnpm@10.26.2

WORKDIR /repo
ENV CI=true

# primeiro só o que define as dependências (fica em cache enquanto não mudarem)
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/prisma.config.ts apps/api/
COPY apps/api/prisma apps/api/prisma
COPY apps/game-server/package.json apps/game-server/
COPY apps/web/package.json apps/web/

# o DATABASE_URL daqui é só para o "prisma generate" (o verdadeiro vem do compose, no arranque)
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build \
  pnpm install --frozen-lockfile --filter "@maka/api..." --filter "@maka/game-server..."

COPY packages/shared packages/shared
COPY apps/api apps/api
COPY apps/game-server apps/game-server
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build \
  pnpm --filter @maka/api --filter @maka/game-server build

ENV NODE_ENV=production

# corre sem ser administrador (root) dentro do contentor: se alguém encontrar uma falha no código, mexe menos
USER node
