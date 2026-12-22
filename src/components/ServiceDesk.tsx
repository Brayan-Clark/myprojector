import { useEffect, useRef, useState } from "react";
import { ProjectorMark } from "./ProjectorMark";
import "./desk.css";
import { invoke } from "@tauri-apps/api/core";
import { availableMonitors } from "@tauri-apps/api/window";
import { ask, save } from "@tauri-apps/plugin-dialog";
import {
  CheckCircle2,
  AlertTriangle,
  X,
  Search,
  ClipboardCheck,
  ListMusic,
  History,
  Monitor,
  ChevronRight,
  RefreshCw,
  PackageOpen,
  Undo2,
  Plus,
  Radio,
  BookOpen,
  Music,
  FileText,
  FolderClock,
  ArrowDown,
  ArrowUp,
  Globe,
  Info,
} from "lucide-react";
import {
  arrange,
  warnings,
  historyOfServices,
  type Snapshot,
} from "../lib/preparation";
import { getSlides, type SplitOptions } from "../lib/slides";
import { newItemId, type PlaylistItem, type SongItem } from "../lib/items";
import {
  buildService,
  defaultServiceFileName,
  serializeService,
} from "../lib/service";
import { listInstalled, type LibraryFile } from "../lib/library";
import { belongsToHymn, trackForSong } from "../lib/audioTrack";
import type { ThemeValue } from "../lib/themes";
import { cleanUrl } from "../lib/media";
import { fold } from "../lib/fold";
import { parseBibleRef, resolveBook } from "../lib/bibleRef";
import type { BibleHit } from "./BibleSearchResults";

const labels = {
  fr: [
    "Préparation",
    "Rechercher",
    "Vérifier",
    "Louange",
    "Sauvegardes",
    "Exporter le culte portable",
    "Mode PC modeste",
    "Fermer",
    "Ajouter à l’agenda",
    "Restaurer",
    "Ouvrir la sortie OBS",
  ],
  mg: [
    "Fanomanana",
    "Hikaroka",
    "Hanamarina",
    "Fiderana",
    "Tahiry",
    "Hamoaka ny fandaharana",
    "Solosaina miadana",
    "Hikatona",
    "Ampidirina ao amin’ny fandaharana",
    "Hamerina",
    "Hanokatra ny OBS",
  ],
  en: [
    "Preparation",
    "Search",
    "Check",
    "Worship",
    "Backups",
    "Export portable service",
    "Low-power mode",
    "Close",
    "Add to agenda",
    "Restore",
    "Open OBS output",
  ],
};
export type Language = keyof typeof labels;
type Props = {
  playlist: PlaylistItem[];
  active: PlaylistItem | null;
  split: SplitOptions;
  favorites: Record<string, string>;
  select: (item: PlaylistItem, category: string) => void;
  change: (items: PlaylistItem[]) => void;
  close: () => void;
  initial: number;
  lite: boolean;
  setLite: (value: boolean) => void;
  lang: Language;
  setLang: (lang: Language) => void;
  themeFor: (item: PlaylistItem) => ThemeValue;
  obs: () => Promise<void>;
};

export default function ServiceDesk({
  playlist,
  active,
  split,
  favorites,
  select,
  change,
  close,
  initial,
  lite,
  setLite,
  lang,
  setLang,
  obs,
  themeFor,
}: Props) {
  const collections = useRef(new Map<string, Promise<LibraryFile[]>>());
  async function audioFor(item: PlaylistItem) {
    if ((item as any).portableAudio) return (item as any).portableAudio;
    const ref = trackForSong(item);
    if (!ref) return undefined;
    if (!collections.current.has(ref.collection))
      collections.current.set(
        ref.collection,
        listInstalled("audio", ref.collection),
      );
    const files = await collections.current.get(ref.collection);
    const exact = files?.find(f => f.filename === ref.filename);
    if (exact || !ref.hymnNumber || item.accompaniment?.filename || ("playbackFile" in item && item.playbackFile)) return exact?.path;
    return files?.find(f => belongsToHymn(f.filename, ref.hymnNumber!))?.path;
  }
  const tr = (fr: string, mg: string, en: string) =>
    lang === "fr" ? fr : lang === "mg" ? mg : en;
  const [monitors, setMonitors] = useState<number | null>(null);
  const [onlyIssues, filterIssues] = useState(false);
  const [cursor, move] = useState(0);
  const [loading, setLoading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState(initial);
  const [message, report] = useState("");
  const [issues, setIssues] = useState<string[][]>([]);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [sequence, order] = useState<number[]>([]);
  const [query, search] = useState("");
  const [found, results] = useState<PlaylistItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [refresh, rerun] = useState(0);
  const cache = useRef(new Map<string, Promise<SongItem[]>>());
  const t = labels[lang];
  const slides =
    active &&
    (!active.type || ["hymnes", "custom", "text"].includes(active.type))
      ? getSlides(active)
      : [];
  useEffect(() => {
    if (tab === 1) input.current?.focus();
    if (area.current) area.current.scrollTop = 0;
  }, [tab]);
  useEffect(() => {
    area.current
      ?.querySelector("[data-selected=true]")
      ?.scrollIntoView({ block: "nearest" });
  }, [cursor]);
  const pick = (item: PlaylistItem) => {
    select(item, item.type === "bible" ? "bible" : "hymnes");
    close();
  };
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    if (initial === 1) input.current?.focus();
    return () => el.close();
  }, [initial]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    async function check() {
      collections.current.clear();
      const list = playlist.map((item) => warnings(item, split, lang));
      let index = 0;
      async function worker() {
        while (!cancelled && index < playlist.length) {
          const n = index++;
          const item = playlist[n];
          const paths: string[] = [
            "image",
            "document",
            "video",
            "audio",
          ].includes(item.type || "")
            ? [item.lyrics]
            : [];
          if (trackForSong(item)) {
            const audio = await audioFor(item).catch(() => null);
            if (audio) paths.push(audio);
            else
              list[n].push(
                tr(
                  "Piste facultative non téléchargée",
                  "Tsy voasintona ny feo fanampiny",
                  "Optional audio not downloaded",
                ),
              );
          }
          const videos = (item as any).slideVideos;
          if (Array.isArray(videos))
            for (const v of videos) paths.push(v?.path);
          for (const path of paths) {
            try {
              const url = cleanUrl(path);
              if (!url || !url.startsWith("http://127.0.0.1:")) {
                list[n].push(
                  tr(
                    "Média externe à vérifier",
                    "Hamarino ny rakitra ivelany",
                    "Check external media",
                  ),
                );
                continue;
              }
              const res = await fetch(url, {
                method: "HEAD",
                signal: controller.signal,
              });
              if (!res.ok || res.headers.get("content-length") === "0")
                throw Error();
            } catch {
              list[n].push(
                tr(
                  "Média absent ou vide",
                  "Rakitra banga na tsy hita",
                  "File missing or empty",
                ),
              );
            }
          }
        }
      }
      await Promise.all([worker(), worker(), worker()]);
      const screens = await availableMonitors().catch(() => null);
      if (!cancelled) {
        setIssues(list);
        setMonitors(screens?.length ?? null);
      }
    }
    function load(category: string, dbName: string) {
      const key = category + dbName;
      if (!cache.current.has(key))
        cache.current.set(
          key,
          invoke<SongItem[]>(
            category === "bible" ? "fetch_bible" : "fetch_hymns",
            { dbName },
          ),
        );
      return cache.current.get(key)!;
    }
    async function find() {
      const term = fold(query.trim());
      const matches = (s: PlaylistItem) =>
        String(s.number) === term ||
        fold(s.title).includes(term) ||
        (term.length > 2 &&
          ["hymnes", "text", "custom", "markdown"].includes(s.type || "") &&
          fold(s.lyrics).includes(term));
      const hits = playlist.filter(matches).slice(0, 25);
      if (!cancelled) results([...hits]);
      for (const category of ["hymnes", "bible"]) {
        const names = await invoke<string[]>("list_dbs", { category });
        const dbName = names.includes(favorites[category])
          ? favorites[category]
          : names[0];
        if (!dbName || cancelled) continue;
        if (category === "hymnes") {
          const songs = await load(category, dbName);
          hits.push(
            ...songs
              .filter(matches)
              .sort(
                (a, b) => Number(b.number === term) - Number(a.number === term),
              )
              .slice(0, 25),
          );
        } else {
          const ref = parseBibleRef(query.trim());
          if (ref) {
            const chapters = await load(category, dbName);
            const book = resolveBook(
              ref.bookAlias,
              [...new Set(chapters.map((c) => c.book || ""))],
              (b) => chapters.find((c) => c.book === b)?.abbr,
            );
            const chapter = chapters.find(
              (c) => c.book === book && c.number === ref.chapter,
            );
            if (chapter)
              hits.unshift({
                ...chapter,
                startVerse: ref.verseStart,
                endVerse: ref.verseEnd,
              });
          } else if (term.length >= 2 && !/^\d+$/.test(term)) {
            const verses = await invoke<BibleHit[]>("search_bible", {
              dbName,
              query,
              limit: 20,
            });
            if (verses.length && !cancelled) {
              const chapters = await load(category, dbName);
              for (const v of verses) {
                const chapter = chapters.find(
                  (c) => c.book === v.book && c.number === String(v.chapter),
                );
                if (chapter)
                  hits.push({ ...chapter, startVerse: String(v.verse) });
              }
            }
          }
        }
        if (!cancelled) results([...hits]);
      }
      if (!cancelled)
        report(
          hits.length
            ? ""
            : tr("Aucun résultat", "Tsy misy valiny", "Nothing found"),
        );
    }
    report("");
    setLoading(tab === 2 || tab === 4 || (tab === 1 && !!query.trim()));
    move(0);
    results([]);
    setIssues([]);
    const timer = setTimeout(
      async () => {
        try {
          if (tab === 1 && query.trim()) await find();
          if (tab === 2) {
            await check();
          }
          if (tab === 4) {
            const data = await historyOfServices();
            if (!cancelled) setSnapshots(data);
          }
        } catch (e) {
          if (!cancelled) report(String(e));
        } finally {
          if (!cancelled) setLoading(false);
        }
      },
      tab === 1 ? 240 : 0,
    );
    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [tab, query, playlist, split, favorites, refresh, lang]);

  async function pack() {
    setBusy(true);
    collections.current.clear();
    try {
      const path = await save({
        defaultPath: defaultServiceFileName().replace(".json", ".myprojector"),
        filters: [{ name: "MyProjector", extensions: ["myprojector"] }],
      });
      if (!path) return;
      report(tr("Copie des médias…", "Mandika rakitra…", "Copying media…"));
      const items = await Promise.all(
        playlist.map(async (item) => {
          const { textSettings, bgImage, bgFilters, transition, header } =
            themeFor(item);
          return {
            ...item,
            portableAudio: await audioFor(item),
            portableTheme: {
              textSettings,
              bgImage,
              bgFilters,
              transition,
              header,
            },
          };
        }),
      );
      await invoke("export_service", {
        path,
        content: serializeService(buildService(items)),
      });
      report(
        tr("Culte exporté • ", "Vita ny fandikana • ", "Service exported • ") +
          path,
      );
    } catch (e) {
      report(String(e));
    } finally {
      setBusy(false);
    }
  }
  const flagged = issues.filter((row) => row.length).length;
  const icons = [Search, ClipboardCheck, ListMusic, History];
  const sectionIcon = (item: PlaylistItem) =>
    item.type === "bible"
      ? BookOpen
      : item.type === "hymnes"
        ? Music
        : FileText;
  return (
    <dialog
      ref={dialog}
      lang={lang}
      aria-labelledby="desk-title"
      onCancel={close}
      onKeyDown={(e) => e.stopPropagation()}
      className="desk"
    >
      <header>
        <ProjectorMark />
        <div className="desk-title">
          <small>MyProjector</small>
          <h1 id="desk-title">{t[0]}</h1>
        </div>
        <label className="desk-language">
          <Globe size={15} />
          <select
            aria-label="Langue"
            value={lang}
            onChange={(e) => setLang(e.target.value as Language)}
          >
            <option value="fr">Français</option>
            <option value="mg">Malagasy</option>
            <option value="en">English</option>
          </select>
        </label>
        <button className="desk-close" aria-label={t[7]} onClick={close}>
          <X size={19} />
        </button>
      </header>
      <nav>
        {icons.map((Icon, i) => (
          <button
            key={i}
            aria-pressed={tab === i + 1}
            onClick={() => setTab(i + 1)}
          >
            <Icon size={16} />
            {t[i + 1]}
          </button>
        ))}
      </nav>
      <section ref={area}>
        {tab === 1 && (
          <>
            <label className="desk-input">
              <Search size={19} />
              <input
                ref={input}
                aria-label={t[1]}
                placeholder="Jao 3:16 · 125 · Fitiavana"
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  move(0);
                  results([]);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && found[cursor]) pick(found[cursor]);
                  if (
                    found.length &&
                    (e.key === "ArrowDown" || e.key === "ArrowUp")
                  ) {
                    e.preventDefault();
                    move(
                      (cursor +
                        (e.key === "ArrowDown" ? 1 : -1) +
                        found.length) %
                        found.length,
                    );
                  }
                }}
              />
              {query ? (
                <button
                  aria-label={tr("Effacer", "Fafao", "Clear")}
                  onClick={() => {
                    search("");
                    input.current?.focus();
                  }}
                >
                  <X size={16} />
                </button>
              ) : (
                <kbd>Ctrl K</kbd>
              )}
            </label>
            {!query.trim() ? (
              <div className="desk-blank">
                <h2>
                  {tr(
                    "Que souhaitez-vous préparer ?",
                    "Inona no tianao homanina ?",
                    "What would you like to prepare?",
                  )}
                </h2>
                <p>
                  {tr(
                    "Cherchez dans l’agenda, le recueil et la Bible favoris. Sans favori, la première base est utilisée.",
                    "Karohy ao amin’ny fandaharana sy ny fihirana ary ny Baiboly tianao.",
                    "Search the agenda and your favorite hymnal and Bible. The first available collection is used by default.",
                  )}
                </p>
                <div className="desk-examples">
                  {["125", "Jao 3:16", "Fitiavana"].map((v) => (
                    <button
                      key={v}
                      onClick={() => {
                        search(v);
                        input.current?.focus();
                      }}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="desk-hint">
                <ArrowUp size={13} />
                <ArrowDown size={13} />
                {tr("Naviguer", "Hifindra", "Navigate")} ·{" "}
                {tr(
                  "Entrée pour ouvrir l’aperçu",
                  "Entrée hijerena",
                  "Enter for preview",
                )}
              </div>
            )}
            {found.map((item, i) => {
              const Icon = sectionIcon(item);
              return (
                <button
                  key={i}
                  className="desk-row"
                  data-selected={cursor === i}
                  onClick={() => pick(item)}
                >
                  <Icon size={18} />
                  <span>
                    <b>
                      {item.title}
                      {item.type === "bible" && item.startVerse
                        ? " · " + item.startVerse
                        : ""}
                    </b>
                    <small>
                      {item.type === "bible" ? item.version : item.number}{" "}
                      {item.type === "hymnes" && item.book}
                    </small>
                  </span>
                  <ChevronRight size={15} />
                </button>
              );
            })}
          </>
        )}
        {tab === 2 && !loading && (
          <>
            <div className="desk-checks">
              <div
                className={monitors != null && monitors > 1 ? "ok" : "notice"}
              >
                <Monitor size={20} />
                <span>
                  {monitors == null
                    ? tr(
                        "Écrans indéterminés",
                        "Tsy fantatra ny efijery",
                        "Displays unknown",
                      )
                    : monitors > 1
                      ? tr(
                          "Second écran détecté",
                          "Misy efijery faharoa",
                          "Second display detected",
                        )
                      : tr(
                          "Aucun second écran détecté",
                          "Tsy misy efijery faharoa",
                          "No second display detected",
                        )}
                </span>
              </div>
              <button
                className={flagged ? "notice" : "ok"}
                aria-pressed={onlyIssues && flagged > 0}
                disabled={!flagged}
                onClick={() => filterIssues(!onlyIssues)}
              >
                {flagged ? (
                  <AlertTriangle size={19} />
                ) : (
                  <ClipboardCheck size={19} />
                )}
                <span>
                  {flagged
                    ? flagged +
                      " / " +
                      issues.length +
                      " " +
                      tr("à vérifier", "hohamarinina", "to review")
                    : issues.length
                      ? tr(
                          "Agenda vérifié",
                          "Voamarina ny fandaharana",
                          "Agenda checked",
                        )
                      : tr(
                          "Agenda vide",
                          "Tsy misy fandaharana",
                          "Empty agenda",
                        )}
                  {!!flagged && (
                    <small>
                      {onlyIssues
                        ? tr("Tout afficher", "Asehoy daholo", "Show all")
                        : tr(
                            "Voir les alertes",
                            "Asehoy ny olana",
                            "Show issues",
                          )}
                    </small>
                  )}
                </span>
              </button>
            </div>
            <div className="desk-heading">
              <h2>{tr("Ordre du culte", "Fandaharana", "Service order")}</h2>
              <button onClick={() => rerun(refresh + 1)}>
                <RefreshCw size={14} />
                {tr("Revérifier", "Hanamarina", "Recheck")}
              </button>
            </div>
            {!playlist.length && (
              <div className="desk-blank">
                <p>
                  {tr(
                    "Sélectionnez un chant ou un verset, puis ajoutez-le avec le bouton + de l’agenda.",
                    "Misafidiana hira na andininy ary ampidiro amin’ny bokotra +.",
                    "Choose a hymn or verse, then use + to add it to the agenda.",
                  )}
                </p>
                <button onClick={() => setTab(1)}>
                  <Search size={15} />
                  {t[1]}
                </button>
              </div>
            )}
            {issues.map((row, i) =>
              (!onlyIssues || !flagged || row.length > 0) && playlist[i] ? (
                <button
                  className="desk-row"
                  key={i}
                  onClick={() => pick(playlist[i])}
                >
                  <em>{String(i + 1).padStart(2, "0")}</em>
                  <span>
                    <b>{playlist[i].title}</b>
                    {!!row.length && (
                      <small className="notice">{row.join(" · ")}</small>
                    )}
                  </span>
                  {row.length ? (
                    <AlertTriangle size={17} className="notice" />
                  ) : (
                    <CheckCircle2 size={17} className="ok" />
                  )}
                  <ChevronRight size={14} />
                </button>
              ) : null,
            )}
            {!!playlist.length && (
              <div className="desk-pack">
                <p>
                  {tr(
                    "Inclut les fichiers locaux, les pistes téléchargées et le thème initial. Les liens restent en ligne.",
                    "Misy ny rakitra sy feo voasintona ary ny endrika. Mila Internet ny rohy.",
                    "Includes local files, downloaded audio and initial themes. Links still need internet.",
                  )}
                </p>
                <button className="desk-primary" disabled={busy} onClick={pack}>
                  <PackageOpen size={17} />
                  {t[5]}
                </button>
              </div>
            )}
          </>
        )}
        {tab === 3 &&
          (!slides.length ? (
            <div className="desk-blank">
              <ListMusic size={32} />
              <h2>
                {tr("Choisissez un chant", "Misafidiana hira", "Choose a hymn")}
              </h2>
              <p>
                {tr(
                  "Sélectionnez un chant ou un texte en régie pour préparer les strophes.",
                  "Misafidiana hira na lahatsoratra hanomanana ny andininy.",
                  "Select a hymn or text in the controls to arrange the verses.",
                )}
              </p>
              <button onClick={() => setTab(1)}>
                <Search size={16} />
                {t[1]}
              </button>
            </div>
          ) : (
            <>
              <h2>{active?.title}</h2>
              <p>
                {tr(
                  "Ajoutez les strophes dans l’ordre voulu. Cliquez de nouveau pour répéter le refrain.",
                  "Safidio araka ny filaharany ny andininy. Tsindrio indray hamerenana ny fiverenana.",
                  "Add verses in order. Choose the chorus again to repeat it.",
                )}
              </p>
              <div className="desk-sequence">
                {sequence.length === 0 ? (
                  <small>
                    {tr(
                      "Votre enchaînement apparaîtra ici.",
                      "Hiseho eto ny filaharana.",
                      "Your sequence will appear here.",
                    )}
                  </small>
                ) : (
                  sequence.map((n, i) => (
                    <button
                      key={i}
                      title={slides[n]}
                      onClick={() => order(sequence.filter((_, j) => i !== j))}
                    >
                      {n + 1}
                      <X size={11} />
                    </button>
                  ))
                )}
              </div>
              {slides.map((s, i) => (
                <button
                  className="desk-row"
                  key={i}
                  onClick={() => order([...sequence, i])}
                >
                  <em>{i + 1}</em>
                  <span>
                    <b>{s.split("\n")[0]}</b>
                  </span>
                  <Plus size={17} />
                </button>
              ))}
              <div className="desk-actions">
                <button
                  disabled={!sequence.length}
                  onClick={() => order(sequence.slice(0, -1))}
                >
                  <Undo2 size={15} />
                  {tr("Annuler", "Hanafoana", "Undo")}
                </button>
                <button
                  className="desk-primary"
                  disabled={!sequence.length}
                  onClick={() => {
                    const song = arrange(active!, sequence, newItemId());
                    change([...playlist, song]);
                    pick(song);
                  }}
                >
                  <Plus size={16} />
                  {t[8]}
                </button>
              </div>
            </>
          ))}
        {tab === 4 && !loading && (
          <>
            <h2>
              {tr(
                "Versions précédentes",
                "Fandaharana teo aloha",
                "Previous versions",
              )}
            </h2>
            <p>
              {tr(
                "Les dix derniers agendas sont conservés sur ce poste. Les fichiers supprimés ne sont pas restaurés.",
                "Tehirizina eto ny fandaharana folo farany. Tsy miverina ny rakitra voafafa.",
                "The last ten agendas are saved locally. Deleted files cannot be restored.",
              )}
            </p>
            {!snapshots.length && (
              <div className="desk-blank">
                <FolderClock size={30} />
                {tr(
                  "Aucune version précédente",
                  "Tsy misy tahiry taloha",
                  "No previous versions",
                )}
              </div>
            )}
            {snapshots.map((s) => (
              <button
                key={s.time}
                className="desk-row"
                onClick={async () => {
                  if (
                    await ask(
                      tr(
                        "Remplacer l’agenda actuel ?",
                        "Hosoloina ve ny fandaharana ?",
                        "Replace the current agenda?",
                      ),
                    )
                  ) {
                    change(s.items);
                    close();
                  }
                }}
              >
                <History size={17} />
                <span>
                  <b>{s.items[0]?.title}</b>
                  <small>
                    {new Date(s.time).toLocaleString(lang)} · {s.items.length}{" "}
                    {tr("élément(s)", "singa", "item(s)")}
                  </small>
                </span>
                {t[9]}
              </button>
            ))}
          </>
        )}
        {loading && (
          <p className="desk-hint" role="status">
            <RefreshCw size={15} className="animate-spin" />
            {tr("Chargement…", "Miandrasa…", "Loading…")}
          </p>
        )}
        {message && (
          <div className="desk-hint" role="status">
            <Info size={16} />
            {message}
          </div>
        )}
      </section>
      <footer>
        <label
          title={tr(
            "Désactive le flou, les transitions et le préchargement.",
            "Atsahatra ny vokatra mihetsika.",
            "Disables blur, transitions and preloading.",
          )}
        >
          <input
            type="checkbox"
            checked={lite}
            onChange={(e) => setLite(e.target.checked)}
          />
          {t[6]}
        </label>
        <button onClick={() => obs().catch((e) => report(String(e)))}>
          <Radio size={16} />
          {t[10]}
        </button>
      </footer>
    </dialog>
  );
}
