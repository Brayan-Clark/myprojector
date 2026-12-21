import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Channel, invoke } from "@tauri-apps/api/core";
import { Download, Search, X, Youtube } from "lucide-react";
import { youtubeId } from "../lib/onlineVideo";
import { newItemId } from "../lib/items";

type Version = { version: string; size: number };
type Hit = { id: string; title: string; channel?: string };
export function VideoPicker({
  initial,
  close,
  add,
  replace,
}: {
  initial: string;
  replace: boolean;
  close: () => void;
  add: (item: object) => void;
}) {
  const [query, setQuery] = useState(initial);
  const [hits, setHits] = useState<Hit[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [local, setLocal] = useState<Version | null>(null);
  const [latest, setLatest] = useState<Version | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    invoke<Version | null>("video_tool_status", { online: false })
      .then((v) => {
        if (active) setLocal(v);
      })
      .catch((e) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, []);

  async function manage(install: boolean) {
    if (busy) return;
    setError("");
    setBusy(install ? "Installation de yt-dlp…" : "Vérification sur GitHub…");
    try {
      if (install) {
        const channel = new Channel<number>();
        channel.onmessage = setProgress;
        setProgress(0);
        const version = await invoke<Version>("install_video_tool", {
          progress: channel,
        });
        setLocal(version);
        setLatest(version);
      } else {
        setLatest(await invoke<Version>("video_tool_status", { online: true }));
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setProgress(null);
      setBusy("");
    }
  }
  const id = youtubeId(query);
  const results = id
    ? [{ id, title: "Vidéo YouTube · " + id, channel: "" }]
    : hits;

  async function search() {
    if (busy || id || !query.trim()) return;
    if (!local)
      return setError(
        "Installez yt-dlp pour rechercher par titre ou collez un lien pour la lecture en ligne.",
      );
    if (/^https?:/i.test(query.trim()))
      return setError("Lien YouTube non reconnu. Collez une adresse de vidéo.");
    setError("");
    setBusy("Recherche sur YouTube…");
    try {
      const data = await invoke<Hit[]>("search_youtube", { query });
      setHits(data);
      if (!data.length)
        setError("Aucune vidéo trouvée. Essayez un autre titre.");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy("");
    }
  }

  async function choose(hit: Hit, offline: boolean) {
    if (busy) return;
    if (offline && !local)
      return setError("Installez yt-dlp pour préparer une vidéo hors ligne.");
    setError("");
    try {
      if (offline) setBusy("Téléchargement de « " + hit.title + " »…");
      const lyrics = offline
        ? await invoke<string>("download_youtube", { id: hit.id })
        : hit.id;
      add({
        id: newItemId(),
        title: hit.title,
        lyrics,
        number: offline ? "🎬" : "📺",
        type: offline ? "video" : "youtube",
        youtubeSource: hit.id,
      });
      close();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy("");
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] grid place-items-center bg-black/75 p-4"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" && !busy) close();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="YouTube"
        className="max-h-[90vh] w-full max-w-xl overflow-auto rounded-2xl border border-indigo-300/20 bg-[#191d30] p-5 text-sm text-white shadow-2xl"
      >
        <header className="mb-4 flex items-center gap-3">
          <Youtube className="text-red-400" />
          <h2 className="flex-1 text-lg font-semibold">
            YouTube dans l’agenda
          </h2>
          <button disabled={!!busy} onClick={close} aria-label="Fermer">
            <X size={18} />
          </button>
        </header>
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-indigo-300/15 bg-indigo-400/10 p-3 text-xs">
          <div className="min-w-44 flex-1">
            <strong>
              yt-dlp · {local ? local.version : "Version portable"}
            </strong>
            <p className="mt-1 text-indigo-200">
              {latest && local && latest.version === local.version
                ? "À jour"
                : latest
                  ? `Version ${latest.version} · ${Math.ceil(latest.size / 1048576)} Mo`
                  : local
                    ? "Installé dans MyProjector"
                    : "Recherche et téléchargement · GitHub officiel"}
            </p>
          </div>
          {local && (
            <button
              disabled={!!busy}
              className="rounded-lg px-2 py-2 hover:bg-white/10"
              onClick={() => manage(false)}
            >
              Vérifier
            </button>
          )}
          {(!local || latest) && (
            <button
              disabled={!!busy}
              className="rounded-lg bg-indigo-600 px-3 py-2 font-semibold hover:bg-indigo-500 disabled:opacity-50"
              onClick={() => manage(true)}
            >
              {!local
                ? "Installer"
                : latest?.version === local.version
                  ? "Réinstaller"
                  : "Mettre à jour"}
            </button>
          )}
          {progress !== null && (
            <progress
              className="w-full accent-indigo-400"
              max={100}
              value={progress}
              aria-label="Installation de yt-dlp"
            />
          )}
        </div>
        {!replace && (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void search();
            }}
          >
            <input
              autoFocus
              disabled={!!busy}
              className="min-w-0 flex-1 rounded-lg bg-black/30 px-3 py-2"
              maxLength={300}
              placeholder="Titre, chaîne ou lien YouTube"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setError("");
                setHits([]);
              }}
            />
            <button
              disabled={!!busy || !!id || !query.trim()}
              className="flex items-center gap-2 rounded-lg bg-indigo-600 px-3 disabled:opacity-50"
            >
              <Search size={15} /> Rechercher
            </button>
          </form>
        )}
        <p className="my-3 text-xs leading-relaxed text-indigo-100">
          Un lien suffit pour la lecture en ligne. Certains téléchargements
          nécessitent FFmpeg et Deno ou Node.js. Téléchargez uniquement les
          vidéos autorisées (720p, 500 Mo maximum). Une vidéo hors ligne est
          effacée au retrait de l’agenda. Utilisez « Garder une copie » avant le
          retrait pour la conserver.
        </p>
        {busy && (
          <div className="my-3 flex items-center gap-2 text-emerald-300">
            <p role="status" className="flex-1">
              {busy}
            </p>
            {busy.startsWith("Téléchargement") && (
              <button
                className="rounded bg-white/10 p-2"
                onClick={() =>
                  invoke("cancel_youtube").catch((e) => setError(String(e)))
                }
              >
                Annuler
              </button>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="my-3 break-words text-amber-300">
            {error}
          </p>
        )}
        {results.map((hit) => (
          <article key={hit.id} className="border-t border-white/10 py-3">
            <strong>{hit.title}</strong>
            <div className="text-xs text-gray-400">{hit.channel}</div>
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <button
                disabled={!!busy}
                className="flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 hover:bg-indigo-500"
                onClick={() => choose(hit, true)}
              >
                <Download size={14} /> Télécharger hors ligne
              </button>
              {!replace && (
                <button
                  disabled={!!busy}
                  className="rounded-lg bg-white/10 px-3 py-2 hover:bg-white/20"
                  onClick={() => choose(hit, false)}
                >
                  Ajouter en ligne
                </button>
              )}
            </div>
          </article>
        ))}
      </section>
    </div>,
    document.body,
  );
}
