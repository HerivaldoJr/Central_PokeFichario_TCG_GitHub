# Subir o PokéFichário Pro no GitHub Pages (HTTPS para Celular + Câmera ao Vivo)

Como o projeto funciona **100% no navegador** (sem banco externo nem backend obrigatório), ao subir no **GitHub Pages** ele ganha um link **HTTPS gratuito** (`https://<seu-usuario>.github.io/<nome-do-repo>/`), permitindo:
- Abrir no celular da sua filha tanto no **Wi-Fi quanto no 4G/5G** (sem precisar do PC ligado e sem bloqueio de roteador/firewall).
- Usar **`Abrir câmera`** (câmera ao vivo) direto no navegador do celular, além de **`Enviar foto`**.

> ⚠️ Nota técnica verificada neste PC: o executável `C:\Program Files\Git\cmd\git.exe` instalado localmente retornou erro de executável inválido no Windows e o `gh` CLI não está instalado — por isso deixamos esta pasta **100% pronta e enxuta** (~30 arquivos, **sem `node_modules`**) para você enviar pelo próprio navegador do GitHub ou após reinstalar o Git for Windows.

---

## Opção 1 — Subir direto pelo navegador (Mais rápida, 2 minutos)

1. Acesse [https://github.com/new](https://github.com/new) e crie um repositório **Público** (ex.: `pokefichario-pro`).
2. Na tela do repositório vazio, clique em **`uploading an existing file`**.
3. Abra a pasta **`Central_PokeFichario_TCG_GitHub`**, selecione tudo (`Ctrl + A`) — **garanta que a pasta oculta `.github` também foi selecionada** (ou ative "Itens ocultos" no Explorer do Windows) — e arraste para o GitHub.
4. Clique em **`Commit changes`** (na branch `main`).
5. No repositório do GitHub, vá em **`Settings` → `Pages`**:
   - Em **Build and deployment → Source**, mude de *Deploy from a branch* para **`GitHub Actions`**.
6. Em ~1 minuto a aba **Actions** concluirá o build (`tsc` + `vitest` + `vite build`) e exibirá o seu link HTTPS pronto para enviar no WhatsApp da sua filha!

---

## Opção 2 — Via terminal (`git push`), caso tenha Git funcionando

Se você estiver em outro terminal ou após reinstalar o [Git for Windows](https://git-scm.com/downloads/win):

```bash
cd Central_PokeFichario_TCG_GitHub
git init -b main
git add .
git commit -m "feat: PokeFichario Pro pronto para GitHub Pages"
git remote add origin https://github.com/<SEU-USUARIO>/<SEU-REPO>.git
git push -u origin main
```

Depois ative **`Settings` → `Pages` → `GitHub Actions`**.
