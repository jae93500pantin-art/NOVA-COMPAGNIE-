"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Menu,
  X,
  MessageCircle,
  LayoutDashboard,
  LogOut,
  CarFront,
  User,
  ChevronDown,
} from "lucide-react";
import { cn, initials } from "@/lib/utils";
import { useAuth, type SessionUser } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { whatsappUrl } from "@/lib/whatsapp";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { CitySwitcher } from "./CitySwitcher";
import { AuthModal } from "./AuthModal";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, signOut } = useAuth();
  const { t } = useI18n();
  const [scrolled, setScrolled] = useState(false);

  /**
   * `cta` distingue le seul lien qui ne s'adresse PAS au client : « Devenir
   * chauffeur » recrute, les autres font réserver. Le styler comme ses voisins
   * l'aurait noyé dans le tunnel de réservation. Il vit dans la même liste pour
   * hériter sans effort du menu mobile et du repli responsive — un lien placé à
   * part disparaîtrait entre `md` et `lg`, là où le menu mobile ne s'ouvre plus.
   */
  const links: { href: string; label: string; cta?: boolean }[] = [
    { href: "/drivers", label: t("nav.booking") },
    { href: "/transfert-aeroport", label: t("nav.transfer") },
    { href: "/contact", label: t("nav.contact") },
  ];

  /**
   * ⚠️ Réservé aux visiteurs **non connectés**, et ce n'est pas une question de
   * pertinence : `/auth/register` fait partie de `GUEST_ONLY_PATHS`, donc le
   * middleware renvoie tout compte identifié vers `/compte`. Affiché à un
   * utilisateur connecté, ce lien serait un cul-de-sac silencieux — et un
   * chauffeur déjà inscrit se verrait proposer de le devenir. Son dossier se
   * reprend depuis « Mon espace », qui mène au tunnel d'onboarding.
   *
   * Même destination que le footer et l'accueil : une seule porte d'entrée
   * chauffeur, sinon trois parcours d'inscription finissent par diverger.
   */
  if (!user) {
    links.push({
      href: "/auth/register?role=driver",
      label: t("nav.becomeDriver"),
      cta: true,
    });
  }
  const [open, setOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const menuRef = useRef<HTMLDivElement>(null);

  const openAuth = (mode: "login" | "register") => {
    setAuthMode(mode);
    setAuthOpen(true);
    setOpen(false);
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    onScroll();
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
    setMenuOpen(false);
    setAuthOpen(false);
  }, [pathname]);

  // A signed-in user has nothing left to do in the auth dialog.
  useEffect(() => {
    if (user) setAuthOpen(false);
  }, [user]);

  // Close the account dropdown on outside click.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const handleSignOut = async () => {
    await signOut();
    setMenuOpen(false);
    setOpen(false);
    router.push("/");
  };

  return (
    <header className="fixed inset-x-0 top-0 z-50 pt-safe">
      <div
        className={cn(
          "mx-auto flex max-w-7xl items-center justify-between transition-all duration-500",
          scrolled
            ? // `max-md:bg-ink-950/80` : sur téléphone le texte défilant
              // restait lisible SOUS le logo à travers le verre (7 % de blanc).
              "mx-3 mt-3 rounded-2xl glass-strong px-4 py-2.5 shadow-card max-md:bg-ink-950/80 lg:mx-auto lg:px-6"
            : "px-5 py-4 lg:px-8"
        )}
      >
        <Link href="/" className="group flex items-center gap-2.5">
          {/* Le logo (globe doré), même image que le favicon. 96 px affichés
              à 32 : net sur les écrans haute densité. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt=""
            width={32}
            height={32}
            className="h-8 w-8 shrink-0 transition-transform duration-500 group-hover:rotate-12"
          />
          <span className="text-lg font-semibold tracking-tight">
            Nova <span className="text-royal-400">Compagnie</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {links.map((l) => {
            const active = pathname === l.href;
            return (
              <Link
                key={l.href}
                href={l.href}
                className={cn(
                  "rounded-full px-4 py-2 text-sm transition",
                  l.cta && "border border-royal-400/40 text-royal-200 hover:bg-royal-500/10",
                  active
                    ? "bg-white/10 text-white"
                    : !l.cta && "text-white/70 hover:bg-white/5 hover:text-white"
                )}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <CitySwitcher />
          <LanguageSwitcher />
          {user ? (
            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setMenuOpen((m) => !m)}
                className="flex items-center gap-2 rounded-full border border-white/10 py-1.5 pl-1.5 pr-3 transition hover:bg-white/5"
              >
                <Avatar user={user} className="h-7 w-7 text-xs" />
                <span className="text-sm font-medium text-white">
                  {user.firstName}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-white/50" />
              </button>

              <AnimatePresence>
                {menuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.97 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 mt-2 w-56 overflow-hidden rounded-2xl glass-strong p-2 shadow-card"
                  >
                    <div className="border-b border-white/10 px-3 py-2.5">
                      <p className="text-sm font-semibold text-white">
                        {user.firstName} {user.lastName}
                      </p>
                      <p className="flex items-center gap-1 text-xs text-white/50">
                        {user.role === "driver" ? (
                          <CarFront className="h-3 w-3" />
                        ) : (
                          <User className="h-3 w-3" />
                        )}
                        {user.role === "driver" ? t("nav.driver") : t("nav.client")}
                      </p>
                    </div>
                    <Link
                      href="/compte"
                      className="mt-1 flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-white/80 transition hover:bg-white/5"
                    >
                      <LayoutDashboard className="h-4 w-4" /> {t("nav.account")}
                    </Link>
                    {/* ⚠️ Plus de « Mes réservations » ni « Mes courses » :
                        les deux espaces ont disparu avec la réservation. */}
                    {user.role === "driver" && (
                      <Link
                        href="/compte/profil"
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-white/80 transition hover:bg-white/5"
                      >
                        <CarFront className="h-4 w-4" /> {t("nav.myProfile")}
                      </Link>
                    )}
                    <a
                      href={whatsappUrl()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-white/80 transition hover:bg-white/5"
                    >
                      <MessageCircle className="h-4 w-4 text-green-400" /> {t("nav.whatsapp")}
                    </a>
                    <button
                      onClick={handleSignOut}
                      className="mt-1 flex w-full items-center gap-2.5 rounded-xl border-t border-white/10 px-3 py-2.5 text-sm text-red-300 transition hover:bg-red-400/10"
                    >
                      <LogOut className="h-4 w-4" /> {t("nav.logout")}
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : (
            <>
              <button onClick={() => openAuth("login")} className="btn-ghost text-sm">
                {t("nav.login")}
              </button>
              <button onClick={() => openAuth("register")} className="btn-primary text-sm">
                {t("nav.register")}
              </button>
            </>
          )}
        </div>

        <button
          onClick={() => setOpen((o) => !o)}
          className="grid h-12 w-12 place-items-center rounded-xl border border-white/10 text-white md:hidden"
          aria-label="Menu"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            // Fond quasi opaque, pas `glass-strong` (7 % de blanc) : le titre
            // de l'accueil se lisait à travers les liens du menu.
            className="mx-3 mt-2 max-h-[calc(100dvh-6rem)] overflow-y-auto overscroll-contain rounded-2xl border border-white/10 bg-ink-950/95 p-4 shadow-card backdrop-blur-2xl md:hidden"
          >
            {user && (
              <div className="mb-3 flex items-center gap-3 rounded-xl bg-white/[0.04] p-3">
                <Avatar user={user} className="h-10 w-10 text-sm" />
                <div>
                  <p className="text-sm font-semibold text-white">
                    {user.firstName} {user.lastName}
                  </p>
                  <p className="text-xs text-white/50">
                    {user.role === "driver" ? t("nav.driver") : t("nav.client")}
                  </p>
                </div>
              </div>
            )}
            <nav className="flex flex-col gap-1">
              {user && (
                <Link
                  href="/compte"
                  className="flex min-h-12 items-center gap-2.5 rounded-xl px-4 py-3 text-sm text-white/80 transition hover:bg-white/5"
                >
                  <LayoutDashboard className="h-4 w-4" /> {t("nav.account")}
                </Link>
              )}
              {links.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  className={cn(
                    "flex min-h-12 items-center rounded-xl px-4 py-3 text-sm transition",
                    l.cta
                      ? "mt-1 border border-royal-400/40 text-royal-200 hover:bg-royal-500/10"
                      : "text-white/80 hover:bg-white/5"
                  )}
                >
                  {l.label}
                </Link>
              ))}
            </nav>
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-xs text-white/40">{t("nav.language")}</span>
              <div className="flex items-center gap-2">
                <CitySwitcher />
                <LanguageSwitcher />
              </div>
            </div>
            {user ? (
              <button
                onClick={handleSignOut}
                className="btn-ghost mt-3 w-full border-red-400/30 text-sm text-red-300"
              >
                <LogOut className="h-4 w-4" /> {t("nav.logout")}
              </button>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button onClick={() => openAuth("login")} className="btn-ghost text-sm">
                  {t("nav.login")}
                </button>
                <button onClick={() => openAuth("register")} className="btn-primary text-sm">
                  {t("nav.register")}
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        initialMode={authMode}
      />
    </header>
  );
}

/** Google profile picture when the account has one, initials otherwise. */
function Avatar({ user, className }: { user: SessionUser; className?: string }) {
  if (user.avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={user.avatarUrl}
        alt=""
        referrerPolicy="no-referrer"
        className={cn("shrink-0 rounded-full object-cover", className)}
      />
    );
  }
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-royal-400 to-royal-600 font-semibold text-white",
        className
      )}
    >
      {initials(user.firstName, user.lastName)}
    </span>
  );
}
