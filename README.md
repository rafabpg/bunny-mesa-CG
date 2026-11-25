# Bunny sobre a mesa — Trabalho 2 de Computação Gráfica

## Como rodar

O WebGPU só funciona em contexto seguro (`https://` ou `http://localhost`), então o `main.html` **não** pode ser aberto direto pelo arquivo (`file://`). É preciso servir a pasta por um servidor local.

```bash
python3 -m http.server 8000
```

Depois acesse `http://localhost:8000/main.html`.

A malha da mesa é gerada na inicialização, então a cena leva alguns segundos para aparecer.

## Navegador

É necessário um navegador com WebGPU habilitado:

- **Chrome / Edge** (versão 113 ou superior): já vem habilitado no Windows e no macOS.
- **Linux (Chrome / Chromium)**: ative `chrome://flags/#enable-unsafe-webgpu` e `chrome://flags/#enable-vulkan` e reinicie o navegador.
- **Firefox**: use uma versão recente ou ative `dom.webgpu.enabled` em `about:config`.

## Interação

- **Roda do mouse**: aproxima ou afasta a câmera do centro da cena.

## Estrutura

```
main.html                   página com o <canvas>
main.css                    posição e tamanho do canvas
main.js                     cena: chão, mesa, Bunny, materiais, luzes, câmera e projeção
illumination.vert.js        vertex shader (WGSL): leva posição e normal para o espaço da câmera
illumination.frag.js        fragment shader (WGSL): Phong com duas luzes pontuais
texture.vert.js             vertex shader (WGSL) do chão: repassa as coordenadas de textura
texture.frag.js             fragment shader (WGSL) do chão: amostra a textura e aplica Phong
marching-cubes.js           extração da malha da mesa a partir da superfície implícita
load-ply.js                 leitura dos vértices e faces do arquivo PLY
bun_zipper.ply              Stanford Bunny (Stanford 3D Scanning Repository)
Tiles074_1K-JPG_Color.jpg   textura do chão (ambientCG, Tiles074)
lib/                        utilitários de WebGPU, matrizes e half-edge da disciplina
```
