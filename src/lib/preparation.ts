import { trackForSong } from "./audioTrack";
import type { PlaylistItem } from "./items";
import { getSlides, type SplitOptions } from "./slides";

export function warnings(
  item: PlaylistItem,
  split: SplitOptions,
  lang: "fr" | "mg" | "en" = "fr",
): string[] {
  const tr = (fr: string, mg: string, en: string) =>
    lang === "fr" ? fr : lang === "mg" ? mg : en;
  if (!item.lyrics.trim())
    return [tr("Contenu vide", "Tsy misy votoaty", "Empty content")];
  if (item.type === "link" || item.type === "youtube")
    return [
      tr("Connexion Internet nécessaire", "Mila Internet", "Internet required"),
    ];
  if (["image", "document", "video", "audio"].includes(item.type || ""))
    return [];
  const slides = getSlides(item, split);
  const issues = [];
  if (slides.some((s) => s.length > split.maxChars || s.split("\n").length > 9))
    issues.push(
      tr(
        "Diapo longue, vérifier la lisibilité",
        "Andininy lava, jereo ny fahavakiany",
        "Long slide, check readability",
      ),
    );
  if (item.type === "bible") {
    const numbers = new Set(
      getSlides(item).map((s) => s.trim().match(/^\d+/)?.[0]),
    );
    for (const n of new Set([item.startVerse, item.endVerse]))
      if (n && !numbers.has(String(n)))
        issues.push(
          tr(
            "Verset introuvable • ",
            "Tsy hita ny andininy • ",
            "Verse not found • ",
          ) + n,
        );
  }
  return issues;
}

export function arrange(
  item: PlaylistItem,
  sequence: number[],
  id: string,
): PlaylistItem {
  const slides = getSlides(item);
  if (
    !sequence.length ||
    sequence.some((i) => !Number.isInteger(i) || !slides[i])
  )
    throw new Error("Sélectionnez des strophes valides.");
  const ref = trackForSong(item);
  return {
    ...(ref?.hymnNumber ? { accompaniment: {
      collection: ref.collection, number: ref.hymnNumber,
      filename: "playbackFile" in item ? item.playbackFile : undefined,
    }, number: ref.hymnNumber } : {}),
    id,
    title: item.title + " · Louange",
    type: "custom",
    lyrics: sequence.map((i) => slides[i]).join("\n\n"),
  };
}

export type Snapshot = { time: number; items: PlaylistItem[] };
function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("myprojector-history", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("agenda", { keyPath: "time" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Une transaction par modification, dix versions locales au maximum.
export async function historyOfServices(save?: Snapshot): Promise<Snapshot[]> {
  const db = await database();
  try {
    return await new Promise<Snapshot[]>((resolve, reject) => {
      const tx = db.transaction("agenda", save ? "readwrite" : "readonly");
      const store = tx.objectStore("agenda");
      let result: Snapshot[] = [];
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      if (save) {
        store.put(save);
        const keys = store.getAllKeys();
        keys.onsuccess = () =>
          keys.result.slice(0, -10).forEach((k) => store.delete(k));
      } else {
        const all = store.getAll();
        all.onsuccess = () => {
          result = all.result.reverse();
        };
      }
    });
  } finally {
    db.close();
  }
}
