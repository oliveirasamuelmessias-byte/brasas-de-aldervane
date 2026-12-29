# Brasas de Aldervane

RPG de ação em 3D para jogar no navegador, de fantasia medieval e visto de cima. Versão 0.5, um protótipo curto.

**Jogar agora:** https://oliveirasamuelmessias-byte.github.io/brasas-de-aldervane/

![Luta contra Grumak, o Carcereiro](lancamento/tela-5-grumak.png)

O Barão Morvath recusou o próprio túmulo, e a sombra dele apodrece o bosque de Aldervane. Escolha entre Cavaleiro, Mago e Arqueiro, limpe o bosque, tome a chave do carcereiro e desça à cripta sob as ruínas.

## Níveis, missões e itens

- **Um degrau por vez.** São sete missões, uma para cada nível de 1 a 7, e cada região tem inimigos do nível da missão dela. A evolução é lenta de propósito: quem só corre atrás das missões chega um ou dois níveis abaixo delas, e quem limpa as regiões pelo caminho chega junto ou um nível abaixo. Para alcançar o nível do último chefe é preciso lutar além da trilha.
- **XP pela diferença de nível.** Cada abate mostra o XP ganho. Inimigo abaixo do seu nível rende cada vez menos (70%, 45%, 25%, 10%); inimigo acima rende 10% a mais por nível. Os números do ritmo ficam juntos em `js/data.js`, na parte "progressão".
- **Nível sobre a cabeça.** Todo inimigo mostra o nível (`Nv`). Acima do seu nível ele aguenta mais e bate mais forte; abaixo, cai depressa. Enfrentar um chefe antes da hora é possível, mas pesa.
- **Gente no caminho.** Ysolde e o Guarda Tomé na vila, Mira na bifurcação do bosque, Ravi na ponte, a Irmã Célia no portão das ruínas e o espectro de Sir Aldric na cripta dão as missões, as recompensas e a direção do próximo passo. O ponto que pisca no mapa mostra para onde ir.
- **Raridade manda.** Épico é sempre melhor que Raro, e Raro é sempre melhor que Comum, em armas, escudos e amuletos. O número de **Poder** resume a força de cada item, e as setas ▲ ▼ comparam com o que está equipado.

## Trilha sonora

A música é tocada por síntese na hora, sem arquivos de áudio: harpa e alaúde dedilhados, flauta doce, viela, charamela, bordão, coro, sino e tambor. São composições próprias em modos medievais, uma para cada lugar:

| Onde | Tema | Modo |
|---|---|---|
| Tela de título e vitória | Brasas de Aldervane | ré dórico |
| Vila | Feira de Aldervane | sol mixolídio |
| Bosque | Bosque Sussurrante | lá dórico |
| Ruínas | Pedras da Fortaleza | mi frígio |
| Cripta | Sob as Ruínas | ré frígio |
| Chefes | Fúria do Carcereiro e O Barão Sem Túmulo | ré e dó menor |

No bosque, nas ruínas e na cripta, os tambores de guerra entram quando há inimigos atacando. A música tem botão próprio na tela de título e no menu de pausa, separado dos efeitos, e a escolha fica guardada. As partituras ficam em `js/music.js`, em texto simples.

## Controles

| Ação | Teclado e mouse | Celular |
|---|---|---|
| Mover | WASD ou setas | alavanca à esquerda |
| Atacar | clique ou J | botão grande |
| Rolar | Shift ou botão direito | botão de rolar |
| Técnicas (níveis 2 e 4) | Q e E | botões de técnica |
| Poção | R | botão de poção |
| Interagir | F | toque no aviso |
| Ficha / Pausa | C / Esc | botões no topo |

O progresso fica salvo no navegador.

## Instalar como aplicativo

O jogo pode ser instalado a partir do próprio link e passa a abrir em janela própria, com ícone, sem as barras do navegador e mesmo sem internet. Ele se atualiza sozinho quando há conexão.

- **Computador (Chrome ou Edge):** abra o link e clique em **Instalar jogo** na tela de título, ou no ícone de instalar na barra de endereço.
- **Android (Chrome):** abra o link e toque em **Instalar jogo**, ou no menu ⋮ escolha "Instalar app" / "Adicionar à tela inicial".
- **iPhone e iPad (Safari):** abra o link, toque em Compartilhar e escolha "Adicionar à Tela de Início".

Sem instalar, o botão **Tela cheia** (na tela de título e na pausa) também esconde as barras do navegador.

## Estrutura

- `index.html`, `css/`, `js/`: o jogo. `js/game.js` tem as regras, `js/render3d.js` o desenho em 3D, `js/world.js` o mapa, `js/data.js` classes, inimigos e textos.
- `assets/glb/`: os modelos 3D originais. `assets/models.js` é a versão embutida que o jogo carrega.
- `vendor/`: three.js r170 e as fontes.
- `manifest.webmanifest`, `sw.js`, `icons/`: o que torna o jogo instalável e jogável sem internet.
- `lancamento/`: capa e capturas de tela.

## Rodar no computador

O jogo usa módulos do navegador, então precisa de um servidor local:

```
python3 -m http.server 8000
```

Depois abra http://localhost:8000.

## Trocar os modelos

Substitua os arquivos em `assets/glb/` mantendo os nomes e gere de novo o arquivo embutido:

```
python3 tools/embutir-modelos.py
```

## Créditos

- Modelos 3D: do autor do projeto.
- Motor: [three.js](https://threejs.org), licença MIT (ver `vendor/LICENSE-three.txt`).
- Fontes: Lilita One e Nunito, licença SIL OFL (ver `vendor/fonts/`).
