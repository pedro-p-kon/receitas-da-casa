/*
 * db.js — camada mínima sobre o IndexedDB, sem bibliotecas.
 * Expõe o objeto global DB com: listar(), obter(id), salvar(receita), remover(id).
 * A foto é gravada como Blob dentro do próprio registro da receita.
 */
'use strict';

const DB = (() => {
  const NOME_BANCO = 'receitas-da-casa';
  const VERSAO = 1;
  const STORE = 'receitas';

  let bancoPromise = null;

  function abrir() {
    if (bancoPromise) return bancoPromise;
    bancoPromise = new Promise((resolve, reject) => {
      const pedido = indexedDB.open(NOME_BANCO, VERSAO);
      pedido.onupgradeneeded = () => {
        const banco = pedido.result;
        if (!banco.objectStoreNames.contains(STORE)) {
          banco.createObjectStore(STORE, { keyPath: 'id' });
        }
      };
      pedido.onsuccess = () => {
        const banco = pedido.result;
        // Se outro contexto pedir upgrade (versão futura), solta a conexão.
        banco.onversionchange = () => banco.close();
        resolve(banco);
      };
      pedido.onerror = () => reject(pedido.error);
    });
    return bancoPromise;
  }

  // Converte um IDBRequest em Promise.
  function esperar(pedido) {
    return new Promise((resolve, reject) => {
      pedido.onsuccess = () => resolve(pedido.result);
      pedido.onerror = () => reject(pedido.error);
    });
  }

  async function transacao(modo, acao) {
    const banco = await abrir();
    const tx = banco.transaction(STORE, modo);
    const resultado = await acao(tx.objectStore(STORE));
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve(resultado);
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
    });
  }

  return {
    /** Todas as receitas, sem ordem garantida (quem chama ordena). */
    listar: () => transacao('readonly', (store) => esperar(store.getAll())),

    /** Uma receita pelo id, ou undefined. */
    obter: (id) => transacao('readonly', (store) => esperar(store.get(id))),

    /** Insere ou substitui (upsert) a receita inteira. */
    salvar: (receita) => transacao('readwrite', (store) => esperar(store.put(receita))),

    /** Apaga a receita pelo id. */
    remover: (id) => transacao('readwrite', (store) => esperar(store.delete(id))),
  };
})();
