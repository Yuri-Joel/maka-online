# AGENTS.md — Maka Online

Guia de arquitectura, convenções e escopo de desenvolvimento para o **Antigravity** na raiz do monorepo `maka-online`.

## Divisão de Responsabilidades no Monorepo

- `apps/web` (**Antigravity**): Frontend Next.js (App Router), UI/HUD, cena 3D React Three Fiber e cliente Colyseus.
- `apps/game-server` (**Claude Code**): Servidor de jogo Colyseus, simulação autoritativa, colisões, estado da sala e validação de inputs.
- `packages/shared` (**Contrato partilhado**): Constantes de mapa, obstáculos, equipas, tipos de protocolo/inputs e parâmetros de rede para garantir que o que se vê no cliente bate certo com o que o servidor calcula.

> **Regra de ouro**: Não alterar `apps/game-server` a partir deste fluxo, salvo acordo explícito. Qualquer alteração de contrato (obstáculos, limites do mapa, formato de input/estado) deve viver em `packages/shared`.

---

## Stack & Regras de Frontend (`apps/web`)

- **Framework**: Next.js (App Router, `next@16.x`, React 19, TypeScript).
- **Estilos**: Tailwind CSS v4 com **tokens próprios** (sem `shadcn/ui`, sem `lucide-react`).
- **Primitivos de UI**: `@radix-ui/*` para modais (`Dialog`) e separadores (`Tabs`). Ícones em SVG próprio/inline.
- **Tipografia** (`next/font/google`):
  - Títulos / Display: `Bungee`
  - UI / Corpo / HUD: `Barlow Condensed`
- **Paleta de Cores (Tokens)**:
  - **Candongueiro**: Azul (`#0057B8` / `#004494` — ajustar token exato no design) e Branco (`#FFFFFF` / `#F8FAFC`).
  - **Destaques / Acentos**: Amarelo (`#FFD100`) e Vermelho (`#E11D48` / `#D92B2B`).
  - **Superfícies / Texto**: Neutros de alto contraste adequados a ecrãs móveis ao ar livre.

---

## Ecrãs & Fluxo de UI (Fase 1)

Desenho inicial no **Stitch** e implementação fiel em Next.js:

1. **Menu Principal** (`/`)
2. **Ecrã de Nickname de Convidado** (entrada rápida sem conta)
3. **Lobby**:
   - Criar sala
   - Entrar com código de sala
   - Botão de convidar pelo WhatsApp (`https://wa.me/?text=...` com link/código da sala)
4. **Disposição da HUD** (sobreposta ao canvas em `/jogo`)

---

## Página `/jogo` & Motor 3D

- **Carregamento**: Canvas **React Three Fiber** carregado dinamicamente com `dynamic(..., { ssr: false })`.
- **Cenário**: Low-poly da **fila da água**, construído com formas geométricas simples.
  - Todos os obstáculos e limites do mapa devem ser lidos diretamente das constantes de `packages/shared`.
- **Personagem**: Modelo de um pack da **Quaternius** com animações:
  - `idle`
  - `andar` (walk)
  - `soco` (punch — apenas animação na Fase 1)
  - Cor da roupa definida pela equipa do jogador.
- **Câmera**: Ângulo fixo (isométrico/inclinado), seguindo o jogador local com suavização (`lerp`/`damp`) e respeitando os limites do mapa.
- **Performance & Debug**: `r3f-perf` ativo apenas em ambiente de desenvolvimento (`NODE_ENV === "development"`).

---

## Rede (Cliente Colyseus)

- **Envio de inputs**: Loop fixo a **20 Hz** (cada 50 ms) com número de sequência (`seq`).
- **Jogador local**: Previsão local imediata (*client-side prediction*) com reconciliação suave quando chega o estado autoritativo do servidor (`lastProcessedSeq`).
- **Outros jogadores**: Interpolação com buffer de **100 ms** para movimento fluido sem saltos.

---

## Controlos & Experiência Mobile

- **Desktop (PC)**:
  - Movimento: `W`, `A`, `S`, `D`
  - Soco: `J`
- **Telemóvel (Mobile)**:
  - Joystick virtual com `nipplejs`
  - Botão dedicado de soco
  - **Modo paisagem** (landscape) recomendado/forçado na experiência de jogo (`/jogo`)

---

## HUD (HTML sobre o Canvas)

Camada HTML leve (`pointer-events-none` exceto botões interativos) por cima do canvas:
- Nome do jogador / sala
- Tempo da sala
- Número de jogadores ligados
- Ping (ms)

---

## Critério de Fecho da Fase 1 (Definition of Done)

A Fase 1 só é dada como fechada quando:
1. Testado num **Android barato** com desempenho aceitável (verificado via `r3f-perf` e teste real).
2. **6 pessoas em telemóveis diferentes** entram na mesma sala, andam, dão socos (só animação) e vêem-se umas às outras sem saltos estranhos.
