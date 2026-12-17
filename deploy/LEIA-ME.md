# Pôr o Maka Online na internet

| Endereço | Onde está | O que é |
|---|---|---|
| `www.makaonline.ao` | AWS Amplify | o site e o jogo no browser |
| `api.makaonline.ao` | EC2 (Cidade do Cabo) | contas, login, amigos, rankings |
| `jogo.makaonline.ao` | o mesmo EC2 | o servidor das partidas |
| `makaonline.ao` | urbhost (fica como está) | reencaminha para `www`; o email continua lá |

No EC2 corre tudo em Docker: a api, o servidor do jogo, a base de dados (Postgres), o Redis, o Caddy (trata do
https sozinho) e uma cópia de segurança da base de dados por dia.

Custo aproximado: EC2 t3.small + disco de 30 GB ≈ 20–25 USD/mês; o Amplify, com pouco tráfego, poucos dólares.

---

## Passo 0 — O código no GitHub

O Amplify e o EC2 vão buscar o código ao GitHub (`Yuri-Joel/maka-online`, ramo `main`). Tudo o que estiver só
no computador não vai: primeiro guardar e enviar (commit + push).

## Passo 1 — Activar a região da Cidade do Cabo

Na consola da AWS: menu da conta (canto de cima, à direita) → **Account** → **AWS Regions** →
**Africa (Cape Town) af-south-1** → **Enable**. Demora uns minutos. Depois escolher essa região no canto de cima.

## Passo 2 — Criar o servidor (EC2)

1. **EC2** → **Launch instance**:
   - Nome: `maka-servidor`
   - Imagem: **Ubuntu Server 24.04 LTS**
   - Tipo: **t3.small** (2 GB de memória)
   - Key pair: **Create new key pair** → nome `maka`, tipo RSA, `.pem` → guardar o ficheiro (é a chave para entrar)
   - Network settings → **Create security group** com:
     - SSH (22) — só **My IP**
     - HTTP (80) — Anywhere
     - HTTPS (443) — Anywhere
   - Storage: **30 GB gp3**
   - **Launch instance**
2. **Elastic IPs** (menu da esquerda) → **Allocate Elastic IP address** → **Allocate**; depois **Actions** →
   **Associate Elastic IP address** → escolher a `maka-servidor`. **Apontar este IP** (por exemplo `13.244.x.x`):
   é o endereço fixo do servidor.

## Passo 3 — Os endereços no cPanel (Zone Editor de `makaonline.ao`)

**+ Adicionar Registro**, dois registos do tipo **A**:

| Nome | Tipo | Registro |
|---|---|---|
| `api` | A | o IP do passo 2 |
| `jogo` | A | o IP do passo 2 |

**Não mexer** no `makaonline.ao`, no `MX` nem no `mail` (é o email). O `www` muda-se no passo 6.
Confirmar (pode demorar até 1 hora): no Terminal do Mac, `dig +short api.makaonline.ao` tem de dar o IP.

## Passo 4 — Instalar no servidor

No Terminal do Mac (na pasta onde está o `maka.pem`):

```bash
chmod 400 maka.pem
ssh -i maka.pem ubuntu@O_IP_DO_PASSO_2
```

Já dentro do servidor:

```bash
# memória extra (a construção precisa de mais do que 2 GB)
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Docker e git
sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2 git
sudo usermod -aG docker ubuntu
exit
```

Entrar outra vez (`ssh -i maka.pem ubuntu@O_IP`) e ir buscar o código:

- **Repositório público:** `git clone https://github.com/Yuri-Joel/maka-online.git`
- **Repositório privado:** criar uma chave só de leitura para o servidor:
  ```bash
  ssh-keygen -t ed25519 -N "" -f ~/.ssh/id_ed25519
  cat ~/.ssh/id_ed25519.pub
  ```
  No GitHub: repositório → **Settings** → **Deploy keys** → **Add deploy key** → colar o texto (sem marcar
  "Allow write access"). Depois: `git clone git@github.com:Yuri-Joel/maka-online.git`

Configurar e arrancar:

```bash
cd maka-online/deploy
cp .env.example .env
# segredos novos e longos (ficam só neste servidor)
sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 24)|" .env
sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$(openssl rand -base64 48 | tr -d '\n')|" .env
nano .env        # só se quiser pôr a chave do Resend (avaliações por email); Ctrl+O, Enter, Ctrl+X
docker compose up -d --build      # a primeira vez demora 5–10 minutos
docker compose ps                 # tudo "running"/"healthy"
curl https://api.makaonline.ao/health     # tem de responder {"ok":true}
```

Se o `curl` falhar, ver o que o Caddy diz: `docker compose logs caddy --tail 50` (normalmente é o passo 3
ainda não ter chegado; esperar e `docker compose restart caddy`).

## Passo 5 — O site no Amplify (na mesma região ou noutra, tanto faz)

1. **AWS Amplify** → **Create new app** → **GitHub** → autorizar → repositório `maka-online`, ramo `main`.
2. Marcar **My app is a monorepo** → pasta: `apps/web`.
3. O Amplify lê o `amplify.yml` do repositório (não mudar nada nos comandos).
4. **Advanced settings** → **Environment variables**:
   - `NEXT_PUBLIC_API_URL` = `https://api.makaonline.ao`
   - `NEXT_PUBLIC_COLYSEUS_URL` = `https://jogo.makaonline.ao`
5. **Save and deploy**. Esperar pelo fim (5–10 minutos). Abrir o endereço `….amplifyapp.com` que ele dá: o site
   abre (o login ainda não funciona aqui; só no domínio, passo 6).

## Passo 6 — `www.makaonline.ao` para o Amplify

1. Amplify → a app → **Hosting** → **Custom domains** → **Add domain** → `makaonline.ao`.
2. Deixar só o subdomínio **www** (tirar o domínio sem www). Escolher **configurar o DNS manualmente**
   (outro fornecedor de DNS).
3. O Amplify mostra **dois registos CNAME**: um para provar que o domínio é teu (nome estranho, começa por `_`) e
   o do `www`. No cPanel (Zone Editor):
   - **Editar** o registo `www.makaonline.ao` (CNAME) e pôr o destino que o Amplify deu (acaba em `cloudfront.net`);
   - **Adicionar** o outro CNAME tal e qual.
4. Esperar o Amplify dizer **Available** (pode levar até 1 hora).

## Passo 7 — `makaonline.ao` (sem www) vai para o site

No cPanel → **Domínios** → **Redirects** (Redirecionamentos):
- Tipo: **Permanent (301)**
- Domínio: `makaonline.ao`, caminho vazio
- Redirecionar para: `https://www.makaonline.ao`
- Escolher **Do Not Redirect www** → **Adicionar**

## Passo 8 — Testar

No telemóvel: `https://www.makaonline.ao` → JOGAR AGORA. Também com um amigo, pelo código da sala.

---

## Depois: pôr uma versão nova

- **Site:** cada `git push` para o `main` faz o Amplify construir e publicar sozinho.
- **Servidores:** entrar no EC2 e correr `~/maka-online/deploy/atualizar.sh`.

## Cópias de segurança

Uma por dia em `~/maka-online/deploy/backups` (guarda 14 dias). Para trazer uma para o Mac, de vez em quando:
`scp -i maka.pem ubuntu@O_IP:maka-online/deploy/backups/maka-AAAA-MM-DD.sql.gz .`

## Quando há gente a mais (fila de espera)

O servidor do jogo mede-se sozinho (processador, memória, Redis) e, quando está cheio, quem chega fica numa fila
com o lugar no ecrã e entra sozinho quando houver vaga. Quem já está a jogar não sente nada.
- Ver quando encheu: `docker compose logs game | grep fila`
- Mudar a lotação: no `deploy/.env`, `MAX_ROOMS=60` e `MAX_PLAYERS_TOTAL=300`, e depois `docker compose up -d game`.
- Se a fila aparecer muitas vezes: passar o EC2 para **t3.medium** (EC2 → Instance state → Stop → Actions →
  Instance settings → Change instance type → Start). O IP fixo (Elastic IP) fica o mesmo.

## Ver o que se passa

```bash
cd ~/maka-online/deploy
docker compose ps
docker compose logs api --tail 100
docker compose logs game --tail 100
```
