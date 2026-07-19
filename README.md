# 🍲 Receitas da Casa

Um caderno de receitas digital com cara de cozinha anos 1950 — feito para o iPhone,
instalável na tela de início e funcionando **100% offline**. Sem cadastro, sem nuvem,
sem dependências: só HTML, CSS e JavaScript puros.

## O que ele faz

- ✍️ Criar e editar receitas com **salvamento automático** (nada de botão "salvar")
- 🔍 Buscar por nome ou ingrediente, filtrar por categoria
- 📷 Foto da receita (câmera ou galeria)
- 🍳 **Modo cozinhando**: letras grandes e a tela do iPhone não apaga
- ↕️ Reordenar os passos do preparo arrastando pela alça ☰
- ⭐ Favoritas aparecem primeiro na lista
- 💾 Backup: exportar e importar todas as receitas num arquivo JSON
- 🌙 Modo escuro automático (segue o ajuste do aparelho)

---

## (a) Como testar no computador

O app precisa ser servido por `http://` para o modo offline funcionar (o Service
Worker não roda abrindo o arquivo direto). Qualquer servidorzinho local resolve.

**Se você tem o Node.js instalado** (é o caso desta máquina):

```
cd receitas-da-casa
npx serve .
```

Abra o endereço que aparecer (algo como `http://localhost:3000`).

**Ou com Python:**

```
cd receitas-da-casa
python -m http.server 8000
```

Abra `http://localhost:8000`.

> Dica: dá para abrir o `index.html` com dois cliques também — tudo funciona,
> exceto o modo offline (que só existe quando o app é servido por http/https).

---

## (b) Como publicar de graça (passo a passo para leigo)

### Opção 1 — GitHub Pages (recomendada)

1. Crie uma conta gratuita em [github.com](https://github.com), se ainda não tiver.
2. Clique no **+** no canto superior direito → **New repository**.
   Dê o nome `receitas-da-casa`, deixe **Public** e clique em **Create repository**.
3. Na página do repositório novo, clique em **uploading an existing file**.
4. Arraste **todos** os arquivos desta pasta (incluindo a pasta `icons`) para a
   página e clique em **Commit changes**.
5. Vá em **Settings** (aba do repositório) → **Pages** (menu lateral).
6. Em "Branch", escolha `main` e pasta `/ (root)`, depois **Save**.
7. Espere 1–2 minutos. O endereço do seu app aparece ali mesmo:
   `https://SEU-USUARIO.github.io/receitas-da-casa/`

Pronto — esse é o link que você vai abrir no iPhone.

### Opção 2 — Vercel

1. Crie uma conta gratuita em [vercel.com](https://vercel.com) (pode entrar com a conta do GitHub).
2. Na tela inicial, clique em **Add New… → Project**.
3. Importe o repositório `receitas-da-casa` criado no GitHub
   (ou use **Deploy** arrastando a pasta, se aparecer a opção).
4. Não mude nenhuma configuração — é um site estático. Clique em **Deploy**.
5. Ao final, a Vercel mostra o endereço público do app (algo como
   `https://receitas-da-casa.vercel.app`).

---

## (c) Como instalar no iPhone

1. Abra o endereço do app no **Safari** (tem que ser o Safari).
2. Toque no botão de **Compartilhar** (o quadradinho com a seta para cima, no meio da barra inferior).
3. Role a lista e toque em **Adicionar à Tela de Início**.
4. Confirme o nome ("Receitas") e toque em **Adicionar**.

O ícone da panelinha aparece na tela de início e o app abre em tela cheia, como
um app de verdade. Depois da primeira visita, **funciona sem internet**.

---

## (d) ⚠️ Aviso importante sobre backup

As receitas ficam guardadas **somente no seu iPhone** (no armazenamento local do
navegador). Isso significa:

- Se você **remover o app** da tela de início ou limpar os dados do Safari,
  o iOS pode **apagar todas as receitas**.
- O iOS também pode limpar dados de sites que ficam **muito tempo sem uso**.
- Trocou de iPhone? As receitas **não migram sozinhas**.

Por isso: de tempos em tempos, abra **Backup e restauração** (no rodapé da lista)
e toque em **Baixar arquivo de backup**. Guarde o arquivo `.json` no iCloud Drive,
no e-mail ou onde preferir. Para restaurar (no mesmo aparelho ou em outro), use
**Importar receitas** e escolha esse arquivo — fotos incluídas.

---

## Estrutura dos arquivos

```
receitas-da-casa/
├── index.html      ← página única do app (SPA)
├── app.js          ← telas, navegação, salvamento automático
├── db.js           ← camada simples sobre o IndexedDB
├── styles.css      ← tema retrô anos 50 (claro e escuro)
├── sw.js           ← Service Worker (modo offline)
├── manifest.json   ← manifesto da PWA
└── icons/          ← ícones em PNG (iOS/Android) e SVG (favicon)
```

Para publicar uma atualização do app: troque o número de `VERSAO_CACHE` no topo
do `sw.js` (ex.: `v1` → `v2`) antes de subir os arquivos — é isso que faz os
iPhones baixarem a versão nova.
