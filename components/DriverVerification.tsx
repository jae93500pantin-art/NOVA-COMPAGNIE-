"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ChevronLeft, Loader2, ShieldCheck } from "lucide-react";
import { useAuth } from "@/lib/auth";
import {
  DOCUMENT_LABELS,
  documentError,
  documentsToCollect,
  type DriverDocumentKind,
} from "@/lib/driverDocuments";
import { cn } from "@/lib/utils";

/**
 * Vérification FACULTATIVE des pièces d'un chauffeur (2026-12-17).
 *
 * Le dépôt n'est plus demandé à l'inscription : un chauffeur qui le souhaite
 * dépose ses pièces ici, depuis son espace. Quand un administrateur a coché
 * « Conforme » sur les cinq pièces obligatoires (`allRequiredChecked`), sa
 * fiche porte le badge « Pièces vérifiées ». Ne rien déposer n'empêche ni
 * l'inscription, ni la validation, ni la publication de la fiche.
 *
 * Les fichiers passent par `/api/driver/documents` (session, rôle, type réel,
 * poids, bucket privé) — jamais directement vers Supabase Storage.
 */

interface DocumentState {
  kind: DriverDocumentKind;
  status: string;
  review_note: string | null;
}

export function DriverVerification() {
  const { user, loading } = useAuth();
  const [documents, setDocuments] = useState<DocumentState[]>([]);
  const [supportedKinds, setSupportedKinds] = useState<string[] | null>(null);
  const [uploading, setUploading] = useState<DriverDocumentKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isDriver = user?.role === "driver";

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/driver/documents");
      if (!res.ok) return;
      const data = await res.json();
      setDocuments((data.documents as DocumentState[]) ?? []);
      setSupportedKinds(
        Array.isArray(data.supportedKinds) ? (data.supportedKinds as string[]) : null
      );
    } catch {
      /* hors ligne : le dépôt échouera franchement */
    }
  }, []);

  useEffect(() => {
    if (isDriver) void load();
  }, [isDriver, load]);

  if (loading) {
    return (
      <div className="grid min-h-[40vh] place-items-center">
        <Loader2 className="h-6 w-6 animate-spin text-white/40" />
      </div>
    );
  }

  if (!isDriver) {
    return (
      <p className="rounded-3xl glass p-8 text-center text-sm text-white/60">
        Cet espace est réservé aux comptes chauffeur.
      </p>
    );
  }

  const upload = async (kind: DriverDocumentKind, file: File) => {
    // Mêmes règles que le serveur : inutile d'envoyer 20 Mo pour un refus.
    const invalid = documentError(file);
    if (invalid) {
      setError(`${DOCUMENT_LABELS[kind].label} : ${invalid}`);
      return;
    }
    setError(null);
    setUploading(kind);
    try {
      const form = new FormData();
      form.set("kind", kind);
      form.set("file", file);
      const res = await fetch("/api/driver/documents", { method: "POST", body: form });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Dépôt impossible.");
        return;
      }
      await load();
    } catch {
      setError("Connexion au serveur impossible pendant l'envoi.");
    } finally {
      setUploading(null);
    }
  };

  const kinds = documentsToCollect();
  const required = kinds.filter((k) => DOCUMENT_LABELS[k].required);
  const approved = (k: DriverDocumentKind) =>
    documents.some((d) => d.kind === k && d.status === "approved");
  const doneCount = required.filter(approved).length;
  const badgeEarned = doneCount === required.length;

  return (
    <div>
      <Link
        href="/compte"
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-white/50 transition hover:text-white"
      >
        <ChevronLeft className="h-4 w-4" /> Mon espace
      </Link>

      <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold tracking-tight text-white">
        Vérification de mes pièces
        <span className="chip text-xs text-white/60">Facultatif</span>
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-white/55">
        Rien ne vous oblige à déposer vos pièces : votre fiche paraît dans
        l&apos;annuaire sans elles. Si vous les déposez et que notre équipe les
        contrôle, votre fiche affiche le badge{" "}
        <strong className="text-emerald-300">« Pièces vérifiées »</strong>, qui
        rassure les clients.
      </p>

      <div
        className={cn(
          "mt-6 flex items-start gap-3 rounded-2xl border p-4",
          badgeEarned
            ? "border-emerald-400/25 bg-emerald-400/[0.07]"
            : "border-white/10 bg-white/[0.03]"
        )}
      >
        <ShieldCheck
          className={cn("mt-0.5 h-5 w-5 shrink-0", badgeEarned ? "text-emerald-300" : "text-white/35")}
        />
        <div className="text-sm">
          <p className="font-medium text-white">
            {badgeEarned ? "Badge « Pièces vérifiées » actif" : "Badge « Pièces vérifiées »"}
          </p>
          <p className="mt-0.5 text-xs text-white/50">
            {badgeEarned
              ? "Vos cinq pièces obligatoires ont été contrôlées. Remplacer une pièce la remet en vérification."
              : `${doneCount} pièce${doneCount > 1 ? "s" : ""} contrôlée${doneCount > 1 ? "s" : ""} sur ${required.length}. Le badge apparaît quand les ${required.length} sont validées par notre équipe.`}
          </p>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-2xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      )}

      <p className="mt-6 text-xs text-white/45">
        JPEG, PNG, WebP ou PDF — 8 Mo maximum par pièce. Vos documents sont
        stockés de façon privée et ne sont lus que par notre équipe.
      </p>
      <div className="mt-3 space-y-2">
        {kinds.map((kind) => (
          <DocumentRow
            key={kind}
            kind={kind}
            current={documents.find((d) => d.kind === kind)}
            uploading={uploading === kind}
            unavailable={supportedKinds !== null && !supportedKinds.includes(kind)}
            onPick={(file) => upload(kind, file)}
          />
        ))}
      </div>
    </div>
  );
}

function DocumentRow({
  kind,
  current,
  uploading,
  unavailable = false,
  onPick,
}: {
  kind: DriverDocumentKind;
  current?: DocumentState;
  uploading: boolean;
  /** La base n'accepte pas encore ce type : la ligne est montrée, pas offerte. */
  unavailable?: boolean;
  onPick: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const meta = DOCUMENT_LABELS[kind];

  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-2xl border px-4 py-3",
        unavailable
          ? "border-white/5 bg-white/[0.015]"
          : "border-white/10 bg-white/[0.03]"
      )}
    >
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "truncate text-sm",
            unavailable ? "text-white/45" : "text-white"
          )}
        >
          {meta.label}
          {unavailable ? (
            <span className="ml-2 text-xs text-amber-300/70">bientôt</span>
          ) : (
            !meta.required && (
              <span className="ml-2 text-xs text-white/35">facultatif</span>
            )
          )}
        </p>
        <p className="truncate text-xs text-white/40">
          {unavailable
            ? "Dépôt pas encore ouvert."
            : current?.review_note ?? meta.hint}
        </p>
      </div>

      {current ? (
        <span
          className={cn(
            "chip shrink-0 text-xs",
            current.status === "approved"
              ? "bg-emerald-400/10 text-emerald-300"
              : current.status === "rejected"
              ? "bg-red-400/10 text-red-300"
              : "bg-amber-400/10 text-amber-300"
          )}
        >
          {current.status === "approved"
            ? "Validée"
            : current.status === "rejected"
            ? "Refusée"
            : "En vérification"}
        </span>
      ) : null}

      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Réinitialisé pour que redéposer le MÊME fichier redéclenche
          // l'événement — sinon un envoi échoué ne peut pas être réessayé.
          e.target.value = "";
          if (file) onPick(file);
        }}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={uploading || unavailable}
        title={
          unavailable
            ? "Le dépôt de cette pièce n'est pas encore ouvert"
            : undefined
        }
        className="btn-ghost shrink-0 text-xs disabled:opacity-40"
      >
        {uploading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : unavailable ? (
          "Indisponible"
        ) : current ? (
          "Remplacer"
        ) : (
          "Déposer"
        )}
      </button>
    </div>
  );
}
