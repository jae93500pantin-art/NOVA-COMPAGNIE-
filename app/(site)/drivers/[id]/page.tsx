import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ChevronLeft,
  MapPin,
  Languages,
  CalendarClock,
  Car,
  BadgeCheck,
  Clock,
  ShieldCheck,
  Sparkles,
  Send,
} from "lucide-react";
import { getDirectoryDriver } from "@/lib/driverDirectory";
import { hasVerifiedCnapsCard } from "@/lib/cnaps";
import { getCity } from "@/lib/cities";
import { Gallery } from "@/components/Gallery";
import { DriverContactCard } from "@/components/DriverContactCard";
import { DriverAvatar } from "@/components/DriverAvatar";
import { DriverVehicles } from "@/components/DriverVehicles";
import { DriverReviews } from "@/components/DriverReviews";
import { QuoteRequestForm } from "@/components/QuoteRequestForm";
import { vehicleListings, vehicleLabel } from "@/lib/vehicles";

/**
 * ⚠️ Rendue à CHAQUE requête, plus pré-générée (corrigé le 2026-10-12).
 *
 * La version précédente exportait `generateStaticParams` pour pré-générer les
 * fiches validées. Mais l'annuaire est lu avec `cache: "no-store"` : en
 * production, Next refusait alors de rendre la page d'un chauffeur validé
 * APRÈS le build (« Page changed from static to dynamic at runtime ») et
 * répondait 500. Avec un annuaire vide au build, c'était donc TOUTES les
 * fiches. Vu en conditions réelles : `next dev` ne le montre pas.
 *
 * Et une fiche figée mentirait de toute façon : une pièce qui expire retire le
 * chauffeur et sa mention « habilitations vérifiées », ce qu'un HTML du dernier
 * build ignorerait. Même régime que `/drivers`.
 */
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: { id: string } }) {
  const driver = await getDirectoryDriver(params.id);
  return {
    title: driver
      ? `${driver.firstName} ${driver.lastName} — Chauffeur privé · Nova Compagnie`
      : "Chauffeur — Nova Compagnie",
  };
}

export default async function DriverProfile({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { v?: string };
}) {
  // `getDirectoryDriver` ne rend que les chauffeurs VALIDÉS : un profil en
  // attente répond 404, il n'est pas encore public.
  const full = await getDirectoryDriver(params.id);
  if (!full) notFound();

  /**
   * ⚠️ UNE ANNONCE = UN VÉHICULE (2026-12-17, demande du propriétaire : « ne
   * pas mélanger »). `?v=N` choisit l'annonce, dans l'ordre de
   * `vehicleListings` (celui des cartes de l'annuaire). La page ne montre que
   * CE véhicule : ses photos, sa grille, ses tarifs. Les autres véhicules du
   * chauffeur sont de simples liens vers leurs propres annonces.
   */
  const listings = vehicleListings(full);
  const requested = Number(searchParams.v ?? 0);
  const current =
    Number.isInteger(requested) && requested >= 0 && requested < listings.length
      ? requested
      : 0;
  const driver = listings[current].driver;
  const vehicle = driver.vehicles?.[0];
  const vehicleName = vehicle ? vehicleLabel(vehicle) : "";
  const others = listings
    .map((l, i) => ({ i, v: l.driver.vehicles?.[0] }))
    .filter((o) => o.i !== current && o.v);
  const city = getCity(driver.cityId);

  // ⚠️ Un fait non renseigné ne s'affiche pas : « 0 ans d'expérience » ou un
  // délai de réponse par défaut seraient des informations inventées.
  const facts = [
    driver.experienceYears > 0 && {
      icon: CalendarClock,
      label: "Expérience",
      value: `${driver.experienceYears} ans`,
    },
    driver.responseTime && { icon: Clock, label: "Réponse", value: driver.responseTime },
    city && { icon: MapPin, label: "Ville", value: city.name },
  ].filter((f): f is { icon: typeof Clock; label: string; value: string } => Boolean(f));

  return (
    // `pb-32` sur mobile : la barre fixe du bas ne doit masquer ni le
    // formulaire ni le pied de page.
    <div className="mx-auto max-w-7xl px-5 pb-32 pt-28 lg:px-8 lg:pb-16 lg:pt-32">
      <Link
        href="/drivers"
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-white/50 transition hover:text-white"
      >
        <ChevronLeft className="h-4 w-4" />
        Retour aux chauffeurs
      </Link>

      <div className="grid gap-10 lg:grid-cols-[1fr_380px]">
        {/* Left column */}
        <div>
          {/* Identity header */}
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-3xl border-2 border-white/15 shadow-card">
              <DriverAvatar
                driverId={driver.id}
                avatar={driver.avatar}
                alt={driver.firstName}
              />
            </div>
            <div className="flex-1">
              <h1 className="flex flex-wrap items-center gap-2 text-3xl font-semibold tracking-tight text-white">
                {driver.firstName} {driver.lastName}
                {driver.badges.includes("Top Pro") && (
                  <BadgeCheck className="h-6 w-6 text-royal-400" />
                )}
                {/* ⚠️ Pas d'âge sur la fiche publique (2026-12-17, demande du
                    propriétaire) : la date de naissance sert au dossier, elle
                    ne se publie pas. Seule la console admin l'affiche. */}
              </h1>
              {/* ⚠️ Ni note ni compteur d'avis : un avis n'etait certifie que
                  par la course qui l'avait produite. Sans reservation, il n'y a
                  plus rien a certifier — et `rating` vaut 5.0 par defaut en
                  base, donc l'afficher publierait une note inventee. */}
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/60">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" />
                  {city?.name}, {city?.country}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {driver.badges.map((b) => (
                  <span key={b} className="chip border-royal-400/20 bg-royal-500/10 text-royal-200">
                    <Sparkles className="h-3 w-3" /> {b}
                  </span>
                ))}
              </div>

              {/* Qualification personnelle du chauffeur — la seule forme sous
                  laquelle la carte CNAPS peut apparaître sur ce site.
                  ⚠️ La mention qui suit n'est pas décorative : la plateforme
                  encaisse la course et édite la facture, donc afficher une
                  compétence de sécurité sans dire ce qui est vendu ferait
                  glisser la fiche vers l'offre d'une prestation que Nova
                  Compagnie n'a pas le droit de commercialiser (art. L612-2
                  du Code de la sécurité intérieure). Voir lib/cnaps.ts. */}
              {/* ⚠️ Mention de contrôle, PAR CHAUFFEUR. Un dossier validé par
                  dérogation n'y a pas droit : « référencé » et « pièces
                  contrôlées » sont deux choses distinctes depuis le
                  2026-10-02, et c'est la seconde qui engage la plateforme. */}
              {driver.documentsVerified ? (
                <div className="mt-4 rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.06] p-3.5">
                  <span className="chip border-emerald-400/40 bg-emerald-400/10 text-emerald-200">
                    <ShieldCheck className="h-3 w-3" /> Pièces vérifiées
                  </span>
                  <p className="mt-2 text-[11px] leading-relaxed text-white/45">
                    Permis, carte professionnelle VTC, inscription au registre
                    des exploitants, attestation d&apos;assurance et carte grise
                    contrôlés sur pièces par notre équipe. Nous constatons
                    l&apos;existence de ces documents ; nous n&apos;exécutons
                    aucun transport.
                  </p>
                </div>
              ) : (
                // ⚠️ Depuis le 2026-12-17, la vérification est FACULTATIVE : la
                // mention dit que ce chauffeur ne l'a pas faite, sans plus.
                <p className="mt-4 rounded-2xl border border-white/10 bg-white/[0.02] p-3.5 text-[11px] leading-relaxed text-white/40">
                  Ce chauffeur n&apos;a pas fait vérifier ses pièces par notre
                  équipe (démarche facultative).
                </p>
              )}

              {hasVerifiedCnapsCard(driver) && (
                <div className="mt-4 rounded-2xl border border-royal-400/20 bg-royal-500/[0.06] p-3.5">
                  <span className="chip border-royal-400/40 bg-royal-500/15 text-royal-200">
                    <ShieldCheck className="h-3 w-3" /> Carte professionnelle
                    CNAPS vérifiée
                  </span>
                  <p className="mt-2 text-[11px] leading-relaxed text-white/45">
                    Carte délivrée par le CNAPS, vérifiée par notre équipe. Il
                    s&apos;agit d&apos;une qualification personnelle du
                    chauffeur. Nova Compagnie est une plateforme de mise en
                    relation VTC : votre réservation porte sur une course de
                    transport, et non sur une prestation de sécurité privée.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Gallery */}
          <div className="mt-8">
            <Gallery
              photos={driver.car.photos}
              alt={`${driver.car.make} ${driver.car.model}`}
              // Les photos locales (mode démo) sont celles du principal : ne
              // pas les plaquer sur l'annonce d'un autre véhicule.
              driverId={current === 0 ? driver.id : undefined}
            />
          </div>

          {/* Facts */}
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {facts.map((f) => (
              <div key={f.label} className="rounded-2xl glass p-4">
                <f.icon className="h-5 w-5 text-royal-400" />
                <p className="mt-2 text-lg font-semibold text-white">{f.value}</p>
                <p className="text-xs text-white/40">{f.label}</p>
              </div>
            ))}
          </div>

          {/* Le véhicule de CETTE annonce, seul. */}
          <DriverVehicles driver={driver} />

          {/* Les autres annonces du même chauffeur : des liens, jamais mêlés à
              celle-ci. */}
          {others.length > 0 && (
            <section className="mt-6">
              <p className="text-xs uppercase tracking-wider text-white/40">
                Autres véhicules de ce chauffeur
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {others.map(({ i, v }) => (
                  <Link
                    key={i}
                    href={`/drivers/${driver.id}?v=${i}`}
                    className="chip transition hover:border-white/30 hover:text-white"
                  >
                    <Car className="h-3 w-3" />
                    {v ? vehicleLabel(v) || v.category : ""}
                    {v && <span className="text-white/40">· {v.category}</span>}
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Languages — masqué quand le chauffeur n'en a déclaré aucune. */}
          {driver.languages.length > 0 && (
            <section className="mt-8">
              <h2 className="text-lg font-semibold text-white">Langues parlées</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {driver.languages.map((l) => (
                  <span key={l} className="chip">
                    <Languages className="h-3 w-3" /> {l}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Bio */}
          <section className="mt-8">
            <h2 className="text-lg font-semibold text-white">À propos</h2>
            <p className="mt-3 leading-relaxed text-white/65">{driver.bio}</p>
          </section>

          {/* Avis — lecture LIBRE, écriture avec un compte client.
              ⚠️ Composant client : la page est pré-générée (`generateStaticParams`),
              donc les avis sont lus côté navigateur. Les figer dans le HTML
              statique afficherait l'état du dernier build, et un avis publié
              n'apparaîtrait qu'à la reconstruction suivante. */}
          <DriverReviews
            driverSlug={driver.id}
            driverName={driver.firstName}
          />
        </div>

        {/* Colonne de droite — contact et demande de devis, pas reservation */}
        <div className="space-y-4">
          <DriverContactCard driver={driver} vehicleName={vehicleName} />
          {/* Ancre de la barre mobile ; `scroll-mt` laisse la place de la navbar. */}
          <div id="devis" className="scroll-mt-28">
            <QuoteRequestForm
              driverSlug={driver.id}
              driverName={driver.firstName}
              vehicleName={vehicleName}
            />
          </div>
        </div>
      </div>

      {/* Barre d'action fixe, mobile seulement. Sur téléphone, la colonne de
          contact tombe sous la galerie, le véhicule et les avis : sans elle,
          beaucoup de visiteurs ne trouvaient pas le formulaire. Un simple
          lien d'ancre — ni JavaScript, ni réservation. */}
      <div className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-ink-950/90 px-4 pt-3 backdrop-blur-xl lg:hidden">
        <a href="#devis" className="btn-primary mb-3 w-full">
          <Send className="h-4 w-4" />
          Demander un devis
        </a>
      </div>
    </div>
  );
}
