# Maka Online

Jogo de luta de rua 3D low-poly, multiplayer, para o browser (telemóvel primeiro), pensado para Angola.
Partidas de até 6 jogadores, 5 minutos, mapa "fila da água".

## Divisão de trabalho (importante)

| Pasta | Quem | O quê |
|---|---|---|
| `apps/web` | **Antigravity** (dono) | Next.js 16, React Three Fiber, HUD, menus, PWA. O Claude Code pode corrigir erros e fazer a ligação ao backend (`src/lib/api.ts`, rede no `GameClient.tsx`), mas o visual e a UI são do Antigravity. |
| `packages/shared` | Claude Code | Contratos: schemas zod, tipos, constantes, simulação pura. |
| `apps/game-server` | Claude Code | Colyseus 0.18, sala `StreetRoom`, simulação autoritativa a 20 Hz. |
| `apps/api` | Claude Code | Fastify 5 + Prisma 7, contas, JWT em cookie. |

Regra: **o servidor manda**. O cliente só envia inputs; a posição, a animação e o tempo vêm do estado da sala.
Qualquer regra de jogo (velocidade, colisão, cooldown) mora em `packages/shared` e é usada pelos dois lados.

## Comandos

```bash
pnpm install
pnpm db:up                                  # Postgres 17 + Redis 7 (docker compose)
                                            # (ou o Postgres local: role/db `maka`, password `maka`)
cp apps/api/.env.example apps/api/.env      # e o mesmo no game-server; o JWT_SECRET tem de ser IGUAL nos dois
pnpm db:migrate                             # cria as tabelas
pnpm dev:backend                            # api :4100 + game-server :2567
pnpm dev                                    # tudo, incluindo o web :3000
pnpm test                                   # vitest em todos os pacotes
pnpm typecheck
pnpm bots 5 60                              # 5 bots durante 60 s contra o game-server local
pnpm bots 3 60 TESTE2                       # 3 bots na sala TESTE2 (abre /jogo?room=TESTE2 para os veres)
```

## Contratos (`@maka/shared`)

O pacote exporta TypeScript directamente (sem build). O web tem de o ter em `transpilePackages` no `next.config.ts`.

- `@maka/shared`: seguro para o browser. Constantes, schemas zod, tipos, `sim.ts`.
- `@maka/shared/server`: **só para servidores** (JWT com `jose`). Nunca importar no `apps/web`.

### Constantes principais
- `TICK_RATE = 20` Hz, `TICK_MS = 50`, `TICK_DT = 0.05`
- `MAX_PLAYERS = 12`, `MAX_PLAYERS_PER_TEAM = 6` (6 contra 6), equipas `"red" | "blue"`
- `MATCH_DURATION_MS = 300000`, `RECONNECT_TIMEOUT_S = 10`
- `PLAYER_SPEED = 4.5` m/s, `PLAYER_RADIUS = 0.45`
- Combate em `combat.ts`: `MAX_LIVES = 3`, `HP_PER_LIFE = 100`, `ATTACKS` (punch_l, punch_r, hook, kick), `GRAB`, guarda.
  O motor está em `apps/game-server/src/rooms/sim.ts` (`tickWorld`). Desenho completo: `docs/game-design.md`.
- **Mapas** em `packages/shared/src/maps/` (`MAPS`, `MapDef`): `bairro` (o padrão, 96 × 72 m, gerado com semente fixa:
  casas, becos, lama, praça, avenida e estrada com carros) e `fila` (o protótipo de 40 × 30 m).
  O `MapDef` tem obstáculos, pontos de nascimento, lama (`terrainSpeedFactor`), faixas dos carros, grafo dos figurantes e o caminho da zungueira.
- Plano XZ, Y para cima, 1 unidade = 1 metro
- `WATER_QUEUE_OBSTACLES`: rectângulos `{ id, kind, x, z, width, depth }`, com **x/z no centro**, width em X e depth em Z
- `SPAWN_POINTS`: 6 pontos livres

### Protocolo da sala
- Nome da sala: `ROOM_NAME = "street"`. Opções de entrada: `{ team?: "red" | "blue", roomCode?: string, mapId?: "bairro" | "fila" }`
  (o mapa é o de quem cria a sala; no web, `/jogo?room=X&map=fila`).
  `roomCode` (6 caracteres de `ROOM_CODE_ALPHABET`): o servidor usa `filterBy(["roomCode"])`, por isso o mesmo código dá a mesma sala.
  A equipa pedida é respeitada se tiver lugar (máx. 3); senão o servidor equilibra.
- Cliente → servidor: mensagem `MSG.input` (`"input"`) a cada tick, `{ seq, dx, dz, punch, kick?, grab?, block?, use? }`.
  punch, kick, grab e use são true só no tick em que o botão foi carregado; block é true enquanto está premido.
  `use` (tecla E / botão ÁGUA): comprar água à zungueira (+1 vida; com as vidas cheias guarda a garrafa), dar a garrafa a um colega, ou bebê-la.
  `seq` começa em **1** e cresce sempre; `dx`/`dz` ∈ [-1, 1].
  Cada input equivale a **um passo de 50 ms**. O servidor consome no máximo 2 por tick e guarda até 10 na fila.
- Servidor → cliente: estado `{ phase, timeLeftMs, mapId, players, npcs, vehicles }` (MapSchema) e a mensagem `MSG.matchEnded`.
  `Npc`: `id, kind ("pedestrian" | "zungueira"), x, z, dir, anim ("idle" | "walk" | "run"), variant, stock`.
  `Vehicle`: `id, kind ("candongueiro" | "sedan" | "suv" | "truck"), x, z, dir, speed`. Motor em `apps/game-server/src/rooms/ambient.ts`.
  Carro que apanha um jogador: perde uma vida (ou fica fora), `MSG.hit` com `kind: "car"`. Figurantes fogem da porrada.
  `MSG.water`: `{ playerId, kind: "take" | "give" | "drink", targetId?, stored }`.
- Ping: o cliente envia `MSG.ping` `{ t }` e o servidor responde `MSG.pong` com o mesmo `{ t }`.
- **No cliente, o estado é Schema**: iterar `players` com `.forEach((p, id) => …)`, e copiar os campos um a um
  (`{...p}` vem vazio, porque no schema ≥3 os campos são getters). Ver `toPlain()` no `GameClient.tsx`.
- `Player`: `id, name, x, z, dir, anim, team, lastSeq, connected, hp, lives, out, water, actionId`.
  `anim` ∈ `ANIMS` (idle, walk, punch_l, punch_r, hook, kick, grab, block, hit, down, out); `actionId` muda a cada acção nova.
- `MSG.hit` (servidor → todos): `{ attackerId, targetId, kind, damage, blocked, lifeLost, eliminated, x, z }`, para efeitos visuais.
- `MSG.matchEnded`: `{ reason: "time_up" | "team_eliminated", winner: "red" | "blue" | "draw", nextRoomCode }`; também em `state.winner`.
  `nextRoomCode` é igual para todos: o botão "Novo jogo" (`MatchOverlay.tsx`) leva a equipa toda para a mesma sala nova.
  `dir` em radianos, `atan2(dx, dz)`: 0 = a olhar para +Z.
  `lastSeq` é o último input aplicado: o cliente descarta os inputs com seq ≤ lastSeq e volta a aplicar os restantes (reconciliação).
- Previsão no cliente: usar `stepMovement(pos, dx, dz, { dt: TICK_DT, speed: PLAYER_SPEED * moveFactorForAnim(anim) * terrainSpeedFactor(map, x, z), obstacles: map.obstacles, bounds: map.bounds })`
  de `@maka/shared`, para ficar igual ao servidor.

### Mapeamento PT → código
Os identificadores estão em inglês: soco = `punch`, direcção = `dir`, animação = `anim`, equipa = `team`, nome = `name`.
O texto que o jogador vê fica em português (no `apps/web`).

## Autenticação
API em `http://localhost:4100` (a 4000 está ocupada por outro projecto nesta máquina). Chamadas sempre com `credentials: "include"`.
Em dev a api aceita (CORS) `localhost:3000` e qualquer IP privado na porta 3000, para testar no telemóvel.
O web (`src/lib/serverUrls.ts`) troca o nome do servidor do `.env` pelo da barra do browser quando ambos são locais,
para o cookie ir sempre para a api (abrir por localhost ou pelo IP da rede dá o mesmo).
1. `POST /auth/guest` `{ nickname? }`: cria o `Player` convidado e devolve `{ player }`, mais o cookie httpOnly `maka_token` (JWT HS256, 30 dias).
2. `GET /me` devolve `{ player }` ou 401. `PATCH /me` `{ nickname }` muda o nome e volta a emitir o cookie. `POST /auth/logout` apaga o cookie.
3. `POST /auth/ticket` devolve `{ token, expiresInS: 120 }`: um JWT curto para o Colyseus.
   O web faz `client.auth.token = ticket` antes do `joinOrCreate` (ver `apps/web/src/lib/api.ts`, `ensureGuest()` + `getGameTicket()`).
4. O game-server valida o JWT no `onAuth` (Bearer de `client.auth.token`, ou o cookie `maka_token` como alternativa).
   **A última ligação ganha**: se a mesma conta entrar outra vez (recarregou a página), a sessão antiga é removida (código 4001).
- `JWT_SECRET` tem de ser igual na api e no game-server, com pelo menos 32 caracteres.

## Versões que mudaram e apanham de surpresa
- **Colyseus 0.18**: o cliente é **`@colyseus/sdk`**, não `colyseus.js` (que é da 0.16 e não é compatível).
  Os hooks da sala são `onDrop` (a ligação caiu, e aqui chama-se `allowReconnection`), `onReconnect` e `onLeave` (saída definitiva).
- **Prisma 7**: o generator é `prisma-client` com `output` em `src/generated/prisma` (no gitignore, gerado no postinstall),
  usa o driver adapter `@prisma/adapter-pg`, e a URL da base de dados está em `prisma.config.ts`, não no schema.
- **Zod 4**: `z.int()`, `z.prettifyError`, `z.flattenError`.
- **Next 16** (no web): ler `apps/web/AGENTS.md`. Com `cacheComponents`, as páginas só de cliente (como `/jogo`) precisam de
  `export const instant = false` num `page.tsx` de servidor.
- **pnpm**: `autoInstallPeers: false` no `pnpm-workspace.yaml`. Sem isso, o `@colyseus/*` puxa o uWebSockets.js do GitHub (enorme)
  e cria cópias duplicadas do `@colyseus/core`. Os peers são declarados à mão (`express` no game-server, `vite` na raiz).
  Não usar o pacote `colyseus` completo, só `@colyseus/core` + `@colyseus/ws-transport`.
- **r3f-perf** não funciona com Turbopack nem com React 19: usar o `DevPerf.tsx`.

## Modelos 3D
- Carros: Car Kit do Kenney (CC0) em `apps/web/public/models/vehicles/`. O candongueiro é a `van` com a paleta pintada de azul.
- Bonecos: Quaternius Universal Base Characters + Universal Animation Library (CC0), em `apps/web/public/models/characters/`
  (`male.glb`, `female.glb`, `animations.glb`, todos com o mesmo esqueleto). Gerados por `tools/asset-pipeline/build-characters.mjs`
  e `build-anims.mjs` (simplificam, comprimem com meshopt e marcam as zonas de roupa: R camisola, G calças, B sapatos, A cabelo).
  O `components/game/avatar/Avatar.tsx` pinta a roupa e faz o pontapé, a guarda e o gancho rodando ossos (a biblioteca não os tem).
- Converter FBX para GLB, se for preciso: `tools/asset-pipeline/node_modules/fbx2gltf/bin/Darwin/FBX2glTF -b -i in.fbx -o out`
  (instalado com `npm install` dentro de `tools/asset-pipeline`, fora do workspace pnpm).

## Convenções
- TypeScript estrito, ESM, Node ≥ 22. Corre com `tsx` no dev e com `tsup` no build (que mete o `@maka/shared` no bundle).
- Validar **todas** as entradas externas com zod (mensagens da sala, body HTTP, env).
- A lógica de jogo fica em funções puras (`packages/shared/src/sim.ts`, `apps/game-server/src/rooms/sim.ts`), testadas com Vitest.
  A sala só liga as peças.
- Ao mudar o `Player` do `StreetState.ts`, mudar também o `PlayerStateSchema` em `packages/shared/src/player.ts`.
- Comentários e mensagens de erro para pessoas em português; identificadores em inglês.
- Não meter segredos no git (`.env` está no gitignore; usar `.env.example`).

## Ainda por fazer (backend)
- Armas e objectos (apanhar, atirar, escudos), alvoroço e polícia. Figurantes não levam golpes (por decidir).
- XP, rankings (semana, geral, por província) e contas Google ou telefone.
- Redis como presence/driver do Colyseus, para escalar para vários processos.
