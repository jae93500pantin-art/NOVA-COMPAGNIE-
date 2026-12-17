import { NextResponse } from "next/server";
import { getDirectoryDriver } from "@/lib/driverDirectory";
import { primaryFirst } from "@/lib/vehicles";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Première photo d'un véhicule, pour la vignette d'annuaire (2026-12-17).
 *
 * La liste `/drivers` est lue SANS les photos : ce sont des data-URLs, et en
 * charger plusieurs par véhicule et par chauffeur alourdirait la page pour une
 * seule vignette. Chaque carte demande donc sa photo ici.
 *
 * - ⚠️ Passe par `getDirectoryDriver` : un chauffeur non validé, sans tarif ou
 *   à pièce périmée répond 404, exactement comme sa fiche. Ne pas lire
 *   `vehicles` directement — la table n'est pas publique (plaque).
 * - L'index suit l'ordre de `vehicleListings` (`primaryFirst`).
 * - Seuls JPEG, PNG et WebP sont servis : jamais de SVG, qui exécuterait du
 *   script à l'ouverture directe.
 */
const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

export async function GET(
  _req: Request,
  { params }: { params: { slug: string; index: string } }
) {
  const index = Number(params.index);
  if (!Number.isInteger(index) || index < 0 || index > 20) {
    return new NextResponse(null, { status: 404 });
  }
  const driver = await getDirectoryDriver(params.slug);
  if (!driver) return new NextResponse(null, { status: 404 });

  const vehicles = primaryFirst(driver.vehicles ?? []);
  const vehicle = vehicles[index];
  const photo =
    vehicle?.photos[0] ??
    // Ancien dossier sans liste de véhicules, ou principal sans photo propre :
    // la copie d'affichage du principal (`drivers.car_photos`).
    (index === 0 || vehicle?.isPrimary ? driver.car.photos[0] : undefined);
  if (!photo) return new NextResponse(null, { status: 404 });

  const headers = { "Cache-Control": "public, max-age=600, stale-while-revalidate=3600" };
  const m = DATA_URL.exec(photo);
  if (m) {
    return new NextResponse(Buffer.from(m[2], "base64"), {
      headers: { ...headers, "Content-Type": m[1] },
    });
  }
  if (photo.startsWith("https://")) return NextResponse.redirect(photo, { status: 302 });
  return new NextResponse(null, { status: 404 });
}
