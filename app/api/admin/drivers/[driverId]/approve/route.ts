import { NextResponse } from "next/server";
import { requireAdmin, adminDb } from "@/lib/admin";
import { adminRefusal } from "@/lib/adminHttp";
import { sendEmail, driverApprovedEmail } from "@/lib/email";
import { logAdminAction } from "@/lib/adminDocuments";
import {
  blockingDocuments,
  type ReviewedDocument,
} from "@/lib/driverDocuments";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Maps the guard's refusal states onto HTTP responses. */
export async function POST(
  request: Request,
  { params }: { params: { driverId: string } }
) {
  const guard = await requireAdmin();
  if (guard.state !== "ok") {
    const { status, error } = adminRefusal(guard.state);
    return NextResponse.json({ error }, { status });
  }

  const db = adminDb();
  if (!db) {
    return NextResponse.json({ error: "Client privilégié indisponible" }, { status: 503 });
  }

  const { driverId } = params;

  // 1. The target must exist AND actually be a driver — approving a client row
  //    would be meaningless and is refused explicitly.
  const { data: driver, error: fetchError } = await db
    .from("profiles")
    .select("id, email, first_name, last_name, role, status")
    .eq("id", driverId)
    .single();

  if (fetchError || !driver) {
    return NextResponse.json({ error: "Chauffeur introuvable" }, { status: 404 });
  }
  if (driver.role !== "driver") {
    return NextResponse.json({ error: "Ce profil n'est pas un chauffeur" }, { status: 400 });
  }
  if (driver.status === "approved") {
    return NextResponse.json({ success: true, message: "Chauffeur déjà validé" });
  }

  // Les pièces sont lues pour la TRACE (badge acquis ou non au moment de la
  // validation), plus pour autoriser quoi que ce soit — voir plus bas.
  const { data: docRows } = await db
    .from("driver_documents")
    .select("kind, checked_ok, expires_at")
    .eq("driver_id", driverId);

  const docs: ReviewedDocument[] = (
    (docRows ?? []) as { kind: string; checked_ok: boolean | null; expires_at: string | null }[]
  ).map((d) => ({
    kind: d.kind,
    checkedOk: d.checked_ok === true,
    expiresAt: d.expires_at,
  }));

  /**
   * ⚠️ 2026-12-17 — LES PIÈCES NE CONDITIONNENT PLUS LA VALIDATION.
   *
   * Décision du propriétaire (risque L3141-2 assumé) : la vérification des
   * pièces est FACULTATIVE pour le chauffeur. « Valider » suffit donc, sans
   * dérogation ni justification. Ce qui reste lié aux pièces, c'est le badge
   * « Pièces vérifiées », calculé à la lecture par `allRequiredChecked` —
   * jamais par le statut du compte.
   *
   * La trace garde la distinction : `documents_verified` et la liste de ce
   * qui manquait au moment de la validation.
   */
  const blocking = blockingDocuments(docs);
  const documentsVerified = blocking.length === 0;

  // 2. Status update (service role — RLS scopes profile writes to their owner).
  /**
   * Validation = trois écritures indissociables : la ligne d'annuaire, son
   * slug, et le `driver_slug` du profil. `approve_driver()` les fait dans UNE
   * transaction côté base.
   *
   * Les séparer ici serait un piège : un slug posé sur `drivers` sans son
   * pendant sur `profiles` donnerait un chauffeur visible publiquement mais
   * incapable d'accepter la moindre course — `bookingActor()` ne le
   * reconnaîtrait pas. Une panne qu'on ne découvre qu'à la première
   * réservation.
   */
  const { data: slug, error: approveError } = await db.rpc("approve_driver", {
    p_profile: driverId,
  });

  if (approveError) {
    return NextResponse.json(
      { error: `Échec de la validation : ${approveError.message}` },
      { status: 500 }
    );
  }

  const { error: updateError } = await db
    .from("profiles")
    .update({ approved_at: new Date().toISOString() })
    .eq("id", driverId);

  if (updateError) {
    // Le chauffeur EST validé (la transaction a réussi) ; seule l'horodatage
    // a échoué. On le journalise sans transformer un succès en erreur.
    console.error(
      `[admin] approved_at non enregistré pour ${driverId} : ${updateError.message}`
    );
  }

  // 3. Activation email — best effort. The approval already succeeded, so a
  //    failed send must not turn into a failed request.
  const origin = new URL(request.url).origin;
  const { subject, html, text } = driverApprovedEmail({
    firstName: driver.first_name || "Chauffeur",
    loginUrl: `${origin}/auth/login`,
  });
  const emailed = driver.email ? await sendEmail({ to: driver.email, subject, html, text }) : false;

  // Trace de la décision : qui, quand, et sur quelles pièces. C'est la preuve
  // en cas de litige — elle s'écrit APRÈS le succès, jamais avant.
  await logAdminAction(
    guard.userId,
    "driver_approved",
    {
      driver_id: driverId,
      slug,
      documents: docs.map((d) => ({ kind: d.kind, expires_at: d.expiresAt })),
      emailed,
      documents_verified: documentsVerified,
      ...(documentsVerified
        ? {}
        : { missing: blocking.map((b) => ({ kind: b.kind, reason: b.reason })) }),
    }
  );

  return NextResponse.json({
    success: true,
    documentsVerified,
    emailed,
    // Le slug est l'URL publique du chauffeur : le renvoyer permet à la console
    // d'y renvoyer directement, et de vérifier qu'il a bien été attribué.
    slug,
    message:
      "Chauffeur validé" +
      (emailed ? " et e-mail d'activation envoyé" : " (e-mail non envoyé)") +
      // L'administrateur doit savoir, à l'instant où il valide, que la fiche
      // sera publiée sans le badge.
      (documentsVerified ? "" : " — sans le badge « Pièces vérifiées »."),
  });
}
