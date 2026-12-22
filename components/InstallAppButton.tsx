"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { useI18n } from "@/lib/i18n";

/** Événement propre à Chrome / Edge / Android, absent des types DOM. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos(): boolean {
  const ua = navigator.userAgent;
  // iPadOS se présente comme un Mac : on le reconnaît à l'écran tactile.
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/**
 * « Installer l'application » — n'apparaît que lorsqu'une installation est
 * réellement possible : Chrome/Edge/Android ont émis `beforeinstallprompt`, ou
 * l'appareil est un iPhone/iPad (Safari n'a pas d'invite programmable : on
 * affiche le geste à faire). Rien sur un navigateur qui ne sait pas installer,
 * ni une fois l'application ouverte depuis l'écran d'accueil.
 */
export function InstallAppButton({ className }: { className?: string }) {
  const { t } = useI18n();
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    if (isStandalone()) return;
    setHidden(false);
    setIos(isIos());
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setPrompt(null);
      setHidden(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (hidden || (!prompt && !ios)) return null;

  const onClick = async () => {
    if (prompt) {
      await prompt.prompt();
      await prompt.userChoice.catch(() => null);
      // Une invite ne sert qu'une fois.
      setPrompt(null);
      return;
    }
    setShowHint((v) => !v);
  };

  return (
    <span className="relative inline-flex">
      <button
        type="button"
        onClick={onClick}
        aria-expanded={ios && !prompt ? showHint : undefined}
        className={className}
      >
        <Download className="h-3 w-3" />
        {t("footer.install")}
      </button>
      {showHint && (
        <span
          role="status"
          className="absolute bottom-full left-1/2 z-10 mb-2 w-64 -translate-x-1/2 rounded-xl border border-white/10 bg-ink-900 p-3 text-left text-xs leading-relaxed text-white/70 shadow-card"
        >
          {t("footer.installIosHint")}
        </span>
      )}
    </span>
  );
}
