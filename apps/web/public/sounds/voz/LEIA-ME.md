# Vozes do Maka Online

Põe aqui as frases gravadas, em **.mp3**, com estes nomes. O jogo usa-as sozinho.
Os ficheiros que faltarem ficam em silêncio: podes gravar só alguns.

Cada momento pode ter até 4 versões: `ko-1.mp3`, `ko-2.mp3`, `ko-3.mp3`, `ko-4.mp3`.
Em cada vez, o jogo escolhe uma ao acaso, para não repetir sempre a mesma frase.

| Ficheiro | Quando toca | Ideias para dizer |
|---|---|---|
| `ko-N.mp3` | alguém leva KO (perde uma vida) | "Ficou no showww!", "Wooooo!", "Já foste!" |
| `eliminado-N.mp3` | alguém fica sem vidas | "Acabou pra ti, kota!", "Vai pra casa!" |
| `aura-N.mp3` | tu fazes 3 ou 5 KOs seguidos | "Esse está com aura!", "Ninguém para esse moço!" |
| `policia-N.mp3` | a polícia chega (MAKA a 100%) | "Bófia! Bófia!", "Polícia, corre!" |
| `sic-N.mp3` | chega a SIC | "Epá, é a SIC!" |
| `militares-N.mp3` | chegam os militares | "Os militares! Foge!" |
| `preso-N.mp3` | alguém é preso | "Já foi levado!", "Algemado!" |
| `resgate-N.mp3` | alguém é solto por um amigo | "Kamba de verdade!", "Soltaram o moço!" |
| `vitoria-N.mp3` | ganhas a partida | "Ganhámos, malta!" |
| `derrota-N.mp3` | perdes a partida | "Hoje não deu…" |
| `tiro-N.mp3` | há tiros (de vez em quando) | "Tão a disparar!", "Baixa, baixa!" |

## Como gravar

- Usa o gravador do telemóvel. Grava curto: 1 a 2 segundos, sem silêncio no início.
- Converte para .mp3, se o telemóvel gravar noutro formato (por exemplo em cloudconvert.com, ou com o Audacity).
- Volume: fala alto, como na rua. O jogo já baixa um pouco.
- Põe os ficheiros nesta pasta (`apps/web/public/sounds/voz/`) e recarrega o jogo.
- Os nomes em **minúsculas** (`ko-1.mp3`, não `Ko-1.mp3`): no servidor da internet as maiúsculas contam.
- Podem faltar números (só `aura-2` também serve). O jogo corta o silêncio do início e iguala o volume sozinho.
