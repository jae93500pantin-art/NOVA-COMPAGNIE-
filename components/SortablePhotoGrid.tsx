"use client";

import { useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, GripVertical, X } from "lucide-react";
import { moveItem } from "@/lib/vehicles";
import { cn } from "@/lib/utils";

/**
 * Photos d'un véhicule, dans l'ordre choisi par le chauffeur. La première est
 * la couverture de l'annonce.
 *
 * Deux façons de déplacer une photo :
 *  - la poignée (glisser au doigt ou à la souris). Pointer Events plutôt que le
 *    glisser-déposer HTML5, qui ne fonctionne pas au doigt sur iPhone. Seule la
 *    poignée bloque le défilement (`touch-action: none`) : poser le doigt
 *    ailleurs sur une photo doit toujours faire défiler la page ;
 *  - les flèches ‹ › (un clic, au clavier aussi).
 *
 * ⚠️ Pas d'animation de mise en page pendant le glisser : la photo survolée
 * s'éloignant en douceur se retrouverait encore sous le doigt et provoquerait
 * un échange en sens inverse. L'ordre du DOM change d'un coup, c'est stable.
 */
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
  const dragRef = useRef<number | null>(null);
  const photosRef = useRef(photos);
  photosRef.current = photos;
  const [dragging, setDragging] = useState<number | null>(null);

  // Clés stables malgré les doublons (la même image déposée deux fois).
  const seen = new Map<string, number>();
  const keys = photos.map((p) => {
    const n = seen.get(p) ?? 0;
    seen.set(p, n + 1);
    return `${p.length}:${p.slice(-32)}:${n}`;
  });

  const move = (from: number, to: number) => {
    onChange(moveItem(photosRef.current, from, to));
  };

  const endDrag = () => {
    dragRef.current = null;
    setDragging(null);
  };

  const onPointerDown = (idx: number) => (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = idx;
    setDragging(idx);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const from = dragRef.current;
    if (from === null) return;
    const el = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>("[data-photo-idx]");
    if (!el || !gridRef.current?.contains(el)) return;
    const over = Number(el.dataset.photoIdx);
    if (!Number.isInteger(over) || over === from) return;
    move(from, over);
    dragRef.current = over;
    setDragging(over);
  };

  const btn =
    "grid h-6 w-6 place-items-center rounded-full bg-black/60 text-white transition hover:bg-black/80 disabled:opacity-30 coarse:h-7 coarse:w-7";

  return (
    <>
      <div ref={gridRef} className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
        {photos.map((p, idx) => (
          <div
            key={keys[idx]}
            data-photo-idx={idx}
            className={cn(
              "relative aspect-video overflow-hidden rounded-xl border border-white/10 transition-[transform,box-shadow] duration-150",
              dragging === idx && "z-10 scale-105 shadow-card ring-2 ring-white/70",
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={p}
              alt={`${altPrefix}, photo ${idx + 1}`}
              draggable={false}
              className="pointer-events-none h-full w-full select-none object-cover"
            />
            {idx === 0 && (
              <span className="absolute left-1 top-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-medium text-white">
                Couverture
              </span>
            )}
            <button
              type="button"
              onClick={() => onChange(photos.filter((_, j) => j !== idx))}
              aria-label={`Retirer la photo ${idx + 1}`}
              className={cn(btn, "absolute right-1 top-1")}
            >
              <X className="h-3.5 w-3.5" />
            </button>
            {photos.length > 1 && (
              <div className="absolute inset-x-1 bottom-1 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => move(idx, idx - 1)}
                  disabled={idx === 0}
                  aria-label={`Avancer la photo ${idx + 1}`}
                  className={btn}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onPointerDown={onPointerDown(idx)}
                  onPointerMove={onPointerMove}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  onLostPointerCapture={endDrag}
                  aria-label={`Glisser pour déplacer la photo ${idx + 1}`}
                  tabIndex={-1}
                  className={cn(btn, "cursor-grab touch-none active:cursor-grabbing")}
                >
                  <GripVertical className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => move(idx, idx + 1)}
                  disabled={idx === photos.length - 1}
                  aria-label={`Reculer la photo ${idx + 1}`}
                  className={btn}
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        ))}
        {children}
      </div>
      {photos.length > 1 && (
        <p className="mt-1.5 text-[11px] text-white/40">
          Glissez une photo par sa poignée, ou utilisez les flèches, pour choisir l&apos;ordre.
          La première est la photo de couverture de l&apos;annonce.
        </p>
      )}
    </>
  );
}
