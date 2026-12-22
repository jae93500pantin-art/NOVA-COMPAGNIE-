import type { MetadataRoute } from "next";

/**
 * Manifeste web : nom et icônes quand le site est ajouté à l'écran d'accueil.
 * Les icônes de l'onglet (favicon.ico, icon1-3.png, apple-icon.png) sont
 * déclarées par les fichiers de `app/` ; celles-ci vivent dans `public/` pour
 * garder une adresse fixe.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    // `id` fixe : sans lui, changer `start_url` ferait d'une installation
    // existante une autre application aux yeux du navigateur.
    id: "/",
    name: "Nova Compagnie",
    short_name: "Nova",
    description:
      "Annuaire de chauffeurs privés VTC à Paris : comparez les tarifs annoncés et contactez le chauffeur de votre choix.",
    lang: "fr",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#05060a",
    theme_color: "#05060a",
    categories: ["travel", "business"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      // Android découpe l'icône (rond, squircle…) : celle-ci garde le globe
      // dans la zone sûre, sur fond sombre, au lieu de coins blancs rognés.
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      { name: "Annuaire des chauffeurs", short_name: "Annuaire", url: "/drivers" },
      { name: "Transfert aéroport", short_name: "Aéroport", url: "/transfert-aeroport" },
    ],
  };
}
