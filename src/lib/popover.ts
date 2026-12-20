import { useLayoutEffect, useRef, useState } from "react";

/**
 * Bascule un panneau déroulant à droite de son bouton quand il déborderait de
 * la fenêtre.
 *
 * Les panneaux s'ouvrent naturellement vers la droite depuis leur bouton. Ceux
 * du dernier groupe de la barre d'outils — justement les réglages de fond —
 * sortaient donc de l'écran : la moitié des curseurs était inatteignable.
 *
 * La mesure a lieu après le rendu et avant l'affichage (`useLayoutEffect`),
 * pour qu'on ne voie jamais le panneau sauter d'un côté à l'autre.
 */
export function useFlipAlign(open: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [align, setAlign] = useState<"left" | "right">("left");

  useLayoutEffect(() => {
    if (!open) {
      setAlign("left");
      return;
    }
    const el = ref.current;
    if (!el) return;
    const anchor = el.parentElement;
    if (!anchor) return;
    const place = () => {
      const box = anchor.getBoundingClientRect();
      const width = el.getBoundingClientRect().width;
      const right = box.left + width > window.innerWidth - 10;
      setAlign(right ? "right" : "left");
      const x = right ? box.right - width : box.left;
      const left = Math.max(10, Math.min(x, window.innerWidth - width - 10));
      const y = box.bottom + 8;
      const top = Math.max(8, Math.min(y, window.innerHeight - 200));
      el.style.transform = `translate(${left - x}px,${top - y}px)`;
      el.style.maxHeight = `min(75vh, ${Math.max(120, window.innerHeight - top - 12)}px)`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open]);

  return [ref, align] as const;
}
