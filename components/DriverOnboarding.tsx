"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Check,
  Loader2,
  AlertCircle,
  CreditCard,
  Car,
  Camera,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { birthDateBounds, isValidBirthDate, isValidName } from "@/lib/driverIdentity";
import {
  VehicleFleetEditor,
  draftsToPayload,
  fleetDraftError,
  emptyDraft,
  type VehicleDraft,
} from "@/components/VehicleFleetEditor";
import { springSnappy } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * Tunnel d'inscription chauffeur, en trois étapes.
 *
 * ## Pourquoi un tunnel et pas un formulaire
 *
 * Devenir chauffeur demande une identité, un ou plusieurs véhicules avec leurs
 * tarifs, puis leurs photos. Tout afficher d'un coup fait abandonner ;
 * découper en trois permet aussi
 * d'enregistrer au fur et à mesure — un dossier interrompu se reprend là où
 * il s'est arrêté.
 *
 * ⚠️ Plus aucune pièce justificative (2026-12-17, décision du propriétaire).
 *
 * Le dossier transmis ne rend pas le chauffeur public : la validation reste
 * une décision humaine, dans `/admin` — par dérogation écrite, faute de
 * pièces.
 */

type Step = 1 | 2 | 3;


export function DriverOnboarding() {
  const { user, loading } = useAuth();
  const [step, setStep] = useState<Step>(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // Étape 1
  const [lastName, setLastName] = useState("");
  const [firstName, setFirstName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [experience, setExperience] = useState("");

  // Étape 2
  // Un ou plusieurs véhicules (5 au plus), même éditeur que le profil. Leurs
  // photos se déposent à l'étape 3.
  const [vehicles, setVehicles] = useState<VehicleDraft[]>(() => [emptyDraft(true)]);

  const isDriver = user?.role === "driver";

  // Le nom saisi à l'inscription préremplit l'étape 1, sans écraser une saisie.
  useEffect(() => {
    if (!user) return;
    setFirstName((v) => v || user.firstName || "");
    setLastName((v) => v || user.lastName || "");
  }, [user]);

  // Les tarifs ne suivent plus la gamme : le chauffeur fixe les siens, quelle
  // que soit la classe de son véhicule. Les deux champs partent donc vides et
  // rien ne les préremplit — une valeur suggérée par la plateforme serait un
  // prix conseillé, c'est-à-dire un prix.

  if (loading) {
    return (
      <div className="grid min-h-[40vh] place-items-center">
        <Loader2 className="h-6 w-6 animate-spin text-white/40" />
      </div>
    );
  }

  if (!isDriver) {
    return (
      <div className="rounded-3xl glass p-8 text-center">
        <p className="text-sm text-white/60">
          Cet espace est réservé aux comptes chauffeur.
        </p>
        <Link href="/auth/register?role=driver" className="btn-primary mt-5 text-sm">
          Créer un compte chauffeur
        </Link>
      </div>
    );
  }


  /**
   * Enregistre la fiche d'annuaire (étapes 1 et 2, puis les photos en fin
   * d'étape 3). La flotte n'est envoyée qu'une fois un véhicule renseigné :
   * la route refuse une liste vide, ce qui bloquerait l'étape 1.
   */
  const saveProfile = async (nextStep: Step) => {
    const fleet = draftsToPayload(vehicles);
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/driver/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          birthDate,
          experienceYears: Number.parseInt(experience, 10) || 0,
          ...(fleet.some((v) => v.make || v.model) ? { vehicles: fleet } : {}),
          // Les tarifs voyagent DANS chaque véhicule (`rates`) ; le serveur en
          // déduit les « à partir de » de la fiche. Rien n'est prérempli.
          onboardingStep: nextStep,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Enregistrement impossible.");
        return false;
      }
      setStep(nextStep);
      return true;
    } catch {
      setError("Connexion au serveur impossible. Vérifiez votre réseau.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  // ⚠️ Aucune pièce justificative n'est plus demandée (2026-12-17, décision
  // du propriétaire, risque juridique assumé — voir CLAUDE.md § Vérification
  // des pièces). Permis, carte VTC et SIREN ne se saisissent pas non plus.
  const birthDateBad = birthDate.length === 10 && !isValidBirthDate(birthDate);
  const step1Valid =
    isValidName(lastName) && isValidName(firstName) && isValidBirthDate(birthDate);
  // Chaque véhicule : marque, modèle, tarif horaire et journalier. Un véhicule
  // à moitié rempli serait ignoré par le serveur sans que le chauffeur le voie.
  // Pas de forfaits aéroport ici : l'adhésion aux transferts se fait ensuite,
  // depuis le profil.
  const step2Problem =
    vehicles.length === 0
      ? "Ajoutez au moins un véhicule."
      : fleetDraftError(vehicles, { airport: false });
  const step2Valid = step2Problem === null;

  if (done) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={springSnappy}
        className="rounded-3xl glass p-10 text-center"
      >
        <ShieldCheck className="mx-auto h-14 w-14 text-royal-300" />
        <h2 className="mt-4 text-xl font-semibold text-white">
          Dossier transmis
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-white/55">
          Votre inscription est enregistrée et part à la validation. Vous
          recevrez un e-mail dès qu&apos;elle sera validée — votre profil
          apparaîtra alors dans l&apos;annuaire.
        </p>
        <Link href="/compte" className="btn-ghost mt-6 text-sm">
          Retour à mon espace
        </Link>
      </motion.div>
    );
  }

  return (
    <div className="space-y-6">
      <Stepper step={step} />

      {error && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      )}

      <AnimatePresence mode="wait">
        {step === 1 && (
          <Panel key="1" icon={CreditCard} title="Vos informations">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nom">
                <input
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="input"
                  autoComplete="family-name"
                  maxLength={60}
                />
              </Field>
              <Field label="Prénom">
                <input
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="input"
                  autoComplete="given-name"
                  maxLength={60}
                />
              </Field>
            </div>
            <Field label="Date de naissance">
              <input
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                min={birthDateBounds().min}
                max={birthDateBounds().max}
                className="input"
                autoComplete="bday"
              />
              {birthDateBad && (
                <span className="mt-1 block text-[11px] text-amber-300">
                  Vous devez avoir au moins 18 ans.
                </span>
              )}
            </Field>
            <Field label="Années d'expérience">
              <input
                value={experience}
                onChange={(e) => setExperience(e.target.value.replace(/\D/g, ""))}
                inputMode="numeric"
                className="input"
                placeholder="5"
              />
            </Field>
            <button
              onClick={() => saveProfile(2)}
              disabled={!step1Valid || saving}
              className="btn-primary w-full disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Continuer
            </button>
          </Panel>
        )}

        {step === 2 && (
          <Panel key="2" icon={Car} title="Vos véhicules">
            <VehicleFleetEditor
              vehicles={vehicles}
              onChange={setVehicles}
              section="details"
              showAirport={false}
            />

            <p className="text-[11px] leading-relaxed text-white/45">
              Vous fixez librement le tarif de chaque véhicule : Nova ne les
              impose pas et ne prend aucune commission.
            </p>
            {step2Problem && vehicles.some((v) => v.make || v.model || v.hour || v.day) && (
              <p className="text-xs text-amber-300">{step2Problem}</p>
            )}

            <div className="flex gap-3">
              <button onClick={() => setStep(1)} className="btn-ghost flex-1 text-sm">
                Retour
              </button>
              <button
                onClick={() => saveProfile(3)}
                disabled={!step2Valid || saving}
                className="btn-primary flex-1 disabled:opacity-50"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Continuer
              </button>
            </div>
          </Panel>
        )}

        {step === 3 && (
          <Panel key="3" icon={Camera} title="Photos de vos véhicules">
            <div>
              <p className="mb-3 text-xs text-white/45">
                Elles illustrent votre fiche dans l&apos;annuaire. Extérieur et
                intérieur, 8 photos par véhicule au plus.
              </p>
              <VehicleFleetEditor vehicles={vehicles} onChange={setVehicles} section="photos" />
            </div>

            <div className="flex gap-3">
              <button onClick={() => setStep(2)} className="btn-ghost flex-1 text-sm">
                Retour
              </button>
              <button
                onClick={async () => {
                  // Les photos partent avec la flotte : sans cet envoi, elles
                  // resteraient dans le navigateur.
                  if (await saveProfile(3)) setDone(true);
                }}
                disabled={saving}
                className="btn-primary flex-1 disabled:opacity-50"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Transmettre mon dossier
              </button>
            </div>
          </Panel>
        )}
      </AnimatePresence>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function Stepper({ step }: { step: Step }) {
  const labels = ["Profil", "Véhicules", "Photos"];
  return (
    <ol className="flex items-center gap-2">
      {labels.map((label, i) => {
        const n = (i + 1) as Step;
        const state = n < step ? "done" : n === step ? "current" : "todo";
        return (
          <li key={label} className="flex flex-1 items-center gap-2">
            <span
              className={cn(
                "grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold",
                state === "done" && "bg-royal-400 text-ink-900",
                state === "current" && "bg-white text-ink-900",
                state === "todo" && "bg-white/10 text-white/40"
              )}
            >
              {state === "done" ? <Check className="h-3.5 w-3.5" /> : n}
            </span>
            <span
              className={cn(
                "text-xs",
                state === "todo" ? "text-white/35" : "text-white/70"
              )}
            >
              {label}
            </span>
            {i < labels.length - 1 && (
              <span className="h-px flex-1 bg-white/10" />
            )}
          </li>
        );
      })}
    </ol>
  );
}

function Panel({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof CreditCard;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={springSnappy}
      className="space-y-5 rounded-3xl glass p-6"
    >
      <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
        <Icon className="h-4 w-4 text-royal-400" />
        {title}
      </h2>
      {children}
    </motion.section>
  );
}

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs uppercase tracking-wider text-white/45">
        {label}
      </span>
      {children}
      {error ? (
        <span className="block text-xs text-red-300">{error}</span>
      ) : hint ? (
        <span className="block text-xs text-white/40">{hint}</span>
      ) : null}
    </label>
  );
}
