/*
 * sw.js — Service Worker do Receitas da Casa.
 * Estratégia: pré-cacheia a casca do app na instalação e responde cache-primeiro,
 * atualizando o cache em segundo plano (stale-while-revalidate). Depois da primeira
 * visita o app funciona 100% offline.
 *
 * Ao publicar uma nova versão do app, troque o número em VERSAO_CACHE para
 * forçar a atualização dos arquivos nos aparelhos.
 */
'use strict';

const VERSAO_CACHE = 'receitas-casa-v1';

const ARQUIVOS_DO_APP = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './db.js',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(VERSAO_CACHE)
      .then((cache) => cache.addAll(ARQUIVOS_DO_APP))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(
        nomes.filter((nome) => nome !== VERSAO_CACHE).map((nome) => caches.delete(nome))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (evento) => {
  const { request } = evento;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // só cuida dos próprios arquivos

  evento.respondWith(
    caches.open(VERSAO_CACHE).then(async (cache) => {
      // Navegações sempre caem no index.html (SPA de arquivo único).
      const chave = request.mode === 'navigate' ? './index.html' : request;
      const emCache = await cache.match(chave);

      const daRede = fetch(request)
        .then((resposta) => {
          if (resposta && resposta.ok) cache.put(chave, resposta.clone());
          return resposta;
        })
        .catch(() => undefined); // offline: fica só com o cache

      if (emCache) {
        daRede.catch(() => {}); // atualização em segundo plano, sem quebrar nada
        return emCache;
      }
      const resposta = await daRede;
      return resposta || Response.error();
    })
  );
});
