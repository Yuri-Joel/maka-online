# Pôr o Maka Online na internet

Tudo num só servidor (EC2 em Estocolmo, IP fixo `13.60.255.148`, m7i-flex.large: 2 processadores, 8 GB):

| Endereço | O que é |
|---|---|
| `labs2.suez.ao` | o site e o jogo no browser (`www.labs2.suez.ao` reencaminha para aqui) |
| `apilabs2.suez.ao` | contas, login, amigos, rankings |
| `jogolabs2.suez.ao` | o servidor das partidas |

O DNS de `suez.ao` está na **Cloudflare**. No EC2 corre tudo em Docker: o site (Next.js), a api, o servidor do
jogo, a base de dados (Postgres), o Redis, o Caddy (trata do https sozinho) e uma cópia de segurança da base de
dados por dia. Os endereços estão no `deploy/.env` do servidor (`WEB_HOST`, `API_HOST`, `GAME_HOST`, `WEB_ORIGIN`):
para mudar de domínio, muda-se lá e `docker compose up -d --build` (o site grava os endereços ao ser construído).

---

## Já feito no EC2 (18/12/2026)

Docker, 2 GB de swap, o código em `~/maka-online` e o `deploy/.env` com segredos próprios (só existem lá).
Entrar: `ssh -i ~/makaonline.pem ubuntu@13.60.255.148`.

## Passo 1 — Portas abertas na AWS

EC2 → Instâncias → o servidor → **Segurança** → o grupo de segurança → **Editar regras de entrada**:
- SSH (22) — só **Meu IP**
- HTTP (80) — Qualquer IPv4
- HTTPS (443) — Qualquer IPv4

## Passo 2 — Os endereços na Cloudflare (`suez.ao` → DNS → Records)

| Tipo | Nome | Conteúdo | Proxy |
|---|---|---|---|
| A | `labs2` | `13.60.255.148` | **DNS only** (nuvem cinzenta) |
| A | `www.labs2` | `13.60.255.148` | **DNS only** |
| A | `apilabs2` | `13.60.255.148` | **DNS only** |
| A | `jogolabs2` | `13.60.255.148` | **DNS only** |

Os registos antigos do Amplify (CNAME de `labs2`, `www.labs2` e o de verificação `_…`) apagam-se.
Tem de ser "DNS only": com a nuvem laranja o Caddy não consegue pedir o certificado.
Depois, no servidor: `cd ~/maka-online/deploy && docker compose restart caddy` e testar no Mac:
`curl https://apilabs2.suez.ao/health` → `{"ok":true}`. Se falhar: `docker compose logs caddy --tail 50`.

## Passo 3 — Testar

No telemóvel: `https://labs2.suez.ao` → JOGAR AGORA. Também com um amigo, pelo código da sala.

---

## Depois: pôr uma versão nova

No Mac, na pasta do projecto: `deploy/enviar.sh`. Copia o código para o servidor (sem segredos) e reconstrói
o que mudou. A base de dados fica como está.

## Cópias de segurança

Uma por dia em `~/maka-online/deploy/backups` (guarda 14 dias). Para trazer uma para o Mac, de vez em quando:
`scp -i ~/makaonline.pem ubuntu@13.60.255.148:maka-online/deploy/backups/maka-AAAA-MM-DD.sql.gz .`

## Quando há gente a mais (fila de espera)

O servidor do jogo mede-se sozinho (processador, memória, Redis) e, quando está cheio, quem chega fica numa fila
com o lugar no ecrã e entra sozinho quando houver vaga. Quem já está a jogar não sente nada.
- Ver quando encheu: `docker compose logs game | grep fila`
- Mudar a lotação: no `deploy/.env`, `MAX_ROOMS=60` e `MAX_PLAYERS_TOTAL=300`, e depois `docker compose up -d game`.
- Se a fila aparecer muitas vezes: uma máquina maior (EC2 → Estado da instância → Parar → Ações →
  Configurações da instância → Alterar tipo de instância → Iniciar). O IP fixo (elástico) fica o mesmo.

## Ver o que se passa

```bash
cd ~/maka-online/deploy
docker compose ps
docker stats --no-stream
docker compose logs web --tail 100
docker compose logs api --tail 100
docker compose logs game --tail 100
```
