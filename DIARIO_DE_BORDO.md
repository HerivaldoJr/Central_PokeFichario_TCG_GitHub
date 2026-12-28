# Diário de Bordo — `Central_PokeFichario_TCG` (`PokéFichário Pro`)

## [28/12/2026] — Ciclo Completo: Do Protótipo `PokeFichario.zip` ao Deploy GitHub Pages

### 1. Diagnóstico Inicial do Protótipo Original
- Rota TCGdex `/v2/pt-br/cards` retornava `404` (corrigida para `/v2/pt/cards`).
- Filtro `localId=eq:...` retornava `0` resultados na TCGdex v2 (corrigido para `localId=...` + consulta direta a sets com `cardCount.official` equivalente via `ptSetIds`).
- Códigos mortos de Manus/MySQL/S3/Express removidos para funcionamento 100% estático, offline-resiliente e local.

### 2. Evoluções Implementadas
- **Catálogo Multi-TCG + Explorador de Expansões:** `/colecoes` (`Sets.tsx`) com `126` coleções Pokémon PT-BR + `/buscar` (`Search.tsx`) cobrindo **Pokémon**, **One Piece**, **Magic** e **Disney Lorcana**.
- **Precificação Dual-Market & Gestão de Estantes (`pricing.ts`, `collection.ts`, `Home.tsx`, `CardDetailsDialog.tsx`):**
  - Seletor global Cardmarket (`EUR`) vs TCGplayer (`USD`) convertido via AwesomeAPI (`EUR/USD/JPY → BRL`).
  - Tendência `7d vs 30d`, sugestão de venda `>= R$ 0,50` (arredondamento `0,50`), preço pedido editável (`askingBrl`), condição (`NM..Graduada`), `3` estantes (`Meu Fichário`, `Wishlist`, `Venda / Troca`), `Copiar lista`, `CSV (Excel PT-BR)` e `Backup JSON` (`schemaVersion: 1`).
- **Scanner de Alta Precisão + Auto-Captura (`ocr.ts`, `vision.ts`, `Scanner.tsx`):**
  - `optimizeDeps.include: ["tesseract.js"]` + importação dinâmica (eliminando `504 Outdated Optimize Dep`).
  - **Auto-Captura ON:** detecção em tempo real de contraste, nitidez e ausência de tremor para disparo automático sem clicar no botão e rearmamento ao retirar a carta.
  - **4 janelas perceptuais YCbCr** (`std`, `tight`, `wide`, `full` para Full-Art) com compensação de iluminação, rejeição de reflexo branco (`> 248`) e média aparada `75%`.
  - **OCR em linha única (`PSM.SINGLE_LINE`)** + whitelist numérica no rodapé (`0123456789/|`).
  - **Isolamento de match único (`selectPrimaryMatches`):** quando há vencedor forte, oculta o ruído em botão expansível e mostra card único com cotação ao vivo + botão **`Guardar direto no Fichário`**.
- **Rede Local & GitHub Pages HTTPS (`vite.config.ts`, `App.tsx`, `AuthGate.tsx`, `deploy-pages.yml`):**
  - Servidor em `0.0.0.0:5179` (`ABRIR_POKEFICHARIO.bat`, `LIBERAR_REDE_CELULAR.bat`).
  - Suporte `base: "./"` e roteamento `#/hash` automático em `*.github.io`.
  - Pacote sincronizado no clone GitHub Desktop oficial ([`Central_PokeFichario_TCG_GitHub/`](file:///c:/Users/Familia/Downloads/Projetos_Web_e_Sistemas/Central_PokeFichario_TCG/Central_PokeFichario_TCG_GitHub/Central_PokeFichario_TCG_GitHub)) com `AuthGate.tsx` opcional (`VITE_ACCESS_HASH` SHA-256 ou `Supabase Auth`).

### 3. Verificações Finais Registradas
- `npm run check` (`tsc --noEmit`): `0` erros.
- `npm test` (`vitest run`): `10/10` testes aprovados.
- `npm run build` (`vite build`): concluído em `3.24s`.
- Playwright E2E em Chromium headless (porta `5181`, incluindo upload da carta física **Skuntank `054/086`** `me04-054`): `0` console errors, `0` page errors, `100% arte` isolado no topo.

---

## [28/12/2026 — Fase 2] — Modo Turbo Offline (`IndexedDB` + Índice Visual Único + PWA)

### 1. Índice Visual Único Pré-Calculado no Build (`scripts/build_visual_index.py`)
- Catálogo completo **TCGdex PT + EN** varrido e vetorizado sem armazenar imagens (`288 bytes/carta`: `144B` janela padrão + `144B` janela Full-Art em YCbCr quantizado `16×12` Luma + `8×6` Chroma):
  - `22.216` cartas encontradas no catálogo -> **`22.208` cartas indexadas** (`11m12s`, `36 workers`).
  - Artefatos em `client/public/data/` (e copiados para `dist/data/`):
    - `pokemon-art-index.bin.gz` (**`5.165,2 KB`**)
    - `pokemon-art-meta.json.gz` (**`262,7 KB`**)
- Cache incremental do gerador protegido em `.gitignore` (`scripts/.index_cache/`).

### 2. Busca Instantânea `< 30 ms` no Navegador + Vibração + Offline PWA
- **`vision-math.ts` + `visual-index.ts`:** núcleo matemático compartilhado, descompressão via `DecompressionStream("gzip")`, persistência binária no **`IndexedDB` (`pokefichario-turbo-v1`)**, busca em duas passadas com LUT de 128 KB (`searchVisualIndex`) e recarga instantânea em visitas futuras (`Offline OK`).
- **`Scanner.tsx`:** badge `.turbo-pill` (`Modo Turbo: 22.208 cartas`), match visual direto **antes** de invocar Tesseract OCR (usando OCR apenas como desempate/fallback), vibração mobile `navigator.vibrate(45)` ao travar carta única (`>= 82%` sem ambiguidade) e fallback offline de metadados locais.
- **PWA (`manifest.webmanifest` + `sw.js`):** instalável no celular e cache de shell/assets em produção.

### 3. Verificações Pós-Implementação
- `npm run check` (`tsc --noEmit`): `0` erros.
- `npm test` (`vitest run`): **`11/11` testes aprovados** (incluindo round-trip lossless `packNibbleVector`/`unpackNibbleVector` em `pricing.test.ts`).
- `npm run build` (`vite build`): **`2.83s`**, copiando `dist/data/*.gz`, `dist/manifest.webmanifest` e `dist/sw.js`.
---

## [28/12/2026 — Fase 3] — Calibração Industrial c/ 12 Fotos Reais de Celular, Cartas Foil/Promo & Treinador (`12/12 EXACT`)

### 1. Causas Raízes Corrigidas a partir das 12 Fotos Reais de Celular
- **Enquadramento real em mão/joelho/margem cortada:** fotos reais de celular trazem `10%–25%` de fundo (mão, perna, outras cartas empilhadas ou borda esquerda cortada como na `Silvally`), o que deslocava a janela fixa `(0.09, 0.16, 0.82, 0.36)`. Criada a **Pirâmide Determinística Multi-Pose (`buildCardPoseWindows` + `samplePoseFromWorkRgba`)** avaliando `~60` poses da carta em um único buffer RGBA em memória (`< 50 ms`).
- **Brilho Holográfico Arco-Íris (`Silvally 070/084`, `Slowpoke MEP 086`) & Falsos Positivos Lisos:** `compareFingerprints` agora combina correlação estrutural de cosseno + modo anti-foil separando Luma (`82%`) de Chroma (`45%`), além de despriorizar cartas digitais exclusivas do app *Pokémon TCG Pocket* (`/tcgp/`).
- **1.493 Artes Promo/Recentes Recuperadas via TCGplayer CDN (`build_visual_index.py` + `tcg.ts`):** cartas cujo campo `image` vinha vazio no TCGdex (como **`Slowpoke MEP 086`** `mep-086`) agora recuperam automaticamente a arte oficial via `thirdParty.tcgplayer` (`706130`), elevando o índice visual para **`23.372` cartas com arte** (`pokemon-art-index.bin.gz` `5.404,7 KB` + `pokemon-art-meta.json.gz` `283,3 KB`, `IDB_KEY = pokemon_v2`) + `210` metadados extras (`100%` do catálogo buscável localmente offline via `searchLocalCatalog`).
- **Layout Treinador/Apoiador (`Philippe 079/086`) & Códigos Impressos (`CRI`, `PBL`, `MEP`):** `ocr.ts` agora lê a segunda faixa de cabeçalho dos Treinadores, filtra ruídos curtos (`"a rl ER)"`), extrai códigos de set (`CRI → me04`, `PBL → me05`, `MEP → mep`) e números promo sem barra (`086`), e `tcg.ts` evita `404` em `/pt/cards/` quando a carta é `en`-only.
- **Service Worker (`sw.js` `v3`):** estratégia *network-first* no HTML principal para atualizar imediatamente deploys novos no celular sem prender bundle antigo em cache.

### 2. Bateria de Validação Real (`12/12` Fotos de Celular + Suíte Completa)
- `npm run check` (`tsc --noEmit`): `0` erros.
- `npm test` (`vitest run`): **`13/13` testes unitários aprovados**.
- **Playwright Chromium Real nas 12 Fotos Físicas Enviadas:** **`12/12 PASSED (12/12 EXACT)`** (`Remoraid 016/086`, `Poltchageist 005/084`, `Delibird 018/086`, `Emolga 030/086`, `Beldum 059/086`, `Slowpoke MEP 086`, `Goomy 066/086`, `Silvally 070/084` foil, `Skuntank 054/086`, `Deoxys 031/086`, `Philippe 079/086` Treinador e `Octillery 017/086`), todas isoladas com preço em R$ e **`console_errors=0, page_errors=0`**.

---

## [28/12/2026 — Fase 4] — Modo Álbum de Figurinhas Pokémon & Guia de Pasta Física `3×3` (9 Bolsos)

### 1. Recursos Criados (`album.ts`, `Sets.tsx`, `Home.tsx`, `index.css`)
- **Meus Álbuns em Andamento (`/colecoes`):** destaca automaticamente no topo todas as coleções que já possuem pelo menos 1 figurinha salva (incluindo expansões oficiais PT-BR e Promos `MEP`/`SVP`), com barra de progresso ao vivo (`X/Y coladas`, `Faltam Z` e `%`).
- **Álbum Ilustrado (Colada × Espaço Faltando):**
  - Cartas já salvas pelo Scanner ou busca aparecem **100% coloridas** com borda iluminada e selo **`✓ Colada` (`1x`, `2x`...)**;
  - Cartas ainda faltantes aparecem na posição exata (`#001/086`..`#086/086` + secretas `>086`) como **marca-d'água P&B translúcida (`Falta`)**, com botão rápido **`+ Colar`** de 1 clique que acende a carta em cores imediatamente.
- **Guia de Pasta Física `3×3` (`Folhas 3×3 — 9 Bolsos`):** organiza a coleção em folhas reais de 9 bolsos (`Folha 1: #001 – #009`, `Folha 2: #010 – #018`...) e informa em cada carta **`Pág. X · Bolso Y`** (ex.: `#054` → `Pág. 6 · Bolso 9`).
- **Filtros & Utilitários:** abas `Álbum Completo`, `✨ Já tenho`, `🔍 Faltam`, `⭐ Secretas`, botão **`Copiar faltantes`** (checklist pronto para troca/loja), link direto da coleção em cada carta do `Meu Fichário` (`/colecoes?set=me04`), fallback automático de logos `PT → EN → Código` (`SetLogo`) e funcionamento offline via índice local.

### 2. Validação
- `tsc --noEmit`: `0` erros | `vitest run`: **`15/15` testes aprovados** | `vite build` verde.
- Playwright E2E Desktop (`1280×900`) + Mobile (`390×844`): escanear cartas reais → abrir álbum → `+ Colar` com 1 toque → filtros `Já tenho`/`Faltam` → `Folhas 3×3` (`14` folhas na *Caos Ascendente*) com **`console_errors=0, page_errors=0`**.
