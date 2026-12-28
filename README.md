# PokéFichário Pro (`Central_PokeFichario_TCG`)

Fichário Multi-TCG, Explorador de Coleções Oficiais e Scanner Visual Local com **Auto-Captura** (100% privado no navegador, sem conta ou banco externo obrigatório).

## Correções e recursos implementados

1. **Catálogo TCGdex PT-BR corrigido (`tcg.ts`)**: Consulta `/v2/pt/cards` (em vez da rota 404 `/pt-br/`) em paralelo com `/v2/en/cards`, remove `localId=eq:` quebrado na v2, rastreia sets com tradução (`ptSetIds`) e converte promos (`SWSH001`, `SVP`, `MEP`, etc.).
2. **Scanner Auto-Captura + OCR & Visão 4-Zonas (`ocr.ts` + `vision.ts` + `Scanner.tsx`)**:
   - **Auto-Captura ON:** analisa nitidez, contraste e estabilidade em tempo real para capturar e identificar automaticamente sem apertar botão.
   - Recorta margens uniformes (`trimCardMargins`), lê título em linha única (`PSM.SINGLE_LINE`) e rodapé restrito a dígitos (`0123456789/|`).
   - Gera **4 assinaturas visuais YCbCr** (`std`, `tight`, `wide`, `full` para Full-Art) com compensação de iluminação e rejeição de reflexo branco (`> 248`), isolando automaticamente o match vencedor (`selectPrimaryMatches`) com botão de expansão para o restante.
3. **Motor Multi-TCG & Expansões (`Search.tsx` + `Sets.tsx`)**: Busca unificada para **Pokémon** (TCGdex), **One Piece** (`optcgapi.com`), **Magic** (`api.scryfall.com`) e **Disney Lorcana** (`api.lorcast.com`), além do navegador oficial `/colecoes`.
4. **Dual-Market Pricing + Estantes (`pricing.ts` + `Home.tsx`)**:
   - Seletor **Cardmarket (€)** vs **TCGplayer (US$)** convertido via **AwesomeAPI (`EUR/USD/JPY → BRL`)** com fallback offline, tendência `7d vs 30d` e sugestão de venda/troca com arredondamento de `R$ 0,50`.
   - 3 estantes (`Meu Fichário`, `Wishlist`, `Venda / Troca` com preço pedido editável), condição (`NM`..`Graduada`), **Copiar lista**, **CSV (Excel PT-BR)** e **Backup JSON** (`schemaVersion: 1`).
5. **Acesso Móvel, GitHub Pages & Autenticação Opcional (`AuthGate.tsx`)**:
   - Build relativo (`base: "./"`), roteamento `#/hash` automático em `*.github.io` e workflow `.github/workflows/deploy-pages.yml`.
   - Trava opcional via Secrets do GitHub (`VITE_ACCESS_HASH` SHA-256 ou `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`). Consulte [`SUBIR_PARA_GITHUB.md`](./SUBIR_PARA_GITHUB.md), [`GUIA_SENHA_GITHUB.md`](./GUIA_SENHA_GITHUB.md) e [`DIARIO_DE_BORDO.md`](./DIARIO_DE_BORDO.md).

## Como rodar localmente (PC e Wi-Fi)

- Clique duas vezes em `ABRIR_POKEFICHARIO.bat`, **ou** no terminal:
  ```bash
  cd Central_PokeFichario_TCG
  npm install
  npm run dev
  ```
- No computador: `http://127.0.0.1:5179`
- No celular (mesmo Wi-Fi): abra `http://<IP-DO-PC>:5179` (caso o Firewall bloqueie na rede Pública, rode `LIBERAR_REDE_CELULAR.bat` como Administrador).

## Verificação técnica

- `npm run check` (`tsc --noEmit`)
- `npm test` (`vitest run`)
- `npm run build` (`vite build`)
