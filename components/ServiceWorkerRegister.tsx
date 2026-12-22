"use client";

import { useEffect } from "react";

/**
 * Enregistre /sw.js (PWA). En production seulement : en `next dev`, un service
 * worker survit aux rechargements et sert des réponses d'une version
 * précédente du code — exactement ce qu'on ne veut pas en développement.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Sans service worker, le site fonctionne exactement comme avant.
      });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);
  return null;
}
