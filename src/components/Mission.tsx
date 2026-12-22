import { fetchLanguages, type SsLanguage } from "../lib/sabbathSchool";
import { useState, useEffect, useRef, useMemo } from "react";
import { confirm } from "@tauri-apps/plugin-dialog";
import { formatBytes } from "../lib/library";
import { invoke } from "@tauri-apps/api/core";
import {
  catalogue,
  modes,
  quarter,
  resourcePath,
  type Resource,
} from "../lib/events";
import { newItemId, type PlaylistItem } from "../lib/items";

export function Mission({
  add,
  pending,
}: {
  add: (item: PlaylistItem) => void;
  pending: (b: boolean) => void;
}) {
  const [lang, language] = useState("auto"),
    [mode, choose] = useState(0),
    [date, setDate] = useState(quarter(new Date()));
  const [pages, set] = useState<Resource[][]>([]),
    [query, search] = useState(""),
    [busy, wait] = useState(false),
    [notice, msg] = useState("");
  const [available, languages] = useState<SsLanguage[]>([]);
  const [actual, show] = useState("");
  const [limit, setLimit] = useState(40);
  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    const rows = pages[pages.length - 1] || [];
    return term ? rows.filter((r) =>
      (r.title + " " + (r.group || "")).toLowerCase().includes(term),
    ) : rows;
  }, [pages, query]);
  useEffect(() => setLimit(40), [pages, query]);
  const request = useRef(0);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(
      () =>
        fetchLanguages()
          .then((r) => {
            if (active) languages(r.data);
          })
          .catch(() => {}),
      100,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => void read(), 120);
    return () => {
      request.current++;
      clearTimeout(timer);
    };
  }, [mode, lang, date]);
  function reset() {
    show("");
    set([]);
    msg("");
    search("");
  }
  async function read(path?: string) {
    const ticket = ++request.current;
    wait(true);
    msg("");
    search("");
    try {
      const order = path
        ? [actual]
        : lang === "auto"
          ? ["mg", "fr", "en"]
          : [lang];
      for (const code of order) {
        try {
          const rows = await catalogue(path || resourcePath(mode, code, date));
          if (request.current !== ticket) return;
          show(code);
          set(path ? [...pages, rows] : [rows]);
          return;
        } catch (e) {
          if (request.current !== ticket) return;
          if (code === order[order.length - 1]) throw e;
        }
      }
    } catch (e) {
      if (request.current === ticket) msg(String(e));
    } finally {
      if (request.current === ticket) wait(false);
    }
  }
  async function select(r: Resource) {
    if (r.index) return read(r.index);
    wait(true);
    pending(true);
    msg(r.video ? "Téléchargement du fichier…" : "");
    try {
      if (r.video) {
        msg("Vérification de la taille…");
        const size = await invoke<number | null>("mission_size", {
          url: r.video,
        }).catch(() => null);
        if (size && size > 500 * 1024 * 1024)
          throw Error("Fichier trop volumineux · " + formatBytes(size));
        if (
          !(await confirm(
            r.title +
              " · " +
              (size ? formatBytes(size) : "Taille inconnue, maximum 500 Mo"),
            { title: "Télécharger ce fichier ?" },
          ))
        ) {
          msg("");
          return;
        }
        msg("Téléchargement du fichier…");
        const lyrics = await invoke<string>("mission_video", { url: r.video });
        add({
          id: newItemId(),
          type: r.fileType || "video",
          title: r.title,
          number:
            r.fileType === "document"
              ? "📄"
              : r.fileType === "audio"
                ? "🎵"
                : "🎬",
          lyrics,
        });
      } else if (r.text)
        add({
          id: newItemId(),
          type: "markdown",
          title: r.title,
          number: "📖",
          lyrics: r.text,
        });
      msg("Ajouté à l’agenda · " + r.title);
    } catch (e) {
      msg(String(e));
    } finally {
      pending(false);
      wait(false);
    }
  }
  return (
    <fieldset disabled={busy}>
      <h2>Mission et ressources Adventech</h2>
      <p>
        Les langues disponibles varient selon la publication. Les fichiers sont
        enregistrés sur ce poste avant projection.
      </p>
      <div className="evline">
        <select
          aria-label="Catalogue"
          value={mode}
          onChange={(e) => {
            choose(+e.target.value);
            reset();
          }}
        >
          {modes.map((m, i) => (
            <option key={m} value={i}>
              {m}
            </option>
          ))}
        </select>
        <select
          aria-label="Langue du catalogue"
          value={lang}
          onChange={(e) => {
            language(e.target.value);
            reset();
          }}
        >
          <option value="auto">Auto · Malagasy → Français → English</option>
          {Array.from(
            new Set(["mg", "fr", "en", ...available.map((l) => l.code)]),
          ).map((l) => (
            <option key={l} value={l}>
              {available.find((x) => x.code === l)?.label || l}
            </option>
          ))}
        </select>
        {mode !== 3 && (
          <select
            aria-label="Trimestre"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              reset();
            }}
          >
            {mode >= 6
              ? Array.from(
                  { length: 6 },
                  (_, i) => new Date().getFullYear() + 1 - i,
                ).map((y) => (
                  <option key={y} value={String(y) + date.slice(4)}>
                    {y}
                  </option>
                ))
              : Array.from({ length: 17 }, (_, i) => {
                  const d = new Date();
                  return quarter(
                    new Date(d.getFullYear(), d.getMonth() + 3 - 3 * i, 1),
                  );
                }).map((q) => <option key={q}>{q}</option>)}
          </select>
        )}
        <button className="accent" onClick={() => read()}>
          Actualiser
        </button>
      </div>
      <div className="evline">
        {pages.length > 1 && (
          <button
            onClick={() => {
              set(pages.slice(0, -1));
              search("");
              msg("");
            }}
          >
            ← Retour
          </button>
        )}
        {!!pages.length && (
          <input
            placeholder="Filtrer les titres"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        )}
      </div>
      {actual && (
        <p>
          Langue de publication ·{" "}
          <strong>
            {available.find((l) => l.code === actual)?.label || actual}
          </strong>
          {lang === "auto" && actual !== "mg"
            ? " · Aucun résultat malgache récupéré"
            : ""}
        </p>
      )}
      <p role="status">{notice || (busy ? "Chargement…" : "")}</p>
      {results.slice(0, limit)
        .map((r, i) => (
          <details key={i + ":" + r.title}>
            <summary>
              {r.title} <small> · {r.group}</small>
            </summary>
            {r.text && <pre>{r.text.slice(0, 1200)}</pre>}
            <button className="accent" onClick={() => select(r)}>
              {r.video
                ? "Télécharger et ajouter à l’agenda"
                : r.text
                  ? "Ajouter les diapositives"
                  : "Consulter la publication"}
            </button>
          </details>
        ))}
      {results.length > limit && (
        <button onClick={() => setLimit((n) => n + 40)}>
          Afficher la suite ({results.length - limit} restants)
        </button>
      )}
    </fieldset>
  );
}
