# Maka Online

Jogo de luta de rua 3D low-poly, multiplayer, para o browser (telemóvel primeiro), pensado para Angola.
Partidas de até 12 jogadores, 5 minutos, mapas `bairro` (o padrão), `ilha` (Ilha de Luanda) e `golf2` (Golf 2).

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
pnpm bots 6 300 TESTE3 atirar               # bots que apanham objectos e os atiram (conta os eventos no fim)
```

## Contratos (`@maka/shared`)

O pacote exporta TypeScript directamente (sem build). O web tem de o ter em `transpilePackages` no `next.config.ts`.

- `@maka/shared`: seguro para o browser. Constantes, schemas zod, tipos, `sim.ts`.
- `@maka/shared/server`: **só para servidores** (JWT com `jose`). Nunca importar no `apps/web`.

### Constantes principais
- `TICK_RATE = 20` Hz, `TICK_MS = 50`, `TICK_DT = 0.05`
- `MAX_PLAYERS = 12`, `MAX_PLAYERS_PER_TEAM = 6` (6 contra 6), equipas `"red" | "blue"`
- `MATCH_DURATION_MS = 300000`, `RECONNECT_TIMEOUT_S = 10`
- `PLAYER_SPEED = 4.5` m/s, `PLAYER_RADIUS = 0.35` (colisão com paredes), `PLAYER_BODY_RADIUS = 0.4` (corpo a corpo:
  `separatePair`/`pushOutOfBodies`; quem está no chão não conta). Paredes: `resolveCollisions` (empurra para fora, 3 iterações)
  e ajuda nas esquinas (0,4 m), tudo dentro do `stepMovement`.
- Combate em `combat.ts`: `MAX_LIVES = 3`, `HP_PER_LIFE = 100`, `ATTACKS` (punch_l, punch_r, hook; sem pontapés desde 12/12/2026), `GRAB`, guarda.
  O motor está em `apps/game-server/src/rooms/sim.ts` (`tickWorld`). Desenho completo: `docs/game-design.md`.
  Mira assistida: no impacto, o atacante vira-se para o inimigo mais perto (alcance + 0,4 m, até 75°).
- **Objectos** (tudo se atira): tabela `ITEMS` em `combat.ts` (pedra, garrafa, faca, catana, pau, tábua, bidão), com o dano à mão,
  o dano atirado, o alcance, a velocidade, o efeito e a durabilidade. `WEAPON_KINDS`/`WeaponKind` (em `weapons.ts`) são os mesmos nomes.
  - Inventário (`inventory.ts`): 2 lugares, qualquer objecto em qualquer um. `weapon`/`weaponUses`/`weaponCount` = ACTIVO (na mão),
    `pocket`/`pocketUses`/`pocketCount` = GUARDADO (às costas/cintura). `pickUp` (lugar vazio; cheios → troca o activo, que cai),
    pedras empilham-se até 3 (`MAX_STACK`), `takeForThrow` (Q atira o activo; vazio, o outro passa a activo), `wearActive`,
    `dropAll` (KO/preso: cai tudo, pedra a pedra), `blockMode` (Espaço com o escudo guardado troca primeiro).
    Input `swap` (R / botão TROCA, `SWAP_MS` = 250 ms sem atacar) e `drop` (G). Avisos `MSG.item` (`ItemEventSchema`).
  - Golpe à mão com objecto: dano e alcance dele, arco de 100°, gancho ×1,25, gasta 1 uso por golpe que acerta.
  - Escudos (bidão 3, tábua 7 de vida): Espaço levanta-o, protege 120° à frente, anda-se a 90% / 70% (`blockMoveFactor`).
  - Atirar: `input.throw` = carga 0..1 (Q premido até 0,6 s; alcance de 45% a 100%). Anim `throw` (windup 120 ms).
    Mira (`aim.ts`, `throwAim`): 360° para onde olha (`input.aimDir`, que guarda a diagonal ao largar W+D: `trackAim`);
    o inimigo mais perto num cone de 45° (±22,5°), até ao alcance máximo e sem parede pelo meio, recebe-o na posição actual.
    Voa a direito. O cliente desenha a linha no chão com a mesma função (`ThrowCharge`, vermelha quando encaixa). Motor em `apps/game-server/src/rooms/projectiles.ts`:
    colisão varrida (`segmentCircleT`, `segmentRectHit` em `projectile.ts`) contra jogadores, escudos e paredes;
    o bidão ressalta uma vez; a garrafa parte-se; o resto fica no chão com os usos que tinha (qualquer um o apanha).
    Compensação de latência: `input.viewLagMs` (interpolação + meia latência), recua os alvos até 100 ms.
  - Chão: objectos do mapa (`MapDef.weaponSpawns`, de `layoutItems` em `itemSpawns.ts`: zonas 4×3, cada tipo em zonas
    diferentes, ≥ 8 m entre iguais, nunca na estrada; voltam 25 s depois num ponto ao acaso a > 6 m dos jogadores,
    `itemRespawnSpot`) e objectos soltos (`arsenal.ts`, `dropLoose`, somem ao fim de 45 s).
  - Fogo amigo: desligado; opção `friendlyFire` de quem cria a sala.
- **Armas de fogo** (`firearms.ts`, `ITEMS.pistola/ak.gun`): em TODAS as partidas (a SIC e os militares também as usam). Vagas `FIREARM_WAVES_MS` (20 s e 2:30):
  em cada uma, uma 38 (id interno `pistola`, label "38") e uma AK em sítios ao acaso (`firearmSpots`, regras dos objectos,
  ≥ `FIREARM_MIN_GAP` = 15 m entre si; ids `fa-<tipo>-<vaga>`, não voltam). `StreetRoom.firearms.waves` encurta nos testes.
  Balas = `weaponUses` (12 / 30), sem recarregar; vazia atira-se (dano do pau). 38: 34 de dano (3 tiros = 1 vida), 0,45 s, 15 m;
  AK: 20 (5 tiros), 8/s com J/clique premido (`input.fire`), 18 m, dispersão a abrir. Modelos low-poly feitos à mão
  (`Revolver38`/`Ak47` em `WeaponProp.tsx`), com feixe de luz no chão e ponto a piscar no mini-mapa.
  Hitscan no servidor (`guns.ts`, ajuda de mira + compensação até 100 ms); escudos param 1 (bidão) / 4 (tábua) tiros.
  `MSG.shot` (`ShotMessageSchema`) → rasto, clarão e "POW" (`GunFx.tsx`). +3 MAKA por tiro (os da polícia não contam).
- Sequência (aura aos 3 KOs, mais forte aos 5): conta também figurantes e polícia derrubados (não contam no placar).
- MAKA (`state.heat`, 0–100): +12 por golpe que acerta (a polícia a bater não conta), desce 2/s. Aos 100% chega a polícia (ver abaixo).
- Nascer (`spawn.ts`, `chooseSpawn`; no servidor `spawnFor`): grelha de 2,5 m sem estrada (4 m das faixas) nem paredes;
  nenhum inimigo à vista a menos de 10 m; equipas e esquadrões na sua metade (vermelhos a oeste, azuis a este);
  todos contra todos o ponto mais longe de toda a gente. Bots de esquadrão nascem ao pé do líder.
- Equipas: a pedida só é respeitada se não ficar com mais jogadores do que a outra. O web já não oferece o modo `team`
  (`PLAYABLE_MODES` = ffa, squads; `mode=team` em links antigos vira ffa); o servidor continua a suportá-lo.
- **Grupos** (`crews.ts` no shared, `apps/api/src/crews.ts`, página `/grupos`): cada jogador cria até `CREW_MAX_OWNED` (2) e
  está em até `CREW_MAX_JOINED` (5); joga pelo grupo activo (`Player.activeCrewId`, claim `crew` no bilhete →
  `Player.crewId/crewName` na sala). Em ffa, `allies` = mesmo `crewId`; `ffaResult` soma os KOs por lado (grupo ou jogador
  sozinho) e pode dar `winner: "crew"` (`winnerCrewId`, `winnerCrew`; `wonMatch`). Cor por grupo: `crewColor`.
- **Mapas** em `packages/shared/src/maps/` (`MAPS`, `MAP_REGISTRY`, `MapDef`): `bairro` (o padrão, 96 × 72 m, gerado com
  semente fixa: casas, becos, lama, praça, avenida e estrada com carros), `ilha` (`ilha.ts`, `ILHA_LAYOUT`: praia, barracas,
  chatas, asfalto com carros; água rasa a 60%, o mar fundo é o limite) e `golf2` (`golf2.ts`, `GOLF2_LAYOUT`: campo de
  terra com bola, becos, valas a 70% com passagens a 100%). A fila da água saiu do jogo: `FILA_MAP` ficou só como arena
  dos testes e mapa por omissão do motor (id `TEST_ARENA_ID` = "arena", fora de `MAP_IDS`).
  - Campos opcionais do `MapDef` para mapas desenhados: `slowZones`/`slowExceptions` (`terrainSpeedFactor`), `spawnZones`
    (red/blue/ffa, preferidas pelo `chooseSpawn`; se nenhuma servir, a grelha), `hideSpots` (fujões), `policeEntry`
    (onde pára o carro da polícia, `carSpot`), `ball`. Os colisores com aparência (`LayoutCollider.look`) estão no layout.
  - Validação: `MapDefSchema` (zod) + `mapProblems` (nascimentos/objectos fora de colisores, da água e a ≥ `LANE_CLEARANCE`
    das faixas; arestas do grafo sem paredes); `assertMapsValid()` no arranque do game-server.
  - O web (`IlhaScene`, `Golf2Scene`, `lib/mapsRegistry.ts` só com os cartões do lobby) lê tudo do shared.
  - Objectos só destes mapas: `remo` (Ilha, igual ao pau) e `bloco` (Golf 2: atirar, 18 de dano, 5 m, lento, `KNOCKBACK.huge`).
  - Bola (`ball.ts`, `stepBall`): física no servidor a 20 Hz, `state.ball` escrito a 10 Hz (`BALL_SYNC_HZ`), sem efeito no jogo;
    volta ao meio se ficar 20 s parada fora do campo. O cliente interpola (`BallView`).
  - Testes: `maps-new.test.ts` (shared: um jogador guiado por BFS na grelha dos colisores chega a todos os objectos, zonas
    e esconderijos com o `stepMovement` real; sem zonas fechadas; becos ≥ 1,5 m) e `maps-soak.test.ts` (game-server, carga).
  O `MapDef` tem obstáculos, pontos de nascimento, lama (`terrainSpeedFactor`), faixas dos carros, grafo dos figurantes e o caminho da zungueira.
- Plano XZ, Y para cima, 1 unidade = 1 metro
- `WATER_QUEUE_OBSTACLES`: rectângulos `{ id, kind, x, z, width, depth }`, com **x/z no centro**, width em X e depth em Z
- `SPAWN_POINTS`: 6 pontos livres

### Protocolo da sala
- Nome da sala: `ROOM_NAME = "street"`. Opções de entrada: `{ team?: "red" | "blue", roomCode?: string, mapId?: MapId }`
  (o mapa é o de quem cria a sala; no web, `/jogo?room=X&map=golf2`; entrada rápida sem mapa: `randomMapId()`).
  `roomCode` (6 caracteres de `ROOM_CODE_ALPHABET`): o servidor usa `filterBy(["roomCode"])`, por isso o mesmo código dá a mesma sala.
  A equipa pedida é respeitada se tiver lugar (máx. 3); senão o servidor equilibra.
- Cliente → servidor: mensagem `MSG.input` (`"input"`) a cada tick, `{ seq, dx, dz, punch, grab?, block?, use? }`.
  punch, grab e use são true só no tick em que o botão foi carregado; block é true enquanto está premido.
  `use` (tecla E / botão ÁGUA): comprar água à zungueira (+1 vida; com as vidas cheias guarda a garrafa), dar a garrafa a um colega, ou bebê-la.
  `seq` começa em **1** e cresce sempre; `dx`/`dz` ∈ [-1, 1]. `throw?` (carga, só no tick em que se larga o Q) e `viewLagMs?`.
  Cada input equivale a **um passo de 50 ms**. O servidor consome no máximo 2 por tick e guarda até 10 na fila.
- `MSG.projectile` (servidor → todos): `{ type: "spawn" | "hit" | "blocked" | "bounce" | "land", id, … }` (`ProjectileMessageSchema`).
  O cliente desenha o objecto em linha recta desde o spawn até ao fim (`apps/web/src/lib/projectiles.ts`, `ThrowFx.tsx`).
- Servidor → cliente: estado `{ phase, timeLeftMs, mapId, players, npcs, vehicles, weapons, heat, ball }` (MapSchema) e a mensagem `MSG.matchEnded`.
  `Npc`: `id, kind ("pedestrian" | "zungueira"), x, z, dir, anim ("idle" | "walk" | "run"), variant, stock`.
  `Vehicle`: `id, kind ("candongueiro" | "sedan" | "suv" | "truck"), x, z, dir, speed, horn`. Motor em `apps/game-server/src/rooms/ambient.ts`.
  `WeaponDrop`: `id, kind, x, z` (armas no chão).
  Carros: travam (e `horn = true`) se houver um jogador até 6 m à frente. Colisor = caixa orientada. Só atropela acima de 3 m/s
  e com a metade da frente: o jogador vai para a berma, perde uma vida (`MSG.hit` `kind: "car"`), fica KO 2 s e levanta-se ali.
  De lado ou devagar só empurra. Figurantes fogem da porrada.
  Registo no terminal (golpes, vidas perdidas e porquê): `MAKA_GAME_LOG=1`, ligado por omissão em development.
  Cada golpe regista `[golpe]` com todos os jogadores perto: distância, ângulo e resultado (ACERTOU, mesma equipa, fora do alcance…).
  `MSG.water`: `{ playerId, kind: "take" | "give" | "drink", targetId?, stored }`.
- Ping: o cliente envia `MSG.ping` `{ t }` e o servidor responde `MSG.pong` com o mesmo `{ t }`.
- **No cliente, o estado é Schema**: iterar `players` com `.forEach((p, id) => …)`, e copiar os campos um a um
  (`{...p}` vem vazio, porque no schema ≥3 os campos são getters). Ver `toPlain()` no `GameClient.tsx`.
- `Player`: `id, name, x, z, dir, anim, team, lastSeq, connected, hp, lives, out, water, actionId, weapon, weaponUses, pocket, pocketUses, look, uid`.
  `look` = aparência em forma curta (`encodeLook`), vinda do bilhete de jogo; vazio = o cliente escolhe pelo nome.
  `anim` ∈ `ANIMS` (idle, walk, punch_l, punch_r, hook, grab, block, throw, hit, down, out); `actionId` muda a cada acção nova.
- `MSG.hit` (servidor → todos): `{ attackerId, targetId, kind, damage, blocked, lifeLost, eliminated, x, z, weapon?, weaponBroke?, shieldBroke? }`
  (`kind: "projectile"` para objectos atirados), para efeitos visuais
  (clarão, hit-stop, tremor, som e números de dano em `apps/web/src/lib/fx.ts`).
- `MSG.matchEnded`: `{ reason: "time_up" | "team_eliminated", winner: "red" | "blue" | "draw", nextRoomCode }`; também em `state.winner`.
  `nextRoomCode` é igual para todos: o botão "Novo jogo" (`MatchOverlay.tsx`) leva a equipa toda para a mesma sala nova.
  `dir` em radianos, `atan2(dx, dz)`: 0 = a olhar para +Z.
  `lastSeq` é o último input aplicado: o cliente descarta os inputs com seq ≤ lastSeq e volta a aplicar os restantes (reconciliação).
- Previsão no cliente: usar `stepMovement(pos, dx, dz, { dt: TICK_DT, speed: PLAYER_SPEED * moveFactorForAnim(anim) * terrainSpeedFactor(map, x, z), obstacles: map.obstacles, bounds: map.bounds })`
  de `@maka/shared`, para ficar igual ao servidor (mais `pushOutOfBodies` + `resolveCollisions` para os outros jogadores).
  A reconciliação (`reconcile` em `apps/web/src/lib/netcode.ts`) recebe essa mesma função de passo: nunca a reconstruir à parte.

### Mapeamento PT → código
Os identificadores estão em inglês: soco = `punch`, direcção = `dir`, animação = `anim`, equipa = `team`, nome = `name`.
O texto que o jogador vê fica em português (no `apps/web`).

## Modos de jogo (`packages/shared/src/modes.ts`)
- `mode` na entrada: `ffa` (o padrão, todos contra todos, até 12), `crews` (grupo contra grupo, "modo amigos"),
  `squads` (até `SQUAD_MAX_LEADERS` = 4 jogadores, cada um com 2 a 5 bots), `team` (azul/vermelho, só no servidor).
  `isFreeForAll(mode)` = ffa, crews ou squads (`world.ffa`: aliados = mesmo `crewId`).
- **Vidas** (`lives` na criação, `LIVES_MODES`): `infinite` (o padrão; esquadrões sempre) ou `limited` (`MAX_LIVES`).
  `state.infiniteLives`; com infinitas não há fim por último de pé, eliminação nem todos presos: a partida dura sempre
  os 5 minutos. O web ainda não pergunta (a ideia é perguntar mais tarde); o HUD mostra uma barra e "∞".
- **Grupo contra grupo** (`crews`): sem grupo activo o `onJoin` recusa com `CREW_REQUIRED_ERROR` (o web mostra `CrewRequired`).
  Fica em `waiting` até `crewsLobbyStatus` dar ≥ `CREWS_MIN_CREWS` (2) grupos com ≥ `CREWS_MIN_PER_CREW` (2) cada (desiguais
  servem); depois `CREWS_START_COUNTDOWN_MS` (15 s, `StreetRoom.timing.crewsStartMs`) e começa; cada grupo nasce junto.
  Chat "equipa" = o grupo. Web: `CrewsLobbyBanner`, "Grupo contra Grupo" no lobby (`/jogo?mode=crews`).
- Esquadrões: cada esquadrão é um lado como um grupo: o servidor dá ao líder e aos bots `crewId` = `esq-N` (cor
  diferente das outras, `newSquadId`) e `crewName` = nome do líder (o grupo real do jogador não conta aqui; o `crewId` não
  vai para a api). Com 4 começa já; com 2 ou 3, `SQUAD_START_AFTER_MS` (10 s, `timing.squadStartMs`); quem chega a meio
  entra com o seu esquadrão. Sozinho 30 s: entra um líder bot (`bot:chefe:<equipa>`), que não fecha a sala: o primeiro
  que chega depois com o código fica com o lugar dele.
  Opções de quem cria: `teamSize` (3 a 6), `squadSize`, `difficulty` (`facil|normal|dificil`), `public`, `band`.
  `filterBy(["roomCode","mode","public","band"])`. No web: `/jogo?room=X&mode=squads&size=3&diff=normal`; "JOGAR AGORA" = `/jogo?quick=1`
  (`join` com `{public:true, mode:"ffa", band: levelBand(nível)}`, depois sem banda, senão cria).
  Sozinho na sala pública durante `QUICK_FILL_AFTER_MS` (10 s): entram `QUICK_FILL_BOTS` (3) bots com 3 vidas, uma só vez por
  sala (`StreetRoom.quickFill`, aviso `bots_joined`). Bots são Players do estado, nunca clientes.
  No web, o código que liga à sala (`roomCode`) fica fixo; o que chega do servidor vai para `shownCode` (só para mostrar).
  Pô-lo na dependência da ligação fazia sair e voltar a entrar em ciclo quando se estava sozinho. O mesmo para o
  mapa pedido (`askedMap`, fixo) e para o endereço: o jogo escreve a sala com `replaceGameUrl` (`lib/gameUrl.ts`) e o
  `JogoLoader` só recomeça o jogo numa navegação a sério, nunca por esse endereço (senão: ciclo de salas novas).
- O único 4001 é a mesma conta a entrar outra vez (`evict`); fica registado no terminal com a conta e as duas sessões.
- Equipas e esquadrões começam em `phase: "waiting"` (`countdownMs`; à espera só se anda). Equipas: ao fim de 60 s, com menos de
  `TEAM_MIN_PLAYERS` por lado, passa a `ffa` e manda `MSG.notice` `mode_switched`. `StreetRoom.timing` encurta as esperas nos testes.
- Bots (`apps/game-server/src/rooms/bots.ts`): são `Player` com `bot=true` e `leaderId`; decidem a 10 Hz e enfiam inputs na fila.
  Ordens: `MSG.order` `{ order: "follow" | "attack" | "defend" }` (teclas 1/2/3, botões no telemóvel). Nos esquadrões as vidas
  não acabam: o bot volta 10 s depois ao lado do líder.
- Contagem: `Player.kos`/`downs` (`creditKos`); ganha quem tem mais KOs (equipa somada), desempate por menos quedas.
  `MSG.matchEnded` traz `mode`, `scores` e, em ffa, `winner: "player"` + `winnerId`. `state.roomCode` dá o código à entrada rápida.
- Web: `MatchStatus.tsx` (contagem e placar), cor por lutador em ffa (`FFA_COLORS[slot]`), sinal do líder por cima dos bots.

## XP, letalidade e rankings
- Regras em `packages/shared/src/progress.ts`: `koXp(arma, atirada)` (à mão 30 XP; quanto mais forte a arma, menos, mínimo 8),
  `matchXp` (KOs + 20 por jogar + 100 por ganhar ou 40 por empate), `XP_POLICE_KO` (para o passo da polícia).
  Letalidade: `streakBonus` (3 KOs seguidos +10%, 5 +20%, máximo), `levelBonus` (+1% a cada 5 níveis, até +10%),
  `damageMultiplier(nível, sequência)` aplicado nos golpes, projecções e arremessos (`sim.ts`, `projectiles.ts`).
- `Player.level` (do bilhete, claim `level`), `streak` (perde-se ao cair, mesmo atropelado), `matchXp` (só KOs). `creditKos` faz as contas.
- Fim da partida: `ScoreLine.xp` e `StreetRoom.reportResults` → `POST /internal/match-results` na api (`API_URL` no game-server),
  com token de serviço (`signServiceToken`, audiência `maka-internal`; um token de jogador não serve). `matchId` = sala + instante:
  repetir não conta a dobrar (`MatchStat @@unique([matchId, playerId])`). Só contas que existem; bots não.
- api (`src/rankings.ts`): `GET /rankings?period=week|all&by=kos|xp&province=` (50 primeiros + `me`; empates com o mesmo lugar),
  `PUT /me/province { province }` (`PROVINCES`, as 21 de 2024). Semana: `weekStart`, segunda 00:00 de Luanda.
  Geral = colunas `Player.xp/kos/wins`; semana = soma de `MatchStat`.
- Avaliação: `FeedbackModal` depois de `FEEDBACK_AFTER_MATCHES` (2) partidas (contagem em localStorage) → `POST /feedback`
  → email pelo Resend (`RESEND_API_KEY`, `FEEDBACK_EMAIL_TO`, `FEEDBACK_EMAIL_FROM` no `.env` da api; sem chave só regista).
- Web: `/rankings`, província e bónus em `/lutador`, aura (`StreakAura` no `PlayerCharacter`), "SEQUÊNCIA N · +X% DANO"
  no `MatchStatus`, coluna XP no fim da partida.

## Polícia (`apps/game-server/src/rooms/police.ts`, regras em `packages/shared/src/police.ts`)
- Aos 100% de MAKA pára um carro (`Vehicle` kind `police`, parado, sem colisão) na faixa mais perto do PROCURADO
  (`state.wantedId`: quem mais bateu, notoriedade que decai como o MAKA). Saem `policeLimit(lutadores)` agentes (1 por 2, máx. 5).
- Os agentes são `Player` com `police = true` (e `bot = true`), 100 de vida, 1 vida, cassetete (pau) ou escudo (tábua) com
  `POLICE_ITEM_USES` usos que não caem ao chão. Usam o mesmo motor de golpes; `allies`/`canHurt` põem-nos contra todos.
  IA a 10 Hz (inputs na fila, como os bots). Fora das equipas, pontuações, `teamStanding` e escolha de equipa.
- Prender: 3 s agarrado (`ARREST_MS`; no chão ou com ≤ 20 de vida, a ≤ 1,3 m); o preso fica `out` + `arrested` (o cliente segue outro
  lutador com a câmara). Um golpe no agente solta-o. Agente KO: +25 MAKA, `XP_POLICE_KO` a quem o derrubou, reforço 20 s depois.
  Vão-se embora passados ≥ 30 s com o MAKA < 20. Vidas limitadas: preso fica até ao fim, e todos presos = `matchEnded`
  `reason: "all_arrested"`. Vidas infinitas (`PoliceHost.jailMs`): preso, ou derrubado por um agente, fica
  `POLICE_JAIL_MS` (10 s) fora (`force.jail`) e volta num ponto de nascimento (`MSG.police` `release`; o `arrest` traz
  `jailMs` e o web mostra a contagem no `OutBanner`), mesmo com a polícia já ida.
- **Níveis** (`policeTierFor`, pontos de alvoroço: agente KO = 1, cada 10 s com MAKA a 100% = 1): 1 Polícia, 2 SIC
  (≥ 4 pontos, 1 a cada 15 s nos 100%; 40% com a 38, à paisana), 3 Militares (≥ 8; todos armados, 70% AK; verde tropa). Ao subir chegam
  `POLICE_ESCALATE_SPAWN` agentes; `Player.policeTier`, `state.policeTier`. Os armados disparam (mesmo motor dos
  jogadores, `guns.ts`) até o alvo ficar fraco e depois prendem; erro de pontaria ±20°; sem balas passam ao cassetete.
  Para não ser um massacre: correm a 90% (`POLICE_CHASE_SPEED`, quem foge a sério escapa), no máximo
  `POLICE_MAX_CHASERS` (2) atrás do mesmo lutador, cassetete a cada 1,25 s, tiros com 60% do dano
  (`POLICE_GUN_DAMAGE_FACTOR`), 38 a cada 1,8 s e AK em rajadas de 2 a cada 2,4 s.
  Os tiros da polícia não sobem o MAKA. Tudo volta ao nível 1 quando a polícia se vai.
- **Resgate**: cada preso fica à guarda do agente que o prendeu (`force.prisoners`); se esse agente for posto KO, os presos
  voltam ao jogo ao lado dele (`RESCUE_HP`, vidas ≥ 1, 2 s invulnerável). Presos não resgatados ficam até ao fim.
- `MSG.police` (`PoliceMessageSchema`): start, hold, arrest, ko, reinforce, leave, rescue (`freed`), escalate (`tier`).
  `state.policeActive`.
- Web: farda azul com "P" branco, algemas, "PROCURADO", sirene (`playSiren`), clarão nas bordas (`PoliceAlert.tsx`),
  luzes no carro (`Vehicles.tsx`). A polícia do modo demo (sem servidor) continua no `GameClient`.

## Figurantes e confusão (`apps/game-server/src/rooms/crowd.ts`, regras em `packages/shared/src/crowd.ts`)
- Os figurantes são `Player` com `npc = true` (e `bot = true`), `npcRole` (calm, brawler, runner, thrower), 40 de vida,
  vidas infinitas, levantam-se onde caíram 15 s depois (`rt.alwaysGetUp`, `rt.maxHp`). 15 no bairro (`map.pedestrians`;
  `StreetRoom.crowdSize` muda-o nos testes). Neutros para todos (`allies` → false), fora do placar, das equipas, da
  lotação, do nascer e da ajuda de mira (só quando lutam: `aimable`). Os carros só os empurram. Os bots ignoram-nos
  (menos os brigões). IA a 10 Hz com inputs na fila; os `Npc` do estado ficaram só para a zungueira.
- Antes dos 100%: andam pelo grafo, vêem as lutas a 5–8 m, fogem 10 s se levarem (+2 MAKA por golpe, +4 por KO, 2 XP).
- Aos 100%: `assignRoles` (45% brigão, 35% fujão, 20% atirador ±12°), no máximo 15 a lutar, 8 se algum cliente mandar
  `MSG.quality {low:true}`. Acalmam com MAKA < 40 e sem polícia. A polícia também prende brigões (saem e entra outro 20 s
  depois). A zungueira foge (`ambient.chaos`). Golpes de figurantes não sobem o MAKA.
- Testes de carga (`vitest.config.ts`, projecto `carga`): correm no fim, um ficheiro de cada vez. 6 bots + 15 figurantes
  a 100% durante 3 min: p99 ≈ 0,6 ms.
- Web: sem nome por cima, "!" vermelho (brigão) ou laranja (atirador), camisolas de rua (`CIVILIAN_COLORS`), animação a
  1/3 do ritmo a mais de 22 m da câmara (`Avatar lod`).

## Identidade e aparência
- Nome (`nickname.ts`): 3 a 16 caracteres, único sem distinguir maiúsculas nem acentos (`nicknameKey`, coluna única
  `Player.nicknameKey`), filtro de palavrões (`nicknameProblem`). A api responde 409 `nickname_taken` se já for de outro.
- Aparência (`avatar.ts`): corpo, pele, camisola, calças, chapéu, calçado e onde vai a cor da equipa (`accent`).
  Cada opção tem um nível de desbloqueio; `lockedParts` (a api recusa com 403). Tabela `AvatarConfig` (Prisma).
  `resolveLook(cfg, corDaEquipa)` dá as cores finais. Níveis: `progress.ts` (`levelFromXp`).
- Rotas: `GET /nicknames/check?name=`, `PUT /me/avatar` `{ avatar }`; `/me` devolve também `xp`, `level`, `avatar`.
  O `POST /auth/ticket` lê o jogador da base de dados e põe `look` no JWT.
- Personagens prontas: `apps/web/src/lib/avatarCatalog.ts` (`AVATAR_PRESETS`, retratos em `public/avatars/`). O Dario
  (nível 6) usa o chapéu `chifres` (nível 6; `HatMesh` desenha-os por cima do cabelo); o retrato dele é provisório.
- Web: `/lutador` (`components/profile/FighterEditor.tsx`) e `/desenvolvedores`.

## Amigos
- Regras puras em `packages/shared/src/friends.ts` (`relationOf`, `requestOutcome`): uma linha `Friendship` por par ordenado,
  `pending | accepted | blocked`; o bloqueio ganha a tudo e quem foi bloqueado não sabe (vê "none").
- api (`apps/api/src/friends.ts`): `GET /players/search?q=`, `GET /friends`, `POST /friends/requests {playerId}`,
  `POST /friends/requests/:id/accept`, `DELETE /friends/requests/:id` (recusar/cancelar), `DELETE /friends/:id`,
  `POST|DELETE /blocks/:id`, `POST /invites {playerId, roomCode, mapId?}` (só a amigos, 1 a cada 10 s).
- Tempo real: WebSocket `/ws` na api (cookie); notificações `NotificationSchema` (pedido, aceite, removido, convite, presença).
  O browser manda `{type:"heartbeat"}` a cada 20 s (`lib/realtime.ts`); os avisos aparecem em `SocialToasts` (no layout).
- Presença em Redis (`REDIS_URL` na api e no game-server): `maka:online:<id>` (TTL 45 s, api) e `maka:match:<id>`
  (código da sala, game-server ao entrar/sair); avisos entre processos no canal `maka:notify`. Sem Redis: memória.
- `Player.uid` (id da conta) no estado da sala: o fim da partida lista quem jogou com "Adicionar amigo".
- Convites para grupos: `POST /crews/:id/invite {playerId}` (só membros, só a amigos, 5 s entre convites) → notificação
  `crew_invite`; no web, "+ Convidar" em `/grupos` (`CrewInvitePanel`) e "Entrar" no aviso (`SocialToasts`).
- Web: `/amigos`, "Convidar amigos" no lobby e "+ Convidar" ao lado do código da sala no jogo (`InviteSheet`).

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
- **r3f-perf** não funciona com Turbopack nem com React 19: usar o `DevPerf.tsx` (mostra ms/frame em lógica, render e resto;
  em dev expõe `window.__makaPerf` e `window.__maka.{gl,scene}`). Num Mac com GPU integrada o limite é pintar píxeis:
  o `QualityMonitor.tsx` baixa a resolução sozinho (até 0,75; 0,6 nos telemóveis) quando o FPS cai. A prop `dpr` do `Canvas` é estado do
  `GameClient` (o r3f volta a aplicá-la a cada render, por isso não usar `setDpr` directamente).
  O painel do `DevPerf` está escondido: F2 mostra-o (só em desenvolvimento).
  Telemóveis (`isTouchDevice`, `pointer: coarse`) e gráficos baixos = `cheapGfx`: resolução máxima 1,25 (baixos 0,9),
  sem luzes pontuais (o fogo dos pneus passa a brilho no chão, `BurningTires lights`), bonecos com Lambert em vez de PBR
  (`Avatar cheap`). As sobrancelhas dos bonecos estão sempre escondidas (não se vêem e custavam uma chamada cada).

## Sons
- Sintetizados em `apps/web/src/lib/fx.ts` (pancadas, sirene, tiros, buzina) e a multidão `playCrowd("wooo" | "ooh" | "panic")`
  (KO, pancada grande, tiros por perto).
- Música (`lib/music.ts`): no menu, `public/sounds/musica/musica-1..3.mp3`, por ordem ao calhas (nunca a mesma
  duas vezes seguidas, nem a última da visita anterior, `maka_music_last`; as que faltam saltam-se). Começa no splash (`components/ui/SplashScreen.tsx`,
  no layout: o browser só toca som depois de um toque). Na partida toca o suspense sintetizado (`lib/suspense.ts`:
  som grave, coração, relógio, baixo; a intensidade segue o MAKA, a polícia e o tempo; cala-se no fim):
  `enterGameMusic` ao entrar na sala, `leaveGameMusic` ao sair (espera 1,5 s, para o "Novo jogo" não trazer a do
  menu pelo meio; depois volta a da pasta, outra ao calhas). `setMusicMood` e `duckMusic` (frases, sirenes, multidão)
  valem para as duas. Liga/desliga: `MusicToggle` (barra de cima do menu) e o botão "Música" do HUD, o mesmo estado
  (`useMusicEnabled`, `subscribeMusic`).
- Frases gravadas (`lib/voice.ts`, `playVoice(momento)`): `public/sounds/voz/<momento>-N.mp3` (N = 1..4, seguidos; o que
  faltar fica em silêncio). Lista dos momentos e o que dizer: `public/sounds/voz/LEIA-ME.md`.

## Ajuda
- `/ajuda` (`app/ajuda/page.tsx`): todas as regras para o jogador; os números vêm do `@maka/shared`. Ao mudar uma regra
  que o jogador vê (teclas, modos, armas, polícia, XP), actualizar o texto lá. Link no menu, na home e na legenda do jogo.

## Controlos e PWA
- Rato: clique esquerdo = soco/disparo (como o J), direito = guarda. Em 1ª/2ª pessoa o clique prende o cursor e o rato roda a
  câmara; ←/→ também rodam; a câmara é do jogador (`cameraYawRef`) e só se realinha devagar a andar para a frente.
- Telemóvel (`MobileControls.tsx`): joystick dinâmico na metade esquerda, botões em arco (pointer events, safe-area),
  arrastar à direita roda a câmara em 1ª/2ª pessoa, botão "Ecrã inteiro".
- "Instalar app" (`components/pwa/InstallAppButton.tsx`, na home): `beforeinstallprompt` (só em HTTPS/localhost e com o
  service worker, isto é, em produção; pelo IP da rede em http não aparece) e instruções no iPhone. A PWA não torna o 3D
  mais rápido: só abre mais depressa e em ecrã inteiro.
- PWA: `app/manifest.ts` (fullscreen, paisagem), ícones em `public/icons`, `public/sw.js` (só em produção; cache primeiro
  para modelos e `/_next/static`: mudar `VERSION` no sw.js ao trocar um .glb com o mesmo nome).

## Modelos 3D
- Carros: Car Kit do Kenney (CC0) em `apps/web/public/models/vehicles/`. O candongueiro é a `van` com a paleta pintada de azul.
- Bonecos: Quaternius Universal Base Characters + Universal Animation Library (CC0), em `apps/web/public/models/characters/`
  (`male.glb`, `female.glb`, `animations.glb`, todos com o mesmo esqueleto). Gerados por `tools/asset-pipeline/build-characters.mjs`
  e `build-anims.mjs` (simplificam, comprimem com meshopt e marcam as zonas de roupa: R camisola, G calças, B sapatos, A cabelo).
  Em jogo usam-se `male-lo.glb`/`female-lo.glb` (~2,4 mil triângulos, sem olhos), feitos com
  `node tools/asset-pipeline/build-lod.mjs apps/web/public/models/characters 0.5`.
  O `components/game/avatar/Avatar.tsx` pinta a roupa e faz a guarda e o gancho rodando ossos (a biblioteca não os tem).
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

## Publicação (produção)
- Guia passo a passo: `deploy/LEIA-ME.md`. Domínio `suez.ao` (DNS na Cloudflare, registos em "DNS only").
- Tudo num EC2 em eu-north-1 (IP elástico `13.60.255.148`, 2 vCPU, 8 GB) com `deploy/docker-compose.yml`:
  o site (`deploy/web.Dockerfile`, Next em `output: "standalone"` com `MAKA_STANDALONE=1`; os `NEXT_PUBLIC_*`
  gravam-se ao construir, a partir de `API_HOST`/`GAME_HOST`), a api e o game-server (`deploy/Dockerfile`, imagens
  `maka-api`/`maka-game`), Postgres, Redis, Caddy com https automático para `WEB_HOST` (o `www.` reencaminha),
  `API_HOST` e `GAME_HOST`, e cópia diária da base de dados em `deploy/backups`. Endereços e segredos no
  `deploy/.env` do servidor (`WEB_HOST`, `API_HOST`, `GAME_HOST`, `WEB_ORIGIN`, `POSTGRES_PASSWORD`, `JWT_SECRET`).
  A api aplica as migrações ao arrancar. Actualizar a partir do Mac: `deploy/enviar.sh` (rsync sem segredos + rebuild).
- O `amplify.yml` ficou de quando o site estava no Amplify (já não se usa).
- Site e api no mesmo domínio: o cookie `SameSite=Lax` vai nos pedidos (também no iPhone).

## Fila de espera e protecções
- **Fila** (`apps/game-server/src/admission.ts`, contrato em `packages/shared/src/queue.ts`): o `LoadMonitor` mede a cada
  segundo o processador (event loop, média de 5 s, `MAX_CPU` 0,85; volta a abrir abaixo de 0,70), a memória do processo
  (`MAX_RSS_MB`), a memória livre da máquina (`MIN_FREE_MEM_MB`), o Redis (`INFO memory`, > 90% do `maxmemory`) e a
  lotação (`MAX_ROOMS`, `MAX_PLAYERS_TOTAL`; `occupancy`, contada pela `StreetRoom`). Cheio: o `onAuth` recusa com
  `ServerError(SERVER_BUSY_CODE, "server_busy:{position,total}")`; o web (`GameClient`, `ServerQueue.tsx`) volta a tentar
  a cada `QUEUE_POLL_MS` com o mesmo `queueId` (opção de entrada). Fila por ordem de chegada, uma por conta, sai quem não
  pergunta há `QUEUE_STALE_MS`; ao abrir entram 4 a cada 2 s, com passe de 30 s. Quem já joga nunca é afectado.
  Testes: `test/admission.test.ts` (`StreetRoom.load`/`admission`/`limits` trocam-se nos testes).
- Sala: `maxMessagesPerSecond = 120` (o browser manda ~21/s; acima é desligado), no máximo 3 sessões por conta em todas
  as salas (`too_many_sessions`), WebSocket com 4 KB por mensagem (por omissão do transporte).
- api: limite por IP (`src/rateLimit.ts`, `RATE_RULES`, 429 + Retry-After; largos por causa do CGNAT das operadoras;
  desligado nos testes salvo `rateLimit: true`), corpo até 64 KB, `trustProxy` só no 1.º salto (o Caddy), `/ws` só
  aceita o Origin do site, até 5 ligações por conta e um sinal de vida a cada 5 s.
- Produção: `/internal/*` fechado no Caddy (o game-server usa a rede interna), cabeçalhos de segurança (Caddy e
  `next.config.ts`), contentores sem root (`USER node`), tectos de memória por serviço, Redis com `maxmemory 128mb`
  `volatile-lru` (todas as chaves têm validade).

## Ainda por fazer (backend)
- Contas Google ou telefone (o convidado que cria conta fica com a mesma linha Player).
- Redis como presence/driver do Colyseus, para escalar para vários processos.
