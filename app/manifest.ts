import type { MetadataRoute } from "next";

/**
 * Manifeste web : nom et icônes quand le site est ajouté à l'écran d'accueil.
 * Les icônes de l'onglet (favicon.ico, icon1-3.png, apple-icon.png) sont
 * déclarées par les fichiers de `app/` ; celles-ci vivent dans `public/` pour
 * garder une adresse fixe.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Nova Compagnie",
    short_name: "Nova",
    start_url: "/",
    display: "standalone",
    background_color: "#05060a",
    theme_color: "#05060a",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
