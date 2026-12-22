/*
 * Service worker de Nova Compagnie (PWA).
 *
 * Il fait UNE seule chose : quand le réseau manque, une navigation affiche
 * /offline.html au lieu de la page d'erreur du navigateur.
 *
 * ⚠️ Il NE MET EN CACHE AUCUNE PAGE du site, et c'est voulu :
 *   - l'annuaire, les tarifs et les disponibilités changent à chaque
 *     validation ; une fiche servie depuis le cache afficherait un tarif ou un
 *     chauffeur qui n'existe plus ;
 *   - /compte, /admin, /auth et /api portent des données personnelles et des
 *     sessions : les garder sur l'appareil après une déconnexion serait une
 *     fuite (et le cache d'un service worker survit à la fermeture de l'onglet).
 * Les fichiers /_next/static sont déjà mis en cache par le navigateur
 * (en-tête `immutable`) : les dupliquer ici n'apporterait rien.
 *
 * Changer VERSION à chaque modification de ce fichier ou de offline.html.
 */
const VERSION = "nova-pwa-v1";
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || request.mode !== "navigate") return;

  // Réseau d'abord, toujours. Le repli n'intervient que sur une panne réseau
  // (fetch rejeté), jamais sur une réponse 404 ou 500 du serveur.
  event.respondWith(
    fetch(request).catch(() =>
      caches.match(OFFLINE_URL).then((r) => r || Response.error()),
    ),
  );
});
