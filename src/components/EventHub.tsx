import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { emitTo } from "@tauri-apps/api/event";
import { buildProfile } from "../lib/profile";
import { confirm, save } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { allTemplates, templateItems, programItem } from "../lib/serviceTemplates";
import { localIso, nextSabbath, buildSabbathPlan } from "../lib/sabbathPlan";
import { fetchIndex } from "../lib/sabbathSchool";
import { conferenceNotes, hhmm, schedule } from "../lib/events";
import { formatBytes } from "../lib/library";
import { newItemId, type PlaylistItem } from "../lib/items";
import { historyOfServices, type Snapshot } from "../lib/preparation";
const Mission = lazy(() =>
  import("./Mission").then((m) => ({ default: m.Mission })),
);
const Poster = lazy(() => import("./Poster"));
const Offline = lazy(() => import("./Offline"));
import "./events.css";

type Props = {
  items: PlaylistItem[];
  change: React.Dispatch<React.SetStateAction<PlaylistItem[]>>;
  close: () => void;
  themeFor: (a: PlaylistItem) => any;
  live: boolean;
  stage: boolean;
  current?: PlaylistItem;
  startPage: number;
  undo: () => void;
  redo: () => void;
  locked: boolean;
  lock: () => void;
  setLite: (x: boolean) => void;
  rehearsal: boolean;
  rehearse: () => void;
};
const profileKeys = [
  "appSettings",
  "appThemes",
  "favoriteDbs",
  "language",
  "eventPrefs",
  "eventTime",
  "church",
  "lite",
  "quality",
  "stageSettings",
];
function stored(key: string, fallback: any) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
function Clock({
  items,
  start,
  current,
}: {
  items: PlaylistItem[];
  start: string;
  current?: PlaylistItem;
}) {
  const key = "eventBegin:" + localIso(new Date()) + ":" + current?.id;
  const [now, tick] = useState(Date.now),
    [begin, set] = useState(() => Number(sessionStorage.getItem(key)) || 0);
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const { rows, end } = useMemo(() => schedule(items, start), [items, start]);
  const step = rows.find((r) => r.item.id === current?.id);
  const diff =
    step && begin
      ? new Date(begin).getHours() * 60 +
        new Date(begin).getMinutes() -
        step.time
      : 0;
  const seconds = Math.max(0, Math.floor((now - begin) / 1000));
  const delay =
    diff + (step ? Math.max(0, Math.floor(seconds / 60) - step.minutes) : 0);
  return (
    <div className="evline">
      <strong>
        Fin estimée {hhmm(Math.max(0, end + (begin ? delay : 0)))}
      </strong>
      {step && (
        <>
          <span>
            {step.item.title} · {step.item.speaker}
          </span>
          <button
            onClick={() => {
              set(now);
              sessionStorage.setItem(key, String(now));
            }}
          >
            Début de l’intervention
          </button>
          {!!begin && (
            <span>
              {Math.floor(seconds / 60)} min {seconds % 60} s ·{" "}
              {delay >= 0 ? "+" : ""}
              {delay} min sur l’horaire
            </span>
          )}
        </>
      )}
    </div>
  );
}
export default function EventHub(p: Props) {
  const { items, change, close } = p;
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, page] = useState(p.startPage),
    [busy, wait] = useState(false),
    [notice, msg] = useState("");
  const [prefs, configure] = useState(() =>
    stored("eventPrefs", {
      lang: "mg",
      group: "",
      templateId: "madagascar-culte",
      meditation: true,
    }),
  );
  const [groups, classes] = useState<string[]>([]),
    [date, day] = useState(localIso(nextSabbath()));
  const [start, time] = useState(localStorage.getItem("eventTime") || "09:00");
  const [model, select] = useState("conference"),
    [message, write] = useState(""),
    [notes, text] = useState("");
  const [church, name] = useState(localStorage.getItem("church") || "");
  const [profiles, update] = useState<
    Record<string, Record<string, string | null>>
  >(() => stored("churchProfiles", {}));
  const [quality, performanceMode] = useState(
    localStorage.getItem("quality") || "auto",
  );
  const [recent, history] = useState<Snapshot[]>([]);
  const [popular, top] = useState<{ title: string; count: number }[]>([]);
  const [verse, reading] = useState<string[]>([]);
  const [storage, locationInfo] = useState<{
    external: boolean;
    missing: boolean;
    path: string;
  }>();
  const [pendingRestart, restart] = useState(false);
  useEffect(() => {
    if (tab === 7)
      invoke<{ external: boolean; missing: boolean; path: string }>(
        "storage_location",
      )
        .then(locationInfo)
        .catch((e) => msg(String(e)));
  }, [tab]);
  const [space, disk] = useState(""),
    [dupes, duplicates] = useState<string[][]>([]);
  const templates = allTemplates();
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  useEffect(() => {
    if ((tab === 0 || tab === 7) && !space)
      invoke<{ total: number }>("storage_report")
        .then((r) => disk(formatBytes(r.total)))
        .catch(() => {});
  }, [tab, space]);
  useEffect(() => {
    if (tab !== 0) return;
    const preferred = stored("favoriteDbs", {}).bible;
    invoke<string[]>("list_dbs", { category: "bible" })
      .then(async (names) => {
        const dbName = names.includes(preferred) ? preferred : names[0];
        if (dbName)
          reading(
            await invoke<string[]>("daily_verse", {
              dbName,
              day: Math.floor(Date.parse(localIso(new Date())) / 86400000),
            }),
          );
      })
      .catch(() => {});
    historyOfServices()
      .then((rows) => history(rows.slice(0, 3)))
      .catch(() => {});
    invoke<{ title: string; count: number }[]>("history_top", {
      sinceDays: 90,
      limit: 4,
    })
      .then(top)
      .catch(() => {});
  }, [tab]);
  useEffect(() => {
    if (tab !== 1) return;
    let active = true;
    classes([]);
    fetchIndex(prefs.lang)
      .then((x) => {
        if (active) classes(x.data.categories);
      })
      .catch(() => {
        if (active) msg("Catalogue des classes inaccessible");
      });
    return () => {
      active = false;
    };
  }, [prefs.lang, tab]);
  function add(...rows: PlaylistItem[]) {
    if (p.locked) {
      msg("Déverrouillez l’agenda dans Régie.");
      return;
    }
    change((old) => [...old, ...rows]);
    msg(rows.length + " élément(s) ajouté(s) à l’agenda.");
  }
  async function run(job: () => Promise<void>) {
    wait(true);
    msg("");
    try {
      await job();
    } catch (e) {
      msg(String(e));
    } finally {
      wait(false);
    }
  }
  function plan() {
    run(async () => {
      localStorage.setItem("eventPrefs", JSON.stringify(prefs));
      const from = new Date(date + "T12:00:00");
      const result = await buildSabbathPlan({ ...prefs, from });
      if (
        await confirm(
          [result.date, ...result.included, ...result.missing].join("\n"),
          { title: "Ajouter ce programme ?" },
        )
      )
        add(...result.items);
    });
  }
  function edit(i: number, values: Partial<PlaylistItem>) {
    if (
      Object.entries(values).every(
        ([k, v]) => (items[i]?.[k as keyof PlaylistItem] ?? "") === v,
      )
    )
      return;
    change((old) =>
      old.map((v, k) => (i === k ? ({ ...v, ...values } as PlaylistItem) : v)),
    );
  }
  const ready = items.filter((r) => r.lyrics.trim()).length;
  const panel = [
    "Accueil",
    "Programme",
    "Horaires",
    "Mission",
    "Hors ligne",
    "Annonce",
    "Régie",
    "Profils",
  ];
  return (
    <dialog
      className="eventhub"
      ref={dialog}
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <strong>
          MyProjector <small> / {church || "Mes événements"}</small>
        </strong>
        <button disabled={busy} onClick={close}>
          Fermer ×
        </button>
      </header>
      <nav>
        {panel.map((label, i) => (
          <button
            key={label}
            disabled={busy}
            aria-pressed={tab === i}
            onClick={() => {
              page(i);
              msg("");
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      <main>
        {notice && (
          <p role="status" className="evnotice">
            {notice}
          </p>
        )}
        {busy && <p>Traitement en cours…</p>}
        {tab === 0 && (
          <>
            <small>
              {p.live
                ? "EN DIRECT"
                : p.rehearsal
                  ? "RÉPÉTITION"
                  : "PRÉPARATION"}{" "}
              · {new Date().toLocaleDateString("fr-FR", { dateStyle: "full" })}
            </small>
            <h2>
              {items.length
                ? "Continuer la préparation"
                : "Quel événement préparez-vous ?"}
            </h2>
            <p>
              {ready} sur {items.length} éléments avec contenu · {space || "—"}{" "}
              utilisés par MyProjector
            </p>
            <progress value={ready} max={items.length || 1} />
            <div className="evcards">
              {[
                [
                  "Conférence biblique",
                  "Préparer une séance, un témoignage ou une série.",
                  1,
                ],
                [
                  "Mon sabbat",
                  "Choisir la classe, la méditation et le déroulé.",
                  1,
                ],
                ["Mission", "Vidéos et récits du monde entier.", 3],
                [
                  "Prêt hors ligne",
                  "Vérifier les fichiers et télécharger les pistes.",
                  4,
                ],
              ].map(([title, hint, i]) => (
                <button
                  key={title}
                  onClick={() => {
                    page(+i);
                    if (title === "Mon sabbat")
                      requestAnimationFrame(() =>
                        document.getElementById("sabbath")?.scrollIntoView(),
                      );
                  }}
                >
                  <strong>{title}</strong>
                  <p>{hint}</p>
                </button>
              ))}
            </div>
            {verse.length === 2 && (
              <details>
                <summary>Verset du jour · {verse[0]}</summary>
                <p>{verse[1]}</p>
                <button
                  disabled={p.locked}
                  onClick={() =>
                    add({
                      id: newItemId(),
                      type: "text",
                      title: verse[0],
                      lyrics: verse[1] + "\n(" + verse[0] + ")",
                    })
                  }
                >
                  Ajouter ce verset
                </button>
              </details>
            )}
            {!!popular.length && (
              <p>
                Souvent projetés ·{" "}
                {popular.map((r) => r.title + " (" + r.count + ")").join(" · ")}
              </p>
            )}
            {recent.length > 0 && (
              <details>
                <summary>Dernières sauvegardes de l’agenda</summary>
                {recent.map((r) => (
                  <div key={r.time} className="evline">
                    {new Date(r.time).toLocaleString()} · {r.items[0]?.title}
                    <button
                      disabled={p.locked}
                      onClick={() =>
                        run(async () => {
                          if (
                            await confirm(
                              "Remplacer le programme actuel par cette sauvegarde ?",
                            )
                          )
                            change(r.items);
                        })
                      }
                    >
                      Restaurer
                    </button>
                  </div>
                ))}
              </details>
            )}
            <label>
              <input
                type="checkbox"
                defaultChecked={localStorage.eventHome === "1"}
                onChange={(e) =>
                  localStorage.setItem(
                    "eventHome",
                    e.target.checked ? "1" : "0",
                  )
                }
              />{" "}
              Afficher cet accueil au démarrage
            </label>
          </>
        )}
        {tab === 1 && (
          <fieldset disabled={busy || p.locked}>
            <h2>Nouvel événement</h2>
            <div className="evline">
              <select value={model} onChange={(e) => select(e.target.value)}>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
              <button
                className="accent"
                onClick={() => {
                  add(...templateItems(templates.find((t) => t.id === model)!));
                  page(2);
                }}
              >
                Ajouter les étapes
              </button>
              <button onClick={() => {
                add(programItem(templates.find(t => t.id === model)!));
                page(2);
              }}>Un programme par lignes</button>
            </div>
            <details>
              <summary>
                Plan de conférence ou texte partagé par téléphone
              </summary>
              <p>
                Collez les titres et passages copiés depuis Adventools.
                Commencez chaque partie par un titre et séparez les parties par
                une ligne ---.
              </p>
              <textarea
                value={notes}
                onChange={(e) => text(e.target.value)}
                placeholder={
                  "Introduction\nTexte à projeter\n---\nLecture\nPassage biblique"
                }
              />
              <button
                disabled={!notes.trim()}
                onClick={() => {
                  add(...conferenceNotes(notes));
                  text("");
                }}
              >
                Créer les diapositives
              </button>
            </details>
            <h2 id="sabbath">Mon sabbat</h2>
            <p>Le samedi choisi ou le samedi qui suit la date indiquée.</p>
            <div className="evline">
              <input
                type="date"
                value={date}
                onChange={(e) => day(e.target.value)}
              />
              <select
                value={prefs.lang}
                onChange={(e) =>
                  configure({ ...prefs, lang: e.target.value, group: "" })
                }
              >
                {["mg", "fr", "en"].map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
              <select
                value={prefs.group}
                onChange={(e) => configure({ ...prefs, group: e.target.value })}
              >
                <option value="">Classe automatique</option>
                {Array.from(new Set([...groups, prefs.group]))
                  .filter(Boolean)
                  .map((g) => (
                    <option key={g}>{g}</option>
                  ))}
              </select>
            </div>
            <div className="evline">
              <select
                value={prefs.templateId}
                onChange={(e) =>
                  configure({ ...prefs, templateId: e.target.value })
                }
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
              <label>
                <input
                  type="checkbox"
                  checked={prefs.meditation}
                  onChange={() =>
                    configure({ ...prefs, meditation: !prefs.meditation })
                  }
                />{" "}
                Mofon’aina
              </label>
              <label>
                <input type="checkbox" checked={prefs.compact !== false}
                  onChange={e => configure({ ...prefs, compact: e.target.checked })} />
                Déroulé en un seul programme · une ligne par diapo
              </label>
              <button className="accent" disabled={!date} onClick={plan}>
                Préparer et mémoriser
              </button>
            </div>
          </fieldset>
        )}
        {tab === 2 && (
          <>
            <h2>Déroulé de la rencontre</h2>
            <div className="evline">
              <label>
                Début{" "}
                <input
                  type="time"
                  value={start}
                  onChange={(e) => {
                    time(e.target.value);
                    localStorage.eventTime = e.target.value;
                  }}
                />
              </label>
              <button disabled={p.locked} onClick={()=>add({type:"text",id:newItemId(),title:"Pause",lyrics:"Pause",minutes:10})}>+ Pause de 10 min</button>
              <button onClick={() => window.print()}>Imprimer / PDF</button>
            </div>
            <Clock
              key={p.current?.id}
              current={p.current}
              items={items}
              start={start}
            />
            <p>
              Les notes de régie restent hors projection et impression. Elles
              figurent dans le fichier d’agenda enregistré.
            </p>
            {schedule(items, start).rows.map(({ item, time, minutes }, i) => (
              <div className="evrow" key={item.id + ":" + i}>
                <b>{hhmm(time)}</b>
                <span>{item.title}</span>
                <input
                  disabled={p.locked}
                  aria-label="Responsable"
                  placeholder="Responsable"
                  defaultValue={item.speaker}
                  onBlur={(e) => edit(i, { speaker: e.target.value })}
                />
                <label>
                  <input
                    disabled={p.locked}
                    type="number"
                    min={0}
                    max={1440}
                    defaultValue={minutes}
                    onBlur={(e) =>
                      edit(i, {
                        minutes: Math.max(0, Math.min(1440, +e.target.value)),
                      })
                    }
                  />{" "}
                  min
                </label>
                <input
                  disabled={p.locked}
                  placeholder="Note de régie"
                  defaultValue={item.operatorNote}
                  onBlur={(e) => edit(i, { operatorNote: e.target.value })}
                />
              </div>
            ))}
          </>
        )}
        <Suspense fallback={<p>Chargement…</p>}>
          {tab === 3 && (
            <fieldset disabled={p.locked}>
              <Mission add={add} pending={wait} />
            </fieldset>
          )}
          {tab === 4 && (
            <fieldset disabled={p.locked}>
              <Offline
                items={items}
                pending={wait}
                themeFor={p.themeFor}
                replace={(a, b) =>
                  change((old) => old.map((x) => (x === a ? b : x)))
                }
              />
            </fieldset>
          )}
          {tab === 5 && (
            <fieldset disabled={p.locked}>
              <Poster add={add} />
            </fieldset>
          )}
        </Suspense>
        {tab === 6 && (
          <>
            <h2>
              Régie ·{" "}
              {p.live
                ? "En direct"
                : p.rehearsal
                  ? "Répétition"
                  : "Préparation"}
            </h2>
            <div className="evline">
              <button className="accent" onClick={p.lock}>
                {p.locked ? "Déverrouiller" : "Verrouiller"} l’agenda
              </button>
              <button disabled={p.live} onClick={p.rehearse}>
                {p.rehearsal
                  ? "Quitter la répétition"
                  : "Répéter sans diffusion"}
              </button>
              <button
                onClick={() => {
                  window.dispatchEvent(new Event("rescue-screen"));
                  close();
                }}
              >
                Écran d’accueil de secours
              </button>
              <button disabled={p.locked} onClick={p.undo}>
                Annuler
              </button>
              <button disabled={p.locked} onClick={p.redo}>
                Rétablir
              </button>
            </div>
            <h2>Message privé à l’estrade</h2>
            <p>
              {p.stage
                ? "Le message reste visible sur le retour jusqu’à son effacement."
                : "Activez l’écran de retour pour envoyer un message."}
            </p>
            <div className="evline">
              {[
                "5 minitra sisa",
                "Miandry kely azafady",
                "Vonona ny vidéo",
              ].map((v) => (
                <button key={v} onClick={() => write(v)}>
                  {v}
                </button>
              ))}
            </div>
            <div className="evline">
              <input
                maxLength={150}
                placeholder="Votre message"
                value={message}
                onChange={(e) => write(e.target.value)}
              />
              <button
                disabled={!p.stage}
                onClick={() =>
                  run(async () => {
                    await emitTo("stage", "stage_message", message);
                    msg("Message envoyé");
                  })
                }
              >
                Envoyer
              </button>
              <button
                disabled={!p.stage}
                onClick={() =>
                  run(async () => {
                    await emitTo("stage", "stage_message", "");
                    write("");
                  })
                }
              >
                Effacer
              </button>
            </div>
            <h2>Performances</h2>
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const start = performance.now();
                  let last = start,
                    worst = 0,
                    frames = 0;
                  while (performance.now() - start < 2000) {
                    await new Promise<void>((resolve) =>
                      requestAnimationFrame(() => resolve()),
                    );
                    const now = performance.now();
                    worst = Math.max(worst, now - last);
                    last = now;
                    frames++;
                  }
                  msg(
                    "Régie · " +
                      Math.round((frames * 1000) / (last - start)) +
                      " images/s · plus longue pause " +
                      Math.round(worst) +
                      " ms",
                  );
                })
              }
            >
              Mesurer la fluidité sur 2 s
            </button>
            <select
              value={quality}
              onChange={(e) => {
                const q = e.target.value;
                performanceMode(q);
                localStorage.quality = q;
                p.setLite(
                  q === "eco" ||
                    (q === "auto" && navigator.hardwareConcurrency <= 4),
                );
              }}
            >
              <option value="auto">Automatique</option>
              <option value="eco">Économique</option>
              <option value="normal">Équilibré</option>
              <option value="high">Qualité</option>
            </select>
            <button
              onClick={() =>
                run(async () => {
                  const groups = await invoke<string[][]>("duplicate_media");
                  duplicates(groups);
                  msg(groups.length + " groupes de médias identiques");
                })
              }
            >
              Rechercher les doublons
            </button>
            {dupes.map((g, i) => (
              <pre key={i}>{g.join("\n")}</pre>
            ))}
          </>
        )}
        {tab === 7 && (
          <>
            <h2>Emplacement de la bibliothèque</h2>
            {storage && (
              <>
                <pre>{storage.path}</pre>
                <p>
                  Utilisez un disque de confiance. La copie inclut les médias,
                  les fonds et les recueils. Les voix et les outils restent sur
                  ce PC. Ne retirez pas le disque pendant l’utilisation.
                </p>
                {pendingRestart ? (
                  <p>
                    Fermez puis relancez MyProjector pour utiliser cet
                    emplacement.
                  </p>
                ) : (
                  <button
                    disabled={busy || p.live || p.stage}
                    onClick={() =>
                      run(async () => {
                        if (storage.external || storage.missing) {
                          if (
                            !(await confirm(
                              "Revenir à la copie du PC au prochain démarrage ? Les ajouts du support externe y resteront.",
                            ))
                          )
                            return;
                          await invoke("use_local_storage");
                        } else {
                          if (
                            !(await confirm(
                              "Copier la bibliothèque vers un nouveau dossier et l’utiliser au prochain démarrage ? Arrêtez les téléchargements avant de continuer. Les originaux restent sur ce PC.",
                            ))
                          )
                            return;
                          const result = await invoke<string | null>(
                            "copy_to_drive",
                          );
                          if (!result) return;
                          msg("Bibliothèque copiée · " + result);
                        }
                        restart(true);
                      })
                    }
                  >
                    {storage.external || storage.missing
                      ? "Revenir au stockage du PC"
                      : "Copier vers un autre disque"}
                  </button>
                )}
              </>
            )}
            <h2>Sauvegarde sur disque ou clé USB</h2>
            <p>
              Le ZIP inclut vos médias, les fonds, les données téléchargées et
              le profil avec l’agenda et les notes. Conservez-le en lieu sûr.
              Espace utilisé sur ce poste · {space}
            </p>
            <button
              disabled={busy || p.live}
              onClick={() =>
                run(async () => {
                  const path = await save({
                    defaultPath: "MyProjector-" + localIso(new Date()) + ".zip",
                    filters: [{ name: "Archive", extensions: ["zip"] }],
                  });
                  if (!path) return;
                  await invoke("backup_library", {
                    path,
                    profile: JSON.stringify(await buildProfile()),
                  });
                  msg("Sauvegarde créée · " + path);
                })
              }
            >
              Exporter une archive ZIP
            </button>
            <h2>Profils d’église</h2>
            <p>
              Enregistrez les thèmes, les recueils favoris, la langue et les
              préférences de préparation du poste. Le changement de profil
              recharge l’application.
            </p>
            <div className="evline">
              <input
                placeholder="Nom de l’église"
                value={church}
                onChange={(e) => name(e.target.value)}
              />
              <button
                disabled={!church.trim() || p.live}
                onClick={() =>
                  run(async () => {
                    if (
                      Object.hasOwnProperty.call(profiles, church) &&
                      !(await confirm("Remplacer ce profil ?"))
                    )
                      return;
                    localStorage.church = church;
                    const all = {
                      ...profiles,
                      [church]: Object.fromEntries(
                        profileKeys.map((k) => [k, localStorage.getItem(k)]),
                      ),
                    };
                    localStorage.churchProfiles = JSON.stringify(all);
                    update(all);
                    msg("Profil enregistré");
                  })
                }
              >
                Mémoriser les réglages actuels
              </button>
            </div>
            {Object.entries(profiles).map(([key, profile]) => (
              <div key={key} className="evline">
                <strong>{key}</strong>
                <button
                  disabled={p.live || p.stage}
                  onClick={() =>
                    run(async () => {
                      if (
                        !(await confirm(
                          "Charger les réglages de " + key + " et redémarrer ?",
                        ))
                      )
                        return;
                      for (const k of profileKeys)
                        if (profile[k] != null)
                          localStorage.setItem(k, profile[k]!);
                        else localStorage.removeItem(k);
                      location.reload();
                    })
                  }
                >
                  Activer
                </button>
              </div>
            ))}
          </>
        )}
      </main>
    </dialog>
  );
}
