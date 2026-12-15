# Painel LED

Escreva um texto, escolha a velocidade, o tamanho da fonte e a cor, e o ecrã do
telemóvel vira um painel de LEDs com o texto a correr em loop, em modo paisagem.

**Online:** https://daviddguedes.github.io/led/

## Como funciona

- App estático, sem build: `index.html`, `style.css`, `app.js`.
- O texto é desenhado num canvas escondido e convertido numa grelha de 23 linhas (15 para as maiúsculas, o resto para acentos e Ç)
  de LEDs (aceita acentos e emojis). Cada LED aceso é um sprite com brilho.
- **Tamanho da fonte** muda a altura do texto no ecrã (os LEDs ficam maiores ou
  menores, como num painel real). **Velocidade** muda as colunas por segundo.
- Ao tocar em *Mostrar no ecrã*, o app pede ecrã inteiro, bloqueia em paisagem
  (Android/Chrome) e mantém o ecrã ligado. Onde não dá para bloquear (iPhone),
  o painel roda sozinho quando o telemóvel está em retrato: basta virar o telemóvel.
- Toque no painel (ou Esc) para voltar. As escolhas ficam guardadas no aparelho.

## Correr localmente

Abra `index.html` no navegador, ou `python3 -m http.server` nesta pasta.

## Publicar

O branch `gh-pages` tem os mesmos ficheiros na raiz (com `.nojekyll`).
Em Settings > Pages: Source = Deploy from a branch, branch `gh-pages`, pasta `/ (root)`.
