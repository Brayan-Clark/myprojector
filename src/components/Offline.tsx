import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { trackForSong } from "../lib/audioTrack";
import { downloadFile, loadHymnChoices, listInstalled } from "../lib/library";
import { cleanUrl } from "../lib/media";
import type { PlaylistItem } from "../lib/items";

type Task = {
  item: PlaylistItem;
  label: string;
  key?: string;
  run?: () => Promise<void>;
  selected?: boolean;
};
async function checkFile(path: string) {
  const url = cleanUrl(path);
  if (
    !url?.startsWith("http://127.0.0.1:") &&
    !url?.startsWith("/backgrounds/")
  )
    throw Error("Source externe à vérifier");
  const r = await fetch(url, {
    method: "HEAD",
    signal: AbortSignal.timeout?.(7000),
  });
  if (!r.ok || r.headers.get("content-length") === "0")
    throw Error("Fichier absent ou vide");
}
async function check(
  item: PlaylistItem,
  replace: (a: PlaylistItem, b: PlaylistItem) => void,
): Promise<Task> {
  const ref = trackForSong(item);
  const row = item as PlaylistItem & {
    portableAudio?: string;
    playbackFile?: string;
  };
  if (row.portableAudio) await checkFile(row.portableAudio);
  else if (ref) {
    const collection = ref.collection;
    const choices = ref.hymnNumber
      ? await loadHymnChoices(collection, ref.hymnNumber)
      : [];
    const picked = row.playbackFile || row.accompaniment?.filename;
    const choice = picked
      ? choices.find((c) => c.filename === picked)
      : choices.find((c) => c.path) || choices[0];
    const filename = choice?.filename || ref.filename;
    const file = ref.hymnNumber
      ? choice?.path
      : (await listInstalled("audio", collection)).find(
          (f) => f.filename === filename,
        )?.path;
    if (file) await checkFile(file);
    else {
      const url = choice?.url || ref.directUrl;
      if (!url)
        return {
          item,
          label: picked
            ? "Piste sélectionnée absente"
            : "Texte seul · pas de piste publiée",
        };
      return {
        item,
        key: collection + "/" + filename,
        label: choice?.title || ref.label,
        selected: true,
        run: async () => {
          await checkFile(
            await downloadFile({
              url,
              filename,
              collection,
              kind: "audio",
              id: collection + "/" + filename,
            }),
          );
        },
      };
    }
  } else if (item.type === "youtube") {
    return {
      item,
      label: "YouTube · cocher si le téléchargement est autorisé",
      run: async () => {
        const lyrics = await invoke<string>("download_youtube", {
          id: item.lyrics,
        });
        const video = {
          ...item,
          type: "video" as const,
          lyrics,
          youtubeSource: item.lyrics,
        };
        replace(item, video);
        await checkFile(lyrics);
      },
    };
  } else if (
    item.type === "link" ||
    (item.type === "markdown" && /https?:\/\//.test(item.lyrics))
  )
    return { item, label: "Connexion à prévoir" };
  else if (["audio", "video", "image", "document"].includes(item.type || ""))
    await checkFile(item.lyrics);
  else if (!item.lyrics.trim()) return { item, label: "Repère sans contenu" };
  return { item, label: "Disponible hors ligne" };
}
export default function Offline({
  items,
  replace,
  pending,
  themeFor,
}: {
  items: PlaylistItem[];
  pending: (value: boolean) => void;
  replace: (a: PlaylistItem, b: PlaylistItem) => void;
  themeFor: (a: PlaylistItem) => any;
}) {
  const [tasks, set] = useState<Task[]>([]),
    [status, msg] = useState(""),
    [busy, wait] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  async function scan() {
    wait(true);
    set([]);
    const done: Task[] = [];
    const backgrounds = new Set<string>();
    for (const item of items) {
      if (!active.current) return;
      msg("Vérification · " + item.title);
      try {
        const bg = themeFor(item)?.bgImage;
        if (bg && !backgrounds.has(bg)) {
          backgrounds.add(bg);
          try {
            await checkFile(bg);
          } catch {
            done.push({ item, label: "Fond absent ou en ligne" });
          }
        }
        const videos = (
          item as PlaylistItem & { slideVideos?: { path: string }[] }
        ).slideVideos;
        if (Array.isArray(videos))
          for (const video of videos) await checkFile(video.path);
        done.push(await check(item, replace));
      } catch (e) {
        done.push({ item, label: String(e) });
      }
    }
    set(done);
    wait(false);
    msg(done.filter((t) => t.run).length + " téléchargement(s) proposé(s)");
  }
  async function run() {
    wait(true);
    pending(true);
    const completed = new Set<string>();
    for (const t of tasks) {
      if (!t.run || !t.selected) continue;
      msg("Téléchargement · " + t.item.title);
      try {
        if (!t.key || !completed.has(t.key)) await t.run();
        if (t.key) completed.add(t.key);
        set((old) =>
          old.map((x) =>
            x === t ? { item: t.item, label: "Disponible hors ligne" } : x,
          ),
        );
      } catch (e) {
        set((old) =>
          old.map((x) => (x === t ? { ...x, label: String(e) } : x)),
        );
      }
    }
    wait(false);
    pending(false);
    msg("Traitement terminé. Vérifiez les lignes restantes.");
  }
  return (
    <fieldset disabled={busy}>
      <h2>Prêt hors ligne</h2>
      <p>
        Contrôlez les fichiers locaux et les fonds. Seules les pistes choisies
        et les vidéos cochées seront téléchargées. La taille des fichiers
        distants est inconnue.
      </p>
      <div className="evline">
        <button onClick={scan}>Analyser l’agenda</button>
        <button
          className="accent"
          disabled={!tasks.some((t) => t.run && t.selected)}
          onClick={run}
        >
          Télécharger la sélection
        </button>
      </div>
      <p role="status">{status}</p>
      {tasks.map((t, i) => (
        <label className="evline" key={i}>
          {t.run && (
            <input
              type="checkbox"
              checked={!!t.selected}
              onChange={() =>
                set(
                  tasks.map((x) =>
                    x === t ? { ...x, selected: !t.selected } : x,
                  ),
                )
              }
            />
          )}
          <strong>{t.item.title}</strong>
          <small>{t.label}</small>
        </label>
      ))}
    </fieldset>
  );
}
