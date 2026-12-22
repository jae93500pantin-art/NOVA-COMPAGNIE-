"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { moveItem } from "@/lib/vehicles";
import { cn } from "@/lib/utils";

/**
 * Photos d'un véhicule, dans l'ordre choisi par le chauffeur. La première est
 * la couverture de l'annonce.
 *
 * Déplacer une photo :
 *  - au doigt : APPUI LONG sur la photo, puis glisser. L'appui long est ce
 *    qui distingue « je veux déplacer » de « je fais défiler la page » ;
 *  - à la souris : cliquer-glisser la photo ;
 *  - les flèches ‹ › (un toucher, ou le clavier) avancent ou reculent d'un cran.
 *
 * ⚠️ L'ordre ne change qu'au LÂCHER, jamais pendant le geste. La première
 * version réordonnait en cours de glisser : le navigateur déplaçait alors dans
 * la page l'élément que le doigt tenait, ce qui interrompt le geste (perte de
 * la capture du pointeur) — le déplacement s'arrêtait après un seul échange.
 * Pendant le geste, une vignette suit le doigt et la case visée est encadrée.
 *
 * ⚠️ Le toucher passe par les événements tactiles natifs (`touchmove` non
 * passif) : c'est le seul moyen, sur iPhone, d'empêcher la page de défiler une
 * fois le glisser commencé.
 */

const LONG_PRESS_MS = 280;
const TOUCH_SLOP = 10; // px : au-delà, avant l'appui long, c'est un défilement
const MOUSE_SLOP = 4;

interface DragState {
  from: number;
  over: number;
  x: number;
  y: number;
}

export function SortablePhotoGrid({
  photos,
  onChange,
  altPrefix,
  children,
}: {
  photos: string[];
  onChange: (next: string[]) => void;
  altPrefix: string;
  /** Tuile d'ajout, en fin de grille. */
  children?: ReactNode;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<DragState | null>(null);

  // Les écouteurs natifs sont posés une fois : ils lisent l'état courant ici.
  const latest = useRef({ photos, onChange, drag });
  latest.current = { photos, onChange, drag };

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;

    let press: { idx: number; x: number; y: number; timer?: number } | null = null;
    let active: DragState | null = null;

    const tileIndexAt = (x: number, y: number): number | null => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-photo-idx]");
      if (!el || !grid.contains(el)) return null;
      const n = Number(el.dataset.photoIdx);
      return Number.isInteger(n) ? n : null;
    };

    const tileIndexOf = (target: EventTarget | null): number | null => {
      const t = target as HTMLElement | null;
      if (!t || t.closest("button, input, label")) return null; // flèches, ✕
      const el = t.closest<HTMLElement>("[data-photo-idx]");
      if (!el || !grid.contains(el)) return null;
      return Number(el.dataset.photoIdx);
    };

    const start = (idx: number, x: number, y: number) => {
      active = { from: idx, over: idx, x, y };
      setDrag(active);
      if ("vibrate" in navigator) navigator.vibrate?.(10);
    };

    const update = (x: number, y: number) => {
      if (!active) return;
      const over = tileIndexAt(x, y);
      active = { ...active, x, y, over: over ?? active.over };
      setDrag(active);
    };

    const finish = (commit: boolean) => {
      if (press?.timer) window.clearTimeout(press.timer);
      press = null;
      if (active && commit && active.over !== active.from) {
        const { photos: list, onChange: emit } = latest.current;
        emit(moveItem(list, active.from, active.over));
      }
      active = null;
      setDrag(null);
    };

    // ---- Toucher -------------------------------------------------------
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || latest.current.photos.length < 2) return;
      const idx = tileIndexOf(e.target);
      if (idx === null) return;
      const t = e.touches[0];
      press = { idx, x: t.clientX, y: t.clientY };
      press.timer = window.setTimeout(() => {
        if (press) start(press.idx, press.x, press.y);
      }, LONG_PRESS_MS);
    };

    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      if (active) {
        e.preventDefault(); // la page ne défile plus : on déplace la photo
        update(t.clientX, t.clientY);
        return;
      }
      if (press && Math.hypot(t.clientX - press.x, t.clientY - press.y) > TOUCH_SLOP) {
        finish(false); // c'était un défilement
      }
    };

    const onTouchEnd = () => finish(true);
    const onTouchCancel = () => finish(false);

    // Android : l'appui long sur une image ouvre un menu « Enregistrer… ».
    const onContextMenu = (e: Event) => {
      if (tileIndexOf(e.target) !== null) e.preventDefault();
    };

    // ---- Souris --------------------------------------------------------
    const onMouseMove = (e: MouseEvent) => {
      if (active) {
        update(e.clientX, e.clientY);
      } else if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > MOUSE_SLOP) {
        start(press.idx, e.clientX, e.clientY);
      }
    };
    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      finish(true);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || latest.current.photos.length < 2) return;
      const idx = tileIndexOf(e.target);
      if (idx === null) return;
      e.preventDefault(); // pas de sélection de texte ni de glisser d'image natif
      press = { idx, x: e.clientX, y: e.clientY };
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    };

    grid.addEventListener("touchstart", onTouchStart, { passive: true });
    grid.addEventListener("touchmove", onTouchMove, { passive: false });
    grid.addEventListener("touchend", onTouchEnd);
    grid.addEventListener("touchcancel", onTouchCancel);
    grid.addEventListener("contextmenu", onContextMenu);
    grid.addEventListener("mousedown", onMouseDown);
    return () => {
      if (press?.timer) window.clearTimeout(press.timer);
      grid.removeEventListener("touchstart", onTouchStart);
      grid.removeEventListener("touchmove", onTouchMove);
      grid.removeEventListener("touchend", onTouchEnd);
      grid.removeEventListener("touchcancel", onTouchCancel);
      grid.removeEventListener("contextmenu", onContextMenu);
      grid.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  // Clés stables malgré les doublons (la même image déposée deux fois).
  const seen = new Map<string, number>();
  const keys = photos.map((p) => {
    const n = seen.get(p) ?? 0;
    seen.set(p, n + 1);
    return `${p.length}:${p.slice(-32)}:${n}`;
  });

  const move = (from: number, to: number) => onChange(moveItem(photos, from, to));

  const btn =
    "grid h-7 w-7 place-items-center rounded-full bg-black/65 text-white transition hover:bg-black/85 disabled:opacity-25";

  return (
    <>
      <div ref={gridRef} className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
        {photos.map((p, idx) => (
          <div
            key={keys[idx]}
            data-photo-idx={idx}
            className={cn(
              "relative aspect-video select-none overflow-hidden rounded-xl border border-white/10 transition [-webkit-touch-callout:none]",
              photos.length > 1 && "cursor-grab",
              drag?.from === idx && "opacity-30",
              drag && drag.over === idx && drag.from !== idx && "ring-2 ring-white",
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={p}
              alt={`${altPrefix}, photo ${idx + 1}`}
              draggable={false}
              className="pointer-events-none h-full w-full object-cover"
            />
            <span className="absolute left-1 top-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-medium text-white">
              {idx === 0 ? "Couverture" : idx + 1}
            </span>
            <button
              type="button"
              onClick={() => onChange(photos.filter((_, j) => j !== idx))}
              aria-label={`Retirer la photo ${idx + 1}`}
              className={cn(btn, "absolute right-1 top-1")}
            >
              <X className="h-3.5 w-3.5" />
            </button>
            {photos.length > 1 && (
              <div className="absolute inset-x-1 bottom-1 flex justify-between">
                <button
                  type="button"
                  onClick={() => move(idx, idx - 1)}
                  disabled={idx === 0}
                  aria-label={`Avancer la photo ${idx + 1}`}
                  className={btn}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => move(idx, idx + 1)}
                  disabled={idx === photos.length - 1}
                  aria-label={`Reculer la photo ${idx + 1}`}
                  className={btn}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        ))}
        {children}
      </div>

      {/* La vignette qui suit le doigt. `pointer-events-none` : sinon
          elementFromPoint la trouverait elle-même au lieu de la case visée. */}
      {drag && photos[drag.from] && createPortal(
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photos[drag.from]}
          alt=""
          aria-hidden
          className="pointer-events-none fixed z-[60] aspect-video w-28 -translate-x-1/2 -translate-y-1/2 rounded-xl object-cover shadow-card ring-2 ring-white"
          style={{ left: drag.x, top: drag.y }}
        />,
        document.body,
      )}

      {photos.length > 1 && (
        <p className="mt-1.5 text-[11px] leading-relaxed text-white/45">
          Pour changer l&apos;ordre : maintenez une photo appuyée puis faites-la
          glisser, ou utilisez les flèches ‹ ›. La première est la photo de
          couverture de l&apos;annonce.
        </p>
      )}
    </>
  );
}
