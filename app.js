/*
 * app.js — Receitas da Casa
 * SPA em JavaScript puro. Navegação por hash (#/, #/editar/:id, #/receita/:id,
 * #/backup), o que faz o botão voltar do iPhone/navegador funcionar de graça
 * via History API. Todo conteúdo do usuário entra no DOM por textContent
 * (nunca innerHTML), então não há risco de injeção.
 */
'use strict';

/* ============================== Utilidades ============================== */

const CATEGORIAS = ['Doces', 'Salgados', 'Massas', 'Carnes', 'Sopas', 'Bebidas', 'Outros'];
const EMOJI_CATEGORIA = {
  Doces: '🍰', Salgados: '🥧', Massas: '🍝', Carnes: '🍖',
  Sopas: '🍲', Bebidas: '🥤', Outros: '🍴',
};

const app = document.getElementById('app');

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  // Fallback para Safari antigo
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/**
 * Cria um elemento DOM: h('button', { class: 'x', onclick: fn }, 'texto', filho...)
 * Strings viram nós de texto — por isso conteúdo do usuário é sempre seguro.
 */
function h(tag, props = {}, ...filhos) {
  const elemento = document.createElement(tag);
  for (const [chave, valor] of Object.entries(props)) {
    if (valor == null) continue;
    if (chave.startsWith('on')) elemento[chave] = valor;
    else if (chave === 'class') elemento.className = valor;
    else if (chave === 'value') elemento.value = valor;
    else elemento.setAttribute(chave, valor);
  }
  for (const filho of filhos.flat()) {
    if (filho == null) continue;
    elemento.append(filho instanceof Node ? filho : document.createTextNode(filho));
  }
  return elemento;
}

function debounce(fn, ms) {
  let timer = null;
  const adiada = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; fn(...args); }, ms);
  };
  adiada.pendente = () => timer !== null;
  adiada.agora = (...args) => { clearTimeout(timer); timer = null; fn(...args); };
  return adiada;
}

let timerToast = null;
function toast(mensagem) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const caixa = h('div', { class: 'toast', role: 'status' }, mensagem);
  document.body.append(caixa);
  requestAnimationFrame(() => caixa.classList.add('visivel'));
  clearTimeout(timerToast);
  timerToast = setTimeout(() => {
    caixa.classList.remove('visivel');
    setTimeout(() => caixa.remove(), 300);
  }, 2600);
}

/* Ilustração padrão (a mesma panela do ícone) para receitas sem foto */
function ilustracaoPanela() {
  const caixa = h('div', { class: 'cartao-foto', 'aria-hidden': 'true' });
  caixa.innerHTML = `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="50" cy="79" rx="30" ry="4" fill="#F2C879"/>
      <ellipse cx="20" cy="55" rx="5" ry="3" fill="#C94F4F"/>
      <ellipse cx="80" cy="55" rx="5" ry="3" fill="#C94F4F"/>
      <rect x="27" y="48" width="46" height="30" rx="6" fill="#C94F4F"/>
      <path d="M 25 45 A 25 12 0 0 1 75 45 Z" fill="#7FB09A"/>
      <rect x="22" y="43.5" width="56" height="5.5" rx="2.2" fill="#C94F4F"/>
      <circle cx="50" cy="30" r="4.5" fill="#5B4636"/>
    </svg>`;
  return caixa;
}

/* URLs de objeto para as fotos (blobs), com cache e revogação */
const urlsFotos = new Map(); // id da receita → objectURL

function urlFoto(receita) {
  if (!receita.foto) return null;
  if (!urlsFotos.has(receita.id)) {
    urlsFotos.set(receita.id, URL.createObjectURL(receita.foto));
  }
  return urlsFotos.get(receita.id);
}

function esquecerFoto(id) {
  const url = urlsFotos.get(id);
  if (url) {
    URL.revokeObjectURL(url);
    urlsFotos.delete(id);
  }
}

/**
 * Reduz a foto para no máx. 1280px (JPEG) antes de guardar — fotos de iPhone
 * têm vários MB e deixariam a lista lenta. Se algo falhar, usa o arquivo original.
 */
function redimensionarFoto(arquivo) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(arquivo);
    const imagem = new Image();
    imagem.onload = () => {
      URL.revokeObjectURL(url);
      const LADO_MAXIMO = 1280;
      const escala = Math.min(1, LADO_MAXIMO / Math.max(imagem.width, imagem.height));
      const tela = document.createElement('canvas');
      tela.width = Math.round(imagem.width * escala);
      tela.height = Math.round(imagem.height * escala);
      tela.getContext('2d').drawImage(imagem, 0, 0, tela.width, tela.height);
      tela.toBlob((blob) => resolve(blob || arquivo), 'image/jpeg', 0.82);
    };
    imagem.onerror = () => { URL.revokeObjectURL(url); resolve(arquivo); };
    imagem.src = url;
  });
}

function novaReceita(id) {
  const agora = new Date().toISOString();
  return {
    id,
    titulo: '',
    categoria: 'Outros',
    porcoes: null,
    tempoPreparoMinutos: null,
    ingredientes: [],   // [{ nome, quantidade }]
    passos: [],         // [string]
    observacoes: '',
    foto: null,         // Blob
    favorita: false,
    dataCriacao: agora,
    dataUltimaEdicao: agora,
  };
}

function receitaVazia(r) {
  return !r.titulo.trim()
    && r.ingredientes.every((i) => !i.nome.trim() && !i.quantidade.trim())
    && r.passos.every((p) => !p.trim())
    && !r.observacoes.trim()
    && !r.foto;
}

/* ============================== Roteador ============================== */

let limparTelaAtual = null; // função de limpeza da tela em exibição

function navegar(hash) { location.hash = hash; }

async function rotear() {
  if (typeof limparTelaAtual === 'function') {
    const limpar = limparTelaAtual;
    limparTelaAtual = null;
    await limpar();
  }
  window.scrollTo(0, 0);

  const hash = location.hash || '#/';
  const partes = hash.replace(/^#\//, '').split('/');

  if (partes[0] === 'editar' && partes[1]) await telaEditor(partes[1]);
  else if (partes[0] === 'receita' && partes[1]) await telaReceita(partes[1]);
  else if (partes[0] === 'backup') await telaBackup();
  else await telaLista();
}

window.addEventListener('hashchange', rotear);

/* ============================== Tela: Lista ============================== */

// O filtro sobrevive à navegação (voltar da receita mantém a busca).
const filtro = { texto: '', categoria: 'Todas' };

async function telaLista() {
  const receitas = (await DB.listar()).sort((a, b) => {
    if (a.favorita !== b.favorita) return a.favorita ? -1 : 1;
    return (b.dataUltimaEdicao || '').localeCompare(a.dataUltimaEdicao || '');
  });

  const grade = h('div', { class: 'grade' });

  const campoBusca = h('input', {
    class: 'busca',
    type: 'search',
    placeholder: 'Buscar receita ou ingrediente…',
    value: filtro.texto,
    'aria-label': 'Buscar receitas',
    oninput: (e) => { filtro.texto = e.target.value; atualizarCards(); },
  });

  const chips = h('div', { class: 'chips', role: 'tablist' },
    ['Todas', ...CATEGORIAS].map((cat) =>
      h('button', {
        class: 'chip' + (filtro.categoria === cat ? ' ativo' : ''),
        onclick: (e) => {
          filtro.categoria = cat;
          chips.querySelectorAll('.chip').forEach((c) => c.classList.remove('ativo'));
          e.currentTarget.classList.add('ativo');
          atualizarCards();
        },
      }, cat === 'Todas' ? 'Todas' : `${EMOJI_CATEGORIA[cat]} ${cat}`)
    )
  );

  function atualizarCards() {
    const texto = filtro.texto.trim().toLowerCase();
    const visiveis = receitas.filter((r) => {
      if (filtro.categoria !== 'Todas' && r.categoria !== filtro.categoria) return false;
      if (!texto) return true;
      const alvo = [r.titulo, r.observacoes, ...r.ingredientes.map((i) => i.nome)]
        .join(' ').toLowerCase();
      return alvo.includes(texto);
    });

    grade.replaceChildren(...visiveis.map(cardReceita));

    if (visiveis.length === 0) {
      const vazio = h('div', { class: 'vazio' });
      if (receitas.length === 0) {
        vazio.append(ilustracaoPanela().firstElementChild || '');
        vazio.append(
          h('p', {}, 'Seu caderno de receitas ainda está em branco.'),
          h('p', {}, 'Toque em “+ Nova Receita” para começar!'),
        );
      } else {
        vazio.append(h('p', {}, 'Nenhuma receita encontrada com esse filtro.'));
      }
      grade.append(vazio);
    }
  }

  function cardReceita(r) {
    const url = urlFoto(r);
    const foto = url
      ? h('img', { class: 'cartao-foto', src: url, alt: '' })
      : ilustracaoPanela();

    const meta = [
      `${EMOJI_CATEGORIA[r.categoria] || '🍴'} ${r.categoria}`,
      r.tempoPreparoMinutos ? `⏱ ${r.tempoPreparoMinutos} min` : null,
      r.porcoes ? `${r.porcoes} porções` : null,
    ].filter(Boolean).join(' · ');

    return h('button', {
      class: 'cartao',
      onclick: () => navegar(`#/receita/${r.id}`),
    },
      foto,
      h('div', { class: 'cartao-info' },
        h('h3', { class: 'cartao-titulo' }, r.titulo.trim() || '(Sem título)'),
        h('div', { class: 'cartao-meta' }, meta),
      ),
      r.favorita ? h('span', { class: 'estrela', 'aria-label': 'Favorita' }, '★') : null,
    );
  }

  app.replaceChildren(
    h('header', { class: 'topo' },
      h('h1', {}, 'Receitas da Casa'),
      h('p', { class: 'lema' }, '~ o caderno de receitas da família ~'),
      campoBusca,
      chips,
      h('div', { class: 'fita-xadrez', 'aria-hidden': 'true' }),
    ),
    grade,
    h('footer', { class: 'rodape' },
      h('p', {}, `${receitas.length} receita${receitas.length === 1 ? '' : 's'} guardada${receitas.length === 1 ? '' : 's'}`),
      h('button', { onclick: () => navegar('#/backup') }, 'Backup e restauração'),
    ),
    h('button', {
      class: 'fab',
      onclick: () => navegar(`#/editar/${uuid()}`),
      'aria-label': 'Criar nova receita',
    }, '+ Nova Receita'),
  );

  atualizarCards();
}

/* ============================== Tela: Editor ============================== */

async function telaEditor(id) {
  let receita = await DB.obter(id);
  const criandoAgora = !receita;
  if (criandoAgora) receita = novaReceita(id);
  let jaPersistida = !criandoAgora;
  let excluida = false;

  /* --- salvamento automático: qualquer mudança persiste em ~400ms --- */
  const avisoSalvo = h('div', { class: 'aviso-salvo' }, '✓ Salvo');
  let timerAviso = null;

  async function persistir() {
    if (excluida) return; // nunca ressuscitar uma receita já excluída
    receita.dataUltimaEdicao = new Date().toISOString();
    await DB.salvar(receita);
    jaPersistida = true;
    avisoSalvo.classList.add('visivel');
    clearTimeout(timerAviso);
    timerAviso = setTimeout(() => avisoSalvo.classList.remove('visivel'), 1200);
  }

  const salvar = debounce(persistir, 400);

  // Se o app for para segundo plano com edição pendente, grava na hora.
  const aoEsconder = () => { if (salvar.pendente()) salvar.agora(); };
  document.addEventListener('visibilitychange', aoEsconder);
  window.addEventListener('pagehide', aoEsconder);

  limparTelaAtual = async () => {
    document.removeEventListener('visibilitychange', aoEsconder);
    window.removeEventListener('pagehide', aoEsconder);
    if (salvar.pendente()) await persistir();
    // Receita aberta e abandonada em branco não deixa lixo para trás.
    if (!excluida && jaPersistida && receitaVazia(receita)) {
      await DB.remover(receita.id);
      esquecerFoto(receita.id);
    }
  };

  /* --- campos principais --- */
  const campoTitulo = h('input', {
    type: 'text', id: 'titulo', value: receita.titulo,
    placeholder: 'Bolo de fubá da vó…', autocomplete: 'off',
    oninput: (e) => { receita.titulo = e.target.value; salvar(); },
  });

  const campoCategoria = h('select', {
    id: 'categoria',
    onchange: (e) => { receita.categoria = e.target.value; salvar(); },
  }, CATEGORIAS.map((c) => {
    const opcao = h('option', { value: c }, `${EMOJI_CATEGORIA[c]} ${c}`);
    if (c === receita.categoria) opcao.selected = true;
    return opcao;
  }));

  const campoPorcoes = h('input', {
    type: 'number', id: 'porcoes', inputmode: 'numeric', min: '1',
    value: receita.porcoes ?? '', placeholder: '4',
    oninput: (e) => {
      receita.porcoes = e.target.value ? Number(e.target.value) : null;
      salvar();
    },
  });

  const campoTempo = h('input', {
    type: 'number', id: 'tempo', inputmode: 'numeric', min: '1',
    value: receita.tempoPreparoMinutos ?? '', placeholder: '45',
    oninput: (e) => {
      receita.tempoPreparoMinutos = e.target.value ? Number(e.target.value) : null;
      salvar();
    },
  });

  /* --- foto --- */
  const areaFoto = h('div', {});

  const entradaFoto = h('input', {
    type: 'file', accept: 'image/*', class: 'sr-only', id: 'entrada-foto',
    onchange: async (e) => {
      const arquivo = e.target.files[0];
      if (!arquivo) return;
      receita.foto = await redimensionarFoto(arquivo);
      esquecerFoto(receita.id);
      salvar.agora();
      montarAreaFoto();
    },
  });

  function montarAreaFoto() {
    areaFoto.replaceChildren();
    if (receita.foto) {
      areaFoto.append(
        h('img', { class: 'foto-preview', src: urlFoto(receita), alt: 'Foto da receita' }),
        h('button', {
          class: 'botao-icone', style: 'width:100%',
          onclick: () => {
            receita.foto = null;
            esquecerFoto(receita.id);
            salvar.agora();
            montarAreaFoto();
          },
        }, '✕ Remover foto'),
      );
    } else {
      areaFoto.append(
        h('button', {
          class: 'botao-adicionar',
          onclick: () => entradaFoto.click(),
        }, '📷 Adicionar foto (câmera ou galeria)'),
      );
    }
    areaFoto.append(entradaFoto);
  }
  montarAreaFoto();

  /* --- ingredientes: uma linha por vez, sem formulário denso --- */
  const listaIngredientes = h('ul', { class: 'lista-editor' });

  function linhaIngrediente(ingrediente) {
    const nome = h('input', {
      type: 'text', class: 'nome-ingrediente', value: ingrediente.nome,
      placeholder: 'Farinha de trigo', 'aria-label': 'Ingrediente',
      oninput: (e) => { ingrediente.nome = e.target.value; salvar(); },
    });
    const quantidade = h('input', {
      type: 'text', class: 'qtd-ingrediente', value: ingrediente.quantidade,
      placeholder: '2 xícaras', 'aria-label': 'Quantidade',
      oninput: (e) => { ingrediente.quantidade = e.target.value; salvar(); },
      // Enter na quantidade já abre o próximo ingrediente: ditado sem parar.
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); adicionarIngrediente(); } },
    });
    const item = h('li', {},
      nome,
      quantidade,
      h('button', {
        class: 'remover-item', 'aria-label': 'Remover ingrediente',
        onclick: () => {
          receita.ingredientes = receita.ingredientes.filter((i) => i !== ingrediente);
          item.remove();
          salvar();
        },
      }, '✕'),
    );
    return item;
  }

  function adicionarIngrediente() {
    const ingrediente = { nome: '', quantidade: '' };
    receita.ingredientes.push(ingrediente);
    const linha = linhaIngrediente(ingrediente);
    listaIngredientes.append(linha);
    linha.querySelector('.nome-ingrediente').focus();
  }

  receita.ingredientes.forEach((i) => listaIngredientes.append(linhaIngrediente(i)));

  /* --- passos: textarea com altura automática + arrastar para reordenar --- */
  const listaPassos = h('ul', { class: 'lista-editor' });

  function autoAltura(area) {
    area.style.height = 'auto';
    area.style.height = `${area.scrollHeight}px`;
  }

  function renumerarPassos() {
    listaPassos.querySelectorAll('.numero-passo').forEach((numero, indice) => {
      numero.textContent = String(indice + 1);
    });
  }

  // Lê a ordem atual do DOM e regrava o array de passos.
  function sincronizarPassos() {
    receita.passos = [...listaPassos.querySelectorAll('textarea')].map((a) => a.value);
    renumerarPassos();
    salvar();
  }

  function linhaPasso(texto) {
    const area = h('textarea', {
      rows: '1', placeholder: 'Misture tudo e leve ao forno…', 'aria-label': 'Passo do preparo',
      oninput: (e) => { autoAltura(e.target); sincronizarPassos(); },
    });
    area.value = texto;
    const item = h('li', {},
      h('span', { class: 'numero-passo', 'aria-hidden': 'true' }, '·'),
      area,
      h('button', { class: 'alca', 'aria-label': 'Arrastar para reordenar' }, '☰'),
      h('button', {
        class: 'remover-item', 'aria-label': 'Remover passo',
        onclick: () => { item.remove(); sincronizarPassos(); },
      }, '✕'),
    );
    requestAnimationFrame(() => autoAltura(area));
    return item;
  }

  function adicionarPasso() {
    const linha = linhaPasso('');
    listaPassos.append(linha);
    renumerarPassos();
    receita.passos.push('');
    linha.querySelector('textarea').focus();
  }

  receita.passos.forEach((p) => listaPassos.append(linhaPasso(p)));
  renumerarPassos();

  habilitarArraste(listaPassos, sincronizarPassos);

  /* --- observações --- */
  const campoObservacoes = h('textarea', {
    id: 'observacoes', rows: '3',
    placeholder: 'Segredinhos, substituições, história da receita…',
    oninput: (e) => { autoAltura(e.target); receita.observacoes = e.target.value; salvar(); },
  });
  campoObservacoes.value = receita.observacoes;

  /* --- montagem da tela --- */
  app.replaceChildren(
    h('nav', { class: 'barra' },
      h('button', { class: 'botao-icone', onclick: () => history.back(), 'aria-label': 'Voltar' }, '‹ Voltar'),
      h('h2', {}, criandoAgora ? 'Nova receita' : 'Editar receita'),
      h('button', {
        class: 'botao-icone',
        'aria-label': receita.favorita ? 'Desmarcar favorita' : 'Marcar como favorita',
        onclick: (e) => {
          receita.favorita = !receita.favorita;
          e.currentTarget.textContent = receita.favorita ? '★' : '☆';
          salvar();
        },
      }, receita.favorita ? '★' : '☆'),
    ),

    h('div', { class: 'campo' }, h('label', { for: 'titulo' }, 'Nome da receita'), campoTitulo),
    h('div', { class: 'campo' }, h('label', { for: 'categoria' }, 'Categoria'), campoCategoria),
    h('div', { class: 'linha-dupla' },
      h('div', { class: 'campo' }, h('label', { for: 'porcoes' }, 'Porções'), campoPorcoes),
      h('div', { class: 'campo' }, h('label', { for: 'tempo' }, 'Tempo (min)'), campoTempo),
    ),

    h('h3', { class: 'titulo-secao' }, 'Foto'),
    areaFoto,

    h('h3', { class: 'titulo-secao' }, 'Ingredientes'),
    listaIngredientes,
    h('button', { class: 'botao-adicionar', onclick: adicionarIngrediente }, '+ Ingrediente'),

    h('h3', { class: 'titulo-secao' }, 'Modo de preparo'),
    listaPassos,
    h('button', { class: 'botao-adicionar', onclick: adicionarPasso }, '+ Passo'),

    h('h3', { class: 'titulo-secao' }, 'Observações'),
    h('div', { class: 'campo' }, campoObservacoes),

    h('button', {
      class: 'botao-principal',
      style: 'margin-top:26px',
      onclick: () => navegar(`#/receita/${receita.id}`),
    }, 'Ver receita pronta'),

    h('button', {
      class: 'botao-perigo',
      onclick: async () => {
        if (!confirm('Excluir esta receita de vez? Não dá para desfazer.')) return;
        excluida = true;
        await DB.remover(receita.id);
        esquecerFoto(receita.id);
        toast('Receita excluída.');
        navegar('#/');
      },
    }, 'Excluir receita'),

    avisoSalvo,
  );

  requestAnimationFrame(() => autoAltura(campoObservacoes));
}

/**
 * Reordenação por arrasto (pointer events) na alça ☰ de cada item.
 * Enquanto arrasta, o item acompanha o dedo; ao cruzar o meio do vizinho,
 * troca de lugar no DOM. Ao soltar, chama aoReordenar().
 */
function habilitarArraste(lista, aoReordenar) {
  lista.addEventListener('pointerdown', (evento) => {
    const alca = evento.target.closest('.alca');
    if (!alca) return;
    evento.preventDefault();

    const item = alca.closest('li');
    let yInicial = evento.clientY;
    item.classList.add('arrastando');
    try { alca.setPointerCapture(evento.pointerId); } catch {}

    const aoMover = (e) => {
      item.style.transform = `translateY(${e.clientY - yInicial}px)`;
      const retangulo = item.getBoundingClientRect();
      const meio = retangulo.top + retangulo.height / 2;

      const anterior = item.previousElementSibling;
      if (anterior) {
        const ra = anterior.getBoundingClientRect();
        if (meio < ra.top + ra.height / 2) {
          lista.insertBefore(item, anterior);
          yInicial -= ra.height; // compensa o deslocamento da troca
          item.style.transform = `translateY(${e.clientY - yInicial}px)`;
          return;
        }
      }
      const proximo = item.nextElementSibling;
      if (proximo) {
        const rp = proximo.getBoundingClientRect();
        if (meio > rp.top + rp.height / 2) {
          lista.insertBefore(proximo, item);
          yInicial += rp.height;
          item.style.transform = `translateY(${e.clientY - yInicial}px)`;
        }
      }
    };

    const aoSoltar = () => {
      document.removeEventListener('pointermove', aoMover);
      document.removeEventListener('pointerup', aoSoltar);
      document.removeEventListener('pointercancel', aoSoltar);
      item.classList.remove('arrastando');
      item.style.transform = '';
      aoReordenar();
    };

    // No document (e não na alça): o arrasto continua mesmo que o dedo
    // escorregue para fora do botão ou a captura de ponteiro falhe.
    document.addEventListener('pointermove', aoMover);
    document.addEventListener('pointerup', aoSoltar);
    document.addEventListener('pointercancel', aoSoltar);
  });
}

/* ============================== Tela: Receita ============================== */

async function telaReceita(id) {
  const receita = await DB.obter(id);
  if (!receita) { navegar('#/'); return; }

  /* --- modo cozinhando: texto grande + tela sempre acesa (Wake Lock) --- */
  let cozinhando = false;
  let travaTela = null;

  async function pedirWakeLock() {
    try {
      travaTela = await navigator.wakeLock.request('screen');
    } catch {
      travaTela = null; // sem suporte ou negado: segue sem travar, em silêncio
    }
  }

  // O iOS solta o wake lock quando o app vai para segundo plano; repede ao voltar.
  const aoVoltarVisivel = () => {
    if (cozinhando && document.visibilityState === 'visible') pedirWakeLock();
  };
  document.addEventListener('visibilitychange', aoVoltarVisivel);

  limparTelaAtual = async () => {
    document.removeEventListener('visibilitychange', aoVoltarVisivel);
    if (travaTela) { try { await travaTela.release(); } catch {} travaTela = null; }
  };

  const botaoCozinhar = h('button', {
    class: 'botao-cozinhar',
    onclick: async () => {
      cozinhando = !cozinhando;
      secao.classList.toggle('modo-cozinhando', cozinhando);
      botaoCozinhar.classList.toggle('ativo', cozinhando);
      botaoCozinhar.textContent = cozinhando ? '✕ Sair do modo cozinhando' : '🍳 Modo cozinhando';
      if (cozinhando) await pedirWakeLock();
      else if (travaTela) { try { await travaTela.release(); } catch {} travaTela = null; }
    },
  }, '🍳 Modo cozinhando');

  const meta = [
    `${EMOJI_CATEGORIA[receita.categoria] || '🍴'} ${receita.categoria}`,
    receita.porcoes ? `${receita.porcoes} porções` : null,
    receita.tempoPreparoMinutos ? `${receita.tempoPreparoMinutos} min de preparo` : null,
  ].filter(Boolean).join('  ·  ');

  const url = urlFoto(receita);

  const ficha = h('article', { class: 'ficha' },
    h('h2', { class: 'ficha-titulo' }, (receita.favorita ? '★ ' : '') + (receita.titulo.trim() || '(Sem título)')),
    h('p', { class: 'ficha-meta' }, meta),
    url ? h('img', { class: 'ficha-foto', src: url, alt: `Foto de ${receita.titulo}` }) : null,

    receita.ingredientes.length
      ? [h('h3', {}, 'Ingredientes'),
         h('ul', { class: 'lista-ingredientes' },
           receita.ingredientes
             .filter((i) => i.nome.trim() || i.quantidade.trim())
             .map((i) => h('li', {},
               h('span', {}, i.nome),
               h('span', { class: 'pontos', 'aria-hidden': 'true' }),
               h('span', { class: 'qtd' }, i.quantidade),
             ))
         )]
      : null,

    receita.passos.filter((p) => p.trim()).length
      ? [h('h3', {}, 'Modo de preparo'),
         h('ol', { class: 'lista-passos' },
           receita.passos.filter((p) => p.trim()).map((p) => h('li', {}, p))
         )]
      : null,

    receita.observacoes.trim()
      ? [h('h3', {}, 'Observações'),
         h('div', { class: 'ficha-observacoes' }, receita.observacoes)]
      : null,
  );

  const secao = h('section', {},
    h('nav', { class: 'barra' },
      h('button', { class: 'botao-icone', onclick: () => history.back(), 'aria-label': 'Voltar' }, '‹ Voltar'),
      h('h2', {}, 'Receita'),
      h('button', {
        class: 'botao-icone',
        onclick: () => navegar(`#/editar/${receita.id}`),
        'aria-label': 'Editar receita',
      }, '✎ Editar'),
    ),
    ficha,
    botaoCozinhar,
  );

  app.replaceChildren(secao);
}

/* ============================== Tela: Backup ============================== */

async function telaBackup() {
  const receitas = await DB.listar();

  function blobParaDataURL(blob) {
    return new Promise((resolve, reject) => {
      const leitor = new FileReader();
      leitor.onload = () => resolve(leitor.result);
      leitor.onerror = () => reject(leitor.error);
      leitor.readAsDataURL(blob);
    });
  }

  async function dataURLParaBlob(dataURL) {
    return (await fetch(dataURL)).blob();
  }

  async function exportar() {
    const exportaveis = await Promise.all(receitas.map(async (r) => ({
      ...r,
      foto: r.foto ? await blobParaDataURL(r.foto) : null,
    })));
    const pacote = {
      app: 'receitas-da-casa',
      versao: 1,
      exportadoEm: new Date().toISOString(),
      receitas: exportaveis,
    };
    const blob = new Blob([JSON.stringify(pacote, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const data = new Date().toISOString().slice(0, 10);
    const link = h('a', { href: url, download: `receitas-da-casa-${data}.json` });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast(`${receitas.length} receita${receitas.length === 1 ? '' : 's'} exportada${receitas.length === 1 ? '' : 's'}.`);
  }

  async function importar(arquivo) {
    let pacote;
    try {
      pacote = JSON.parse(await arquivo.text());
    } catch {
      toast('Este arquivo não é um backup válido.');
      return;
    }
    const lista = Array.isArray(pacote) ? pacote : pacote.receitas;
    if (!Array.isArray(lista)) {
      toast('Este arquivo não é um backup válido.');
      return;
    }
    if (!confirm(`Importar ${lista.length} receita(s)? Receitas com o mesmo id serão substituídas.`)) return;

    let importadas = 0;
    for (const bruta of lista) {
      if (!bruta || typeof bruta.titulo !== 'string') continue;
      // Normaliza tudo: um backup editado à mão (ou de versão futura) com
      // campos nulos não pode derrubar as outras telas.
      const base = novaReceita(typeof bruta.id === 'string' && bruta.id ? bruta.id : uuid());
      const receita = {
        ...base,
        titulo: bruta.titulo,
        categoria: CATEGORIAS.includes(bruta.categoria) ? bruta.categoria : 'Outros',
        porcoes: typeof bruta.porcoes === 'number' ? bruta.porcoes : null,
        tempoPreparoMinutos: typeof bruta.tempoPreparoMinutos === 'number' ? bruta.tempoPreparoMinutos : null,
        ingredientes: (Array.isArray(bruta.ingredientes) ? bruta.ingredientes : [])
          .filter((i) => i && typeof i === 'object')
          .map((i) => ({ nome: String(i.nome || ''), quantidade: String(i.quantidade || '') })),
        passos: (Array.isArray(bruta.passos) ? bruta.passos : []).map((p) => String(p || '')),
        observacoes: typeof bruta.observacoes === 'string' ? bruta.observacoes : '',
        favorita: bruta.favorita === true,
        dataCriacao: typeof bruta.dataCriacao === 'string' ? bruta.dataCriacao : base.dataCriacao,
        dataUltimaEdicao: typeof bruta.dataUltimaEdicao === 'string' ? bruta.dataUltimaEdicao : base.dataUltimaEdicao,
        foto: null,
      };
      if (typeof bruta.foto === 'string' && bruta.foto.startsWith('data:')) {
        try { receita.foto = await dataURLParaBlob(bruta.foto); } catch {}
      }
      esquecerFoto(receita.id);
      await DB.salvar(receita);
      importadas++;
    }
    toast(`${importadas} receita${importadas === 1 ? '' : 's'} importada${importadas === 1 ? '' : 's'}!`);
    navegar('#/');
  }

  const entradaImportar = h('input', {
    type: 'file', accept: 'application/json,.json', class: 'sr-only',
    onchange: (e) => { if (e.target.files[0]) importar(e.target.files[0]); },
  });

  app.replaceChildren(
    h('nav', { class: 'barra' },
      h('button', { class: 'botao-icone', onclick: () => history.back(), 'aria-label': 'Voltar' }, '‹ Voltar'),
      h('h2', {}, 'Backup'),
      h('span', { style: 'min-width:44px' }),
    ),

    h('div', { class: 'cartao-backup' },
      h('h3', {}, '⬇ Exportar receitas'),
      h('p', {}, `Baixa um arquivo com as suas ${receitas.length} receita${receitas.length === 1 ? '' : 's'} (fotos incluídas). Guarde no iCloud, e-mail ou onde preferir.`),
      h('button', { class: 'botao-principal', onclick: exportar }, 'Baixar arquivo de backup'),
    ),

    h('div', { class: 'cartao-backup' },
      h('h3', {}, '⬆ Importar receitas'),
      h('p', {}, 'Restaura as receitas de um arquivo de backup feito por este app.'),
      h('button', { class: 'botao-principal', onclick: () => entradaImportar.click() }, 'Escolher arquivo de backup'),
      entradaImportar,
    ),

    h('p', { class: 'rodape' },
      'As receitas moram só neste aparelho. Faça um backup de vez em quando — se o app for removido do iPhone, o iOS pode apagar os dados junto.'),
  );
}

/* ============================== Início ============================== */

// O Service Worker só existe em http(s); abrindo por file:// o app roda normalmente, só não fica offline.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}

rotear();
