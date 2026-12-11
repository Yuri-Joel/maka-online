# Maka Online: desenho do jogo (v0.2)

Documento vivo. As regras daqui passam para `packages/shared` (constantes e schemas) antes de serem implementadas.
Quem mexe: o Yuri decide, o Claude Code implementa a lógica (servidor e shared), o Antigravity implementa o visual (web).

## 1. Partida
- Até **12 jogadores**: **6 contra 6** (dois grupos ou gangues). Também dá para jogar com menos (salas abertas).
- Duração: 5 min (a rever com 12 jogadores).
- Cada jogador tem **3 vidas** (corações) e uma barra de vida de 100 por vida.
  Barra a 0 → perde uma vida, fica 2 s no chão e levanta-se noutro ponto (0,8 s invulnerável).
  **Sem vidas → fica de fora até ao fim** (espectador). *(decidido)*
- Ganha o grupo com mais jogadores de pé no fim, ou o último grupo de pé.

## 2. Campos de luta (vários mapas)
Cada campo é um ficheiro de dados em `packages/shared/src/maps/` (limites, obstáculos, pontos de nascimento,
pontos de armas, rotas dos figurantes e da zungueira). O visual 3D de cada campo é feito no web.
1. **Praça do bairro** (primeiro): praça de terra batida ao centro, ruas em grelha à volta, casas de bloco e chapa,
   barracas de zinco coloridas, árvores, o candongueiro estacionado. Inspirado nos bairros de Luanda
   (ruas largas de areia, cubatas e chapas pintadas).
2. Fila da água (o protótipo actual).
3. Mercado, paragem de candongueiros, campo de futebol de areia, ... *(a seguir)*

## 3. Zungueira e água (cura)
- Uma **zungueira** (NPC) atravessa o mapa de vez em quando, com uma bacia de garrafas de água.
- Quando passa perto, o jogador pode **apanhar uma água**, que dá **+1 vida**, até ao máximo de 3.
- Com as 3 vidas cheias não dá para curar mais, mas dá para **passar a água a um colega** do mesmo grupo
  (atirar ou entregar perto).
- A zungueira não pode ser atacada. *(a confirmar)*

## 4. Figurantes e polícia (alvoroço)
- **Figurantes** andam na rua (gente a passar, a vender, sentada). No início da partida estão calmos.
- O **medidor de alvoroço** sobe com a luta: golpes, armas, coisas partidas.
- Quando está cheio, **a polícia entra**: o ecrã pisca **vermelho e azul**, ouve-se a sirene e os figurantes fogem.
- Os polícias (NPC controlados pelo servidor) **perseguem os jogadores**, sobretudo os mais violentos ("o mais procurado").
- A polícia **também pode ser eliminada**. Eliminar polícias faz subir o "procurado".

## 5. Gangues e amigos
- Pedido de amizade → amigos → **criar uma gangue** (nome, cor, até 6 membros).
- Numa partida de grupos, cada gangue ocupa um lado (X contra Y).
- Precisa de contas persistentes (api + Postgres): `Friendship`, `Gang`, `GangMember`.

## 6. Combate
### Corpo a corpo
- **Socos com as duas mãos**: carregar várias vezes faz um **combo** esquerda, direita, esquerda, e o último golpe é mais forte.
- **Pontapés**: um botão próprio (ou carregar a direcção + soco).
- **Agarrar e projectar** (judo e jiu-jitsu): perto do adversário, o botão de agarrar faz a projecção por cima do ombro
  ou a rasteira. Projectar faz o adversário cair e ficar uns instantes no chão.
- **Técnica (judo e jiu-jitsu)**: sai **sempre** com o botão de agarrar, se o adversário estiver perto e à frente no fim do
  windup (250 ms). A guarda não trava a projecção. Se o adversário também carregar em agarrar a tempo, as duas pegas
  anulam-se. *(decidido)*
- **Defesa**: escudo (bidão ou madeira) ou guarda com os braços.

### Armas (só armas brancas e objectos da rua)
| Objecto | Uso | Nota |
|---|---|---|
| Faca | corpo a corpo, rápido | |
| Catana | corpo a corpo, lento e forte | aparecem em cima do candongueiro e ao lado das portas |
| Garrafa | bater (parte-se) ou atirar | |
| Pedra | atirar | espalhadas pela rua |
| Bidão | **escudo**, bater ou atirar | |
| Madeira (tábua) | **escudo**, bater ou atirar | |
| Quase tudo o resto | atirar | cadeiras, baldes, caixas... |

- Sem armas de fogo.
- Os objectos voltam a aparecer nos pontos do mapa ao fim de algum tempo.

## 7. Arte e animações
- Estilo: **low-poly**, leve para telemóvel (personagem ≤ 5–10k triângulos, objecto ≤ 1–2k).
- Fontes:
  - **Meshy** (via Claude Code): peças únicas angolanas (candongueiro, zungueira com a bacia, bidão, barraca de zinco,
    lutadores base). Rig e animações de luta da biblioteca do Meshy (combos de socos, pontapés, projecção por cima do ombro).
  - **Quaternius, KayKit, Kenney, Poly Pizza** (CC0): adereços em quantidade (casas, caixas, garrafas, pedras, árvores).
  - **Mixamo** (conta Adobe do Yuri): animações extra para o mesmo esqueleto (soco, pontapé, atirar, cair, levantar).
- Formato: `.glb` comprimido (`@gltf-transform/cli`: draco/meshopt + texturas webp) em `apps/web/public/models/`.
- Sem logótipos nem marcas reais (o candongueiro é uma "carrinha azul e branca", sem emblemas).

### Implementado (servidor, v0.2)
Números em `packages/shared/src/combat.ts`:
| Golpe | Dano | Alcance | Impacto | Duração |
|---|---|---|---|---|
| Soco esquerdo (`punch_l`) | 7 | 1,25 m | 90 ms | 260 ms |
| Soco direito (`punch_r`) | 7 | 1,25 m | 90 ms | 260 ms |
| Gancho, fim do combo (`hook`) | 14 + empurrão | 1,35 m | 160 ms | 420 ms |
| Pontapé (`kick`) | 15 + empurrão | 1,6 m | 200 ms | 520 ms |
| Agarrar e projectar (`grab`) | 18 + 1,2 s no chão | 1,15 m | 250 ms | 700 ms |
- Combo: soco, soco, soco dentro de 450 ms entre golpes faz esquerda, direita, gancho. Carregar a meio de um soco guarda o seguinte.
- Guarda (`block`): 30% do dano, só de frente, anda a 40%.
- Sem fogo amigo. Fim da partida: uma equipa sem ninguém de pé, ou o tempo acaba (mais de pé, depois mais vidas, depois mais vida).
- Teclado: WASD andar, J soco, K pontapé, L agarrar, Espaço guarda. Telemóvel: SOCO, PÉ, AGARRA, GUARDA.

## Perguntas abertas
1. A zungueira e os figurantes podem ser atacados?
2. Quantos minutos dura uma partida de 6 contra 6?
