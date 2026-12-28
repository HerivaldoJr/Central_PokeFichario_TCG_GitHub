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
  - Pacote enxuto exportado para [`Central_PokeFichario_TCG_GitHub/`](file:///c:/Users/Familia/Downloads/Projetos_Web_e_Sistemas/Central_PokeFichario_TCG_GitHub) com `AuthGate.tsx` opcional (`VITE_ACCESS_HASH` SHA-256 ou `Supabase Auth`).

### 3. Verificações Finais Registradas
- `npm run check` (`tsc --noEmit`): `0` erros.
- `npm test` (`vitest run`): `10/10` testes aprovados.
- `npm run build` (`vite build`): concluído em `3.24s`.
- Playwright E2E em Chromium headless (porta `5181`, incluindo upload da carta física **Skuntank `054/086`** `me04-054`): `0` console errors, `0` page errors, `100% arte` isolado no topo.
