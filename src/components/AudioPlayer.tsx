import { cueAt } from "../lib/events";
import { useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  AlertCircle,
  Check,
  Download,
  Gauge,
  Loader2,
  Music2,
  Pause,
  Play,
  Repeat,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  WifiOff,
} from "lucide-react";
import type { HymnChoice } from "../lib/library";
import { trackForSong, type TrackRef } from "../lib/audioTrack";

type Status = "idle" | "loading" | "playing" | "paused" | "error";

const SPEEDS = [0.75, 1, 1.25, 1.5];

const fmt = (s: number) => {
  if (!isFinite(s) || s < 0) return "0:00";
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
};

export type PlaybackSync = {
  count: number;
  autoStart: boolean;
  next?: () => void;
  project: (index: number) => void;
  save: (file: string, cues: number[]) => void;
  locked: boolean;
};
type PlayerProps = {
  sync: PlaybackSync;
  song: any;
  onChoose: (filename: string) => void;
};

export function AudioPlayer({ sync, song, onChoose }: PlayerProps) {
  const ref = useMemo(() => trackForSong(song), [song]);
  if (!ref) return null;
  return (
    <SongPlayer
      sync={sync}
      key={
        song.id + "/" + ref.collection + "/" + (ref.hymnNumber || ref.filename)
      }
      song={song}
      onChoose={onChoose}
      base={ref}
    />
  );
}

function SongPlayer({
  sync,
  song,
  onChoose,
  base,
}: PlayerProps & { base: TrackRef }) {
  const [choices, setChoices] = useState<HymnChoice[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [open, setOpen] = useState(false);
  const portable =
    typeof song.portableAudio === "string" && !!song.portableAudio;
  const hymn = base.hymnNumber;

  useEffect(() => {
    if (!hymn || portable) return;
    let active = true;
    import("../lib/library")
      .then(async (lib) => {
        if (attempt) await lib.fetchPlaybackTracks(base.collection);
        if (active) return lib.loadHymnChoices(base.collection, hymn);
      })
      .then((rows) => {
        if (active && rows) setChoices(rows);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [hymn, base.collection, portable, attempt]);

  if (hymn && !portable && !choices?.length) {
    if (!failed && !choices)
      return (
        <span className="flex items-center gap-1 text-xs text-indigo-200">
          <Loader2 size={14} className="animate-spin" /> Playback
        </span>
      );
    return (
      <button
        className="text-xs text-gray-400 hover:text-white"
        title="Actualiser le catalogue audio"
        onClick={() => {
          setFailed(false);
          setChoices(null);
          retry((n) => n + 1);
        }}
      >
        {failed ? "Playback · Réessayer" : "Aucun playback"}
      </button>
    );
  }

  const choice =
    choices?.find(
      (c) => c.filename === (song.playbackFile || song.accompaniment?.filename),
    ) ||
    choices?.find((c) => c.path) ||
    choices?.[0];
  const track = choice
    ? {
        ...base,
        filename: choice.filename,
        label: choice.title,
        directUrl: choice.url || null,
      }
    : base;
  const updatePath = (path?: string) =>
    setChoices(
      (rows) =>
        rows?.map((c) =>
          c.filename === track.filename ? { ...c, path } : c,
        ) || null,
    );
  return (
    <Controls
      sync={{
        ...sync,
        autoStart:
          sync.autoStart &&
          (!song.playbackFile || song.playbackFile === choice?.filename),
      }}
      updatePath={updatePath}
      key={track.filename}
      song={song}
      track={track}
      open={open}
      setOpen={setOpen}
      choices={choices || []}
      onChoose={onChoose}
    />
  );
}

function Controls({
  sync,
  song,
  updatePath,
  track,
  choices,
  onChoose,
  open,
  setOpen,
}: PlayerProps & {
  updatePath: (path?: string) => void;
  track: TrackRef;
  choices: HymnChoice[];
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const volumeKey = "volume/" + track.collection + "/" + track.filename;
  const [volume, setVolume] = useState(() =>
    Math.min(1, Math.max(0, Number(localStorage.getItem(volumeKey) ?? 1))),
  );
  const [chain, chainPlay] = useState(sync.autoStart);
  const [fade, fadePlay] = useState(localStorage.getItem("fadePlay") === "1");
  const [countdown, count] = useState(0);
  const generation = useRef(0);
  const [follow, followTrack] = useState(false);
  const saved = song.cues?.[track.filename];
  const marks: number[] =
    Array.isArray(saved) &&
    saved.every(
      (n, i) => Number.isFinite(n) && n >= 0 && (!i || n > saved[i - 1]),
    )
      ? saved
      : [];
  const last = useRef(-1);
  const currentSync = useRef({ marks, sync });
  currentSync.current = { marks, sync };
  useEffect(() => {
    if (!follow) return;
    const el = audioRef.current;
    if (!el) return;
    last.current = -1;
    const update = () => {
      if (el.paused) return;
      const { marks, sync } = currentSync.current;
      const index = cueAt(marks, el.currentTime);
      if (last.current === index) return;
      last.current = index;
      if (index >= 0 && index < sync.count) sync.project(index);
    };
    const cancel = () => followTrack(false);
    el.addEventListener("timeupdate", update);
    window.addEventListener("manual-slide", cancel);
    return () => {
      el.removeEventListener("timeupdate", update);
      window.removeEventListener("manual-slide", cancel);
    };
  }, [follow]);
  async function shareCues(exporting: boolean) {
    try {
      setMessage(null);
      const { exchangeCues } = await import("../lib/cueFile");
      const times = await exchangeCues(
        {
          collection: track.collection,
          filename: track.filename,
          slides: sync.count,
        },
        marks,
        exporting,
      );
      if (times && audioRef.current) {
        followTrack(false);
        sync.save(track.filename, times);
      }
    } catch (e) {
      setMessage(String(e));
    }
  }
  const mark = () => {
    const time = audioRef.current?.currentTime ?? 0;
    if (marks.length < sync.count && time > (marks[marks.length - 1] ?? -1))
      sync.save(track.filename, [...marks, time]);
  };
  useEffect(() => {
    if (!open || !track.hymnNumber || sync.locked) return;
    function key(e: KeyboardEvent) {
      if (
        e.altKey &&
        e.code === "KeyR" &&
        !e.repeat &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        mark();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [loop, setLoop] = useState(false);

  const [installed, setInstalled] = useState(false);
  const [dlProgress, setDlProgress] = useState<number | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const loadedFor = useRef<string | null>(null);

  const trackKey =
    song?.portableAudio || `${track.collection}/${track.filename}`;

  /**
   * Remet l'élément à l'état vierge.
   *
   * Indispensable : retirer l'attribut `src` ne suffit pas. Tant que `load()`
   * n'est pas appelé, WebKitGTK conserve la ressource ET la position de lecture
   * précédentes — la piste suivante démarrait donc au temps où la précédente
   * s'était arrêtée (un Genèse 1 qui commence au verset 21).
   */
  const resetElement = (el: HTMLAudioElement) => {
    try {
      el.pause();
      el.removeAttribute("src");
      el.load();
      el.currentTime = 0;
    } catch (e) {
      console.warn("AudioPlayer: réinitialisation partielle", e);
    }
  };

  /** Charge une source et garantit un démarrage à 0:00. */
  const loadFromStart = (el: HTMLAudioElement, src: string) =>
    new Promise<void>((resolve) => {
      const onReady = () => {
        el.removeEventListener("loadedmetadata", onReady);
        // La position ne peut être fixée de façon fiable qu'une fois les
        // métadonnées connues (avant, WebKit ignore l'affectation).
        try {
          if (el.currentTime > 0.1) el.currentTime = 0;
        } catch {
          /* ignoré */
        }
        resolve();
      };
      el.addEventListener("loadedmetadata", onReady);
      el.src = src;
      el.load();
      // Filet de sécurité : on ne bloque pas la lecture si l'événement tarde.
      window.setTimeout(() => {
        el.removeEventListener("loadedmetadata", onReady);
        resolve();
      }, 4000);
    });

  /**
   * Le panneau est-il ouvert ?
   *
   * `timeupdate` est émis quatre fois par seconde : y attacher un `setState`
   * faisait donc re-rendre ce composant quatre fois par seconde pendant toute
   * la durée d'un cantique, y compris quand la barre de progression n'est pas
   * à l'écran. Sur un processeur à deux coeurs qui décode déjà une vidéo de
   * fond, ce travail inutile se paie en saccades. On ne suit la position que
   * lorsque quelqu'un la regarde.
   */
  const openRef = useRef(false);
  useEffect(() => {
    openRef.current = open;
    // À la réouverture, on resynchronise : la position a avancé sans nous.
    if (open && audioRef.current) setTime(audioRef.current.currentTime);
  }, [open]);

  // --- élément audio unique -------------------------------------------------
  useEffect(() => {
    const el = new Audio();
    el.preload = "none";
    const onTime = () => {
      if (openRef.current) setTime(el.currentTime);
    };
    const onMeta = () => setDuration(el.duration || 0);
    const onEnd = () => {
      setStatus(el.loop ? "playing" : "idle");
    };
    const onErr = () => {
      setStatus("error");
      setMessage("Lecture impossible : source illisible.");
    };
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("loadedmetadata", onMeta);
    el.addEventListener("ended", onEnd);
    el.addEventListener("error", onErr);
    audioRef.current = el;
    return () => {
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("loadedmetadata", onMeta);
      el.removeEventListener("ended", onEnd);
      el.removeEventListener("error", onErr);
      resetElement(el);
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    function ended() {
      if (chain && !el?.loop && !document.querySelector("dialog[open]"))
        sync.next?.();
    }
    function adjust() {
      if (!el || !isFinite(el.duration)) return;
      el.volume = fade
        ? volume *
          Math.max(
            0,
            Math.min(
              1,
              el.currentTime / 1.5,
              (el.duration - el.currentTime) / 1.5,
            ),
          )
        : volume;
    }
    el.addEventListener("ended", ended);
    el.addEventListener("timeupdate", adjust);
    return () => {
      el.removeEventListener("ended", ended);
      el.removeEventListener("timeupdate", adjust);
    };
  }, [chain, fade, sync, volume]);
  // Réglages appliqués à chaud.
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);
  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = muted;
  }, [muted]);
  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate]);
  useEffect(() => {
    if (audioRef.current) audioRef.current.loop = loop;
  }, [loop]);

  // Chaque piste possède son propre lecteur, démonté au changement de piste.
  useEffect(() => {
    let alive = true;
    if (song.portableAudio) {
      setInstalled(true);
      return;
    }
    if (choices.length) {
      setInstalled(
        choices.some((c) => c.filename === track.filename && !!c.path),
      );
      return;
    }
    import("../lib/library")
      .then((lib) => lib.listInstalled("audio", track.collection))
      .then((files) => {
        if (alive)
          setInstalled(files.some((f) => f.filename === track.filename));
      })
      .catch(() => {
        if (alive) setInstalled(false);
      });
    return () => {
      alive = false;
    };
  }, [trackKey]);

  // Progression du téléchargement.
  useEffect(() => {
    let un: (() => void) | undefined;
    let disposed = false;
    listen<{ id: string; received: number; total: number }>(
      "library_download_progress",
      (e) => {
        if (trackKey && e.payload.id === trackKey) {
          setDlProgress(
            e.payload.total > 0
              ? Math.round((e.payload.received / e.payload.total) * 100)
              : 0,
          );
        }
      },
    ).then((u) => {
      if (disposed) u();
      else un = u;
    });
    return () => {
      disposed = true;
      un?.();
    };
  }, [trackKey]);

  /** Source lisible : local d'abord, flux ensuite. */
  const resolveSource = async (): Promise<string | null> => {
    try {
      const { listInstalled } = await import("../lib/library");
      const { cleanUrl } = await import("../lib/media");
      if (typeof song?.portableAudio === "string") {
        const url = cleanUrl(song.portableAudio);
        if (url?.startsWith("http://127.0.0.1:")) {
          setIsOffline(true);
          return url;
        }
      }
      const files = await listInstalled("audio", track.collection);
      const local = files.find((f) => f.filename === track.filename);
      if (local) {
        const url = cleanUrl(local.path);
        if (url) {
          setIsOffline(true);
          return url;
        }
      }
    } catch (e) {
      console.warn("AudioPlayer: recherche locale impossible", e);
    }

    const url = track.directUrl;
    if (!url) {
      setMessage(
        "Audio introuvable — télécharge-le pour l'utiliser hors ligne.",
      );
      return null;
    }
    // Relais local par tranches : la lecture démarre tout de suite au lieu
    // d'attendre le téléchargement complet de la piste (voir `relay_audio`).
    // Pour une utilisation pendant le culte, le bouton « Télécharger pour le
    // hors ligne » reste la bonne réponse — c'est lui qui garantit l'absence
    // de coupure, pas la mise en cache implicite d'une écoute.
    const { audioRelayUrl } = await import("../lib/media");
    setIsOffline(false);
    return audioRelayUrl(url);
  };

  const toggle = async () => {
    const el = audioRef.current;
    if (!el || status === "loading") return;
    const token = ++generation.current;
    count(0);
    setOpen(true);
    try {
      if (status === "playing") {
        el.pause();
        setStatus("paused");
        return;
      }
      if (status === "paused" && loadedFor.current === trackKey) {
        await el.play();
        setStatus("playing");
        return;
      }
      setStatus("loading");
      setMessage(null);
      const src = await resolveSource();
      if (el !== audioRef.current || generation.current !== token) return;
      if (!src) {
        setStatus("error");
        return;
      }
      await loadFromStart(el, src);
      if (el !== audioRef.current || generation.current !== token) return;
      el.volume = fade ? 0 : volume;
      el.muted = muted;
      el.playbackRate = rate;
      el.loop = loop;
      await el.play();
      setTime(el.currentTime);
      loadedFor.current = trackKey;
      setStatus("playing");
      setOpen(true);
    } catch (e) {
      console.warn("AudioPlayer: lecture refusée", e);
      setStatus("error");
      setMessage(
        `Lecture impossible : ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  };

  const stop = () => {
    const el = audioRef.current;
    if (!el) return;
    generation.current++;
    count(0);
    followTrack(false);
    el.pause();
    try {
      el.currentTime = 0;
    } catch {
      /* métadonnées absentes */
    }
    setTime(0);
    setStatus("idle");
  };

  useEffect(() => {
    if (!sync.autoStart) return;
    const timer = setTimeout(() => {
      if (!document.querySelector("dialog[open]")) void toggle();
    }, 150);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!countdown) return;
    const timer = setTimeout(
      () => (countdown === 1 ? void toggle() : count(countdown - 1)),
      1000,
    );
    return () => clearTimeout(timer);
  }, [countdown]);
  const seek = (v: number) => {
    const el = audioRef.current;
    if (!el || !isFinite(el.duration)) return;
    el.currentTime = v;
    setTime(v);
  };

  const downloadOffline = async () => {
    setMessage(null);
    const url = track.directUrl;
    if (!url) {
      setMessage("Impossible de retrouver l'URL de cette piste.");
      return;
    }
    setDlProgress(0);
    try {
      const { downloadFile } = await import("../lib/library");
      const path = await downloadFile({
        url,
        kind: "audio",
        filename: track.filename,
        id: trackKey!,
        collection: track.collection,
      });
      updatePath(path);
      setInstalled(true);
    } catch (e) {
      setMessage(
        `Téléchargement échoué : ${e instanceof Error ? e.message : String(e)}`,
      );
    } finally {
      setDlProgress(null);
    }
  };

  const removeOffline = async () => {
    try {
      const { removeInstalled } = await import("../lib/library");
      await removeInstalled("audio", track.filename, track.collection);
      updatePath();
      setInstalled(false);
    } catch (e) {
      setMessage(
        `Suppression impossible : ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  };

  return (
    <div className="relative flex shrink-0 items-center gap-0.5">
      <button
        onClick={toggle}
        disabled={status === "loading"}
        title={status === "playing" ? "Pause" : `Lire l'audio — ${track.label}`}
        className={`flex items-center gap-1.5 rounded-l px-2.5 py-1 text-xs font-semibold transition ${
          status === "playing"
            ? "bg-emerald-600 text-white hover:bg-emerald-500"
            : status === "error"
              ? "bg-[#202225] text-red-400 hover:bg-[#282a2e]"
              : "bg-[#202225] text-gray-300 hover:bg-[#282a2e] hover:text-white"
        }`}
      >
        {status === "loading" ? (
          <Loader2 size={12} className="animate-spin" />
        ) : status === "playing" ? (
          <Pause size={12} />
        ) : status === "error" ? (
          <AlertCircle size={12} />
        ) : (
          <Play size={12} />
        )}
        {track.hymnNumber ? (
          "Playback"
        ) : (
          <Music2 size={12} className="opacity-60" />
        )}
      </button>

      <button
        onClick={() => setOpen(!open)}
        title="Options de lecture"
        className={`rounded-r px-1.5 py-1 text-xs transition ${
          open
            ? "bg-[#5865f2] text-white"
            : "bg-[#202225] text-gray-400 hover:bg-[#282a2e] hover:text-white"
        }`}
      >
        {choices.length > 1 ? choices.length + " ▾" : "⋯"}
      </button>

      {installed && (
        <span title="Disponible hors ligne" className="ml-1 text-emerald-500">
          <Check size={12} />
        </span>
      )}
      {!installed && status === "playing" && !isOffline && (
        <span title="Lecture en ligne" className="ml-1 text-amber-500">
          <WifiOff size={12} />
        </span>
      )}

      {open && (
        <div className="absolute left-1/2 -translate-x-1/2 top-full z-50 mt-2 max-h-[70vh] overflow-y-auto w-80 rounded-lg border border-[#202225] bg-[#2f3136] p-3 shadow-2xl shadow-black/50">
          {track.hymnNumber && (
            <details className="text-xs text-indigo-200 mb-2">
              <summary className="cursor-pointer">
                Synchronisation · {marks.length}/{sync.count}
              </summary>
              <p className="my-2">
                Pendant la lecture, marquez le début de chaque diapo avec Alt +
                R. Les repères suivent la piste dans l’agenda.
              </p>
              <div className="flex gap-3">
                <button
                  disabled={sync.locked || marks.length >= sync.count}
                  onClick={mark}
                >
                  Marquer {fmt(time)}
                </button>
                <button
                  disabled={sync.locked || !marks.length}
                  onClick={() => sync.save(track.filename, marks.slice(0, -1))}
                >
                  Retirer le dernier
                </button>
              </div>
              <div className="my-2 flex justify-between">
                <button
                  disabled={sync.locked || status === "playing"}
                  onClick={() => shareCues(false)}
                >
                  Importer les repères
                </button>
                <button
                  disabled={!marks.length}
                  onClick={() => shareCues(true)}
                >
                  Exporter
                </button>
              </div>
              <div className="max-h-24 overflow-auto">
                {marks.map((t, i) => (
                  <label key={i} className="block">
                    Diapo {i + 1} ·{" "}
                    <input
                      className="bg-black/40 w-20"
                      disabled={sync.locked}
                      type="number"
                      step=".1"
                      min={0}
                      value={Number(t.toFixed(2))}
                      onChange={(e) => {
                        const v = +e.target.value;
                        if (
                          v >= 0 &&
                          v > (marks[i - 1] ?? -1) &&
                          v < (marks[i + 1] ?? Infinity)
                        )
                          sync.save(
                            track.filename,
                            marks.map((n, j) => (j === i ? v : n)),
                          );
                      }}
                    />{" "}
                    s
                  </label>
                ))}
              </div>
              <label className="flex gap-2 my-2">
                <input
                  type="checkbox"
                  disabled={!marks.length}
                  checked={follow}
                  onChange={(e) => followTrack(e.target.checked)}
                />{" "}
                Projeter au rythme du playback
              </label>
            </details>
          )}
          {choices.length > 1 && (
            <label className="mb-3 block text-xs text-indigo-200">
              Choisir le playback
              <select
                className="mt-1 block w-full rounded bg-[#191d30] p-2 text-white"
                disabled={sync.locked || dlProgress !== null}
                value={track.filename}
                onChange={(e) => onChoose(e.target.value)}
              >
                {choices.map((c, i) => (
                  <option key={c.filename} value={c.filename}>
                    {i + 1} · {c.title}
                    {c.path ? " · Hors ligne" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p
            className="mb-2 truncate text-[11px] font-bold text-gray-200"
            title={track.label}
          >
            {track.label}
          </p>

          {track.hymnNumber && (
            <div className="flex flex-wrap gap-2 text-xs mb-2 text-indigo-100">
              {sync.next && (
                <label>
                  <input
                    type="checkbox"
                    checked={chain}
                    onChange={(e) => chainPlay(e.target.checked)}
                  />{" "}
                  Enchaîner les chants
                </label>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={fade}
                  onChange={(e) => {
                    fadePlay(e.target.checked);
                    localStorage.fadePlay = e.target.checked ? "1" : "0";
                  }}
                />{" "}
                Fondu
              </label>
              {status === "idle" && (
                <button onClick={() => count(countdown ? 0 : 3)}>
                  {countdown ? "Annuler · " + countdown : "Départ dans 3 s"}
                </button>
              )}
            </div>
          )}
          {/* Progression */}
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.5}
            value={time}
            onChange={(e) => seek(parseFloat(e.target.value))}
            disabled={!duration}
            className="h-1 w-full cursor-pointer accent-[#5865f2]"
          />
          <div className="mb-3 flex justify-between text-[10px] tabular-nums text-gray-500">
            <span>{fmt(time)}</span>
            <span>{fmt(duration)}</span>
          </div>

          {/* Transport */}
          <div className="mb-3 flex items-center gap-2">
            <button
              onClick={toggle}
              title={status === "playing" ? "Pause" : "Lire la piste"}
              className="rounded bg-[#5865f2] p-1.5 text-white transition hover:bg-[#4752c4]"
            >
              {status === "playing" ? <Pause size={13} /> : <Play size={13} />}
            </button>
            <button
              onClick={stop}
              title="Arrêter"
              className="rounded bg-[#202225] p-1.5 text-gray-300 transition hover:text-white"
            >
              <Square size={13} />
            </button>
            <button
              onClick={() => setLoop(!loop)}
              title="Lecture en boucle"
              className={`rounded p-1.5 transition ${loop ? "bg-emerald-600 text-white" : "bg-[#202225] text-gray-400 hover:text-white"}`}
            >
              <Repeat size={13} />
            </button>

            <div className="ml-auto flex items-center gap-1.5">
              <button
                onClick={() => setMuted(!muted)}
                title={muted ? "Rétablir le son" : "Couper le son"}
                className="text-gray-400 transition hover:text-white"
              >
                {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  setVolume(parseFloat(e.target.value));
                  try {
                    localStorage.setItem(volumeKey, e.target.value);
                  } catch {}
                  setMuted(false);
                }}
                className="h-1 w-16 cursor-pointer accent-[#5865f2]"
              />
            </div>
          </div>

          {/* Vitesse */}
          <div className="mb-3 flex items-center gap-1.5">
            <Gauge size={12} className="text-gray-500" />
            {SPEEDS.map((s) => (
              <button
                key={s}
                onClick={() => setRate(s)}
                className={`rounded px-2 py-0.5 text-[10px] font-bold transition ${
                  rate === s
                    ? "bg-[#5865f2] text-white"
                    : "bg-[#202225] text-gray-400 hover:text-white"
                }`}
              >
                {s}×
              </button>
            ))}
          </div>

          {/* Hors ligne */}
          <div className="border-t border-[#202225] pt-2">
            {dlProgress !== null ? (
              <div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full bg-[#5865f2] transition-[width]"
                    style={{ width: `${dlProgress}%` }}
                  />
                </div>
                <p className="mt-1 text-[10px] text-gray-400">
                  Téléchargement… {dlProgress} %
                </p>
              </div>
            ) : installed ? (
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-400">
                  <Check size={11} /> Disponible hors ligne
                </span>
                {!song.portableAudio && (
                  <button
                    onClick={removeOffline}
                    className="flex items-center gap-1 rounded px-2 py-1 text-[10px] text-gray-500 transition hover:bg-red-500/15 hover:text-red-400"
                  >
                    <Trash2 size={11} /> Retirer
                  </button>
                )}
              </div>
            ) : (
              <button
                onClick={downloadOffline}
                className="flex items-center gap-1.5 rounded bg-[#202225] px-2.5 py-1.5 text-[10px] font-bold text-gray-300 transition hover:bg-[#5865f2] hover:text-white"
              >
                <Download size={11} /> Télécharger pour le hors ligne
              </button>
            )}
          </div>

          {message && (
            <p className="mt-2 rounded border border-red-500/20 bg-red-500/10 p-2 text-[10px] leading-relaxed text-red-400">
              {message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
