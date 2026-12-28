# Guia de Senha & Autenticação no GitHub Pages

O **PokéFichário Pro** já vem equipado com `AuthGate.tsx` e suporte automático no workflow `.github/workflows/deploy-pages.yml` usando **GitHub Actions Secrets** (assim nenhuma senha fica exposta nos arquivos do repositório!).

---

## Opção A — Senha / PIN Familiar (Rápida, sem backend)

Trava a abertura do app no navegador pedindo a senha configurada. A senha nunca vai para o repositório: o site compara apenas o hash `SHA-256` em `VITE_ACCESS_HASH`.

> ⚠️ **Importante:** Como o GitHub Pages hospeda arquivos estáticos no navegador, uma trava em cliente impede acesso casual de quem abre o link, mas quem inspecionar o código-fonte do site estático vê que é uma validação local. Para autenticação impenetrável por servidor + sincronia entre PC e celular, use a **Opção B (Supabase Auth)**.

### Passos (2 minutos):
1. No PowerShell deste PC, gere o hash SHA-256 da senha escolhida (troque `SUA_SENHA_AQUI`):
   ```powershell
   $bytes = [Text.Encoding]::UTF8.GetBytes("SUA_SENHA_AQUI")
   ([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($bytes)) -replace "-","").ToLower()
   ```
2. Copie o código hexadecimal gerado (`64` caracteres).
3. No seu repositório do GitHub, vá em **`Settings` → `Secrets and variables` → `Actions` → `New repository secret`**:
   - **Name:** `VITE_ACCESS_HASH`
   - **Secret:** cole o hash gerado.
4. Na aba **Actions**, clique em **`Re-run all jobs`** no workflow **`Publicar PokéFichário Pro no GitHub Pages`**. Pronto — ao abrir o link, aparecerá a tela de senha!

---

## Opção B — Login Real com E-mail e Senha (Supabase Auth Gratuito)

Se quiser contas reais bloqueadas por servidor:
1. Crie um projeto gratuito no Supabase (`supabase.com`) e cadastre seu e-mail/senha em **Authentication → Users**.
2. Em **`Settings` → `Secrets and variables` → `Actions`** do GitHub, adicione:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Rode novamente o workflow **Actions** — a tela de login muda automaticamente para **Login Supabase Auth (E-mail + Senha)**.
