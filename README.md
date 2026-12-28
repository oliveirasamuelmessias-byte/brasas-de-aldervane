# Brasas de Aldervane

RPG de ação em 3D para jogar no navegador, de fantasia medieval e visto de cima. Versão 0.2, um protótipo curto.

**Jogar agora:** https://oliveirasamuelmessias-byte.github.io/brasas-de-aldervane/

![Luta contra Grumak, o Carcereiro](lancamento/tela-5-grumak.png)

O Barão Morvath recusou o próprio túmulo, e a sombra dele apodrece o bosque de Aldervane. Escolha entre Cavaleiro, Mago e Arqueiro, limpe o bosque, tome a chave do carcereiro e desça à cripta sob as ruínas.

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
