# PokéFichário Pro (`Central_PokeFichario_TCG`)

Fichário Multi-TCG, Explorador de Coleções Oficiais e Scanner Visual Local (100% privado no navegador, sem conta ou banco externo obrigatório).

## Correções e melhorias sobre o protótipo `PokeFichario.zip`

1. **Bug crítico PT-BR corrigido (`tcg.ts`)**: O protótipo original consultava `/v2/pt-br/cards` na API TCGdex (que retorna `404 Not Found`), exibindo falso aviso de queda. Agora consulta `/v2/pt/cards` (português oficial do Brasil na TCGdex) em paralelo com `/v2/en/cards` e converte sets promo (`SWSH001`, `SVP`, `MEP`, etc.).
2. **Scanner OCR multi-zona + Fingerprint Visual (`ocr.ts` + `vision.ts`)**:
   - Recorta separadamente o cabeçalho (nome, removendo `ESTÁGIO 1` / `BÁSICO` / `PS 110`) e o rodapé (`054/086`).
   - Gera uma assinatura perceptual da ilustração (YCbCr com média aparada 75% anti-reflexo) e ranqueia automaticamente os candidatos reais do catálogo com selo `Nº + Total batem` e `% arte`.
3. **Motor Multi-TCG (`Search.tsx`)**: Busca unificada para **Pokémon**, **One Piece** (`optcgapi.com`), **Magic** (`api.scryfall.com`) e **Disney Lorcana** (`api.lorcast.com`).
4. **Explorador de Expansões (`/colecoes` — `Sets.tsx`)**: Navegação direta pelos sets oficiais da TCGdex em PT-BR + EN com filtro por nome/sigla.
5. **Dual-Market Pricing + Estantes (`pricing.ts` + `Home.tsx`)**:
   - Seletor global **Cardmarket (€)** vs **TCGplayer (US$)** convertido em tempo real via **AwesomeAPI (`EUR/USD/JPY → BRL`)** com fallback offline.
   - Indicador de tendência **7d vs 30d** e sugestão de preço de venda arredondada em R$ 0,50.
   - 3 estantes no fichário (`Meu Fichário`, `Wishlist`, `Venda / Troca`), condição (`NM`, `M`, `LP`, `MP`, `HP`, `DMG`, `Graduada`) e exportação **CSV (Excel PT-BR)** + **Backup JSON** compatível com o esquema `pokefichario.collection.v1`.
6. **Zero dependências mortas**: Removidos arquivos legados de MySQL, S3, Manus debug collector e Express; inicialização instantânea na porta `127.0.0.1:5179`.

## Como rodar (PC e Celular no Wi-Fi)

- Clique duas vezes em `ABRIR_POKEFICHARIO.bat`, **ou** no terminal:
  ```bash
  cd Central_PokeFichario_TCG
  npm install
  npm run dev
  ```
- No computador: `http://127.0.0.1:5179`
- No celular (mesmo Wi-Fi / rede local): abra `http://<IP-DO-PC>:5179` exibido no terminal (ex.: `http://192.168.1.22:5179`).
  - **Dica do Scanner no celular:** em conexões `http://`, o botão **Enviar foto** abre a câmera nativa do celular diretamente para escanear cartas sem precisar de certificado HTTPS.
  - **Se o celular não carregar (Firewall do Windows / Rede Pública):** execute uma vez no PowerShell (como Administrador):
    ```powershell
    New-NetFirewallRule -DisplayName "PokeFichario_5179" -Direction Inbound -Protocol TCP -LocalPort 5179 -Action Allow -Profile Any
    ```

## Verificação técnica

- `npm run check` (`tsc --noEmit`)
- `npm test` (`vitest run`)
- `npm run build` (`vite build`)
