import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { Download, Play, RefreshCw, Square, Trash2 } from "lucide-react";
import { downloadMgVoca, isMgVocaInstalled, removeMgVoca, runtimeStatus, MGVOCA_BYTES, RUNTIME_DOWNLOAD_ID, type RuntimeStatus } from "../../lib/tts/mgvoca";
import { readAloud, stopReading, onReadingChange, readPrefs, writePrefs, type TtsPrefs } from "../../lib/tts/reader";
import { catalog, refreshCatalog, refreshDue, type Voice } from "../../lib/tts/catalog";
import { installedVoices, installVoice, removeVoice } from "../../lib/tts/models";
import { ProgressBar } from "./ui";
import type { Progress } from "./useLibrary";

const examples: Record<string, string> = {
  mg: "Manao ahoana daholo! Fa toy izao no nitiavan'Andriamanitra izao tontolo izao.",
  fr: "Bonjour à tous et bienvenue. Voici un exemple de lecture à voix haute.",
  en: "Hello and welcome. This is a sample of the reading voice.",
  es: "Hola a todos, bienvenidos a esta lectura.",
  de: "Guten Tag und herzlich willkommen.",
  pt: "Olá a todos e sejam bem-vindos.",
};
const names = new Intl.DisplayNames(["fr"], { type: "language" });
const language = (code: string) => names.of(code) || code;
const mg = { builtin: true, id: "mgvoca", label: "MG-Voca", lang: "mg", repo: "darioooooo0o · Afrivoice (Digital Umuganda)",
  license: "CC BY 4.0", engine: "mgvoca", speakers: 2, size: MGVOCA_BYTES } as const;
type Item = Voice | typeof mg;
const field = "min-w-0 rounded border border-white/10 bg-[#191a1e] px-2 py-2 text-xs text-white";
const button = "inline-flex items-center justify-center gap-1.5 rounded bg-white/10 px-3 py-2 text-[11px] font-bold text-white hover:bg-white/20 disabled:opacity-40";
const card = "space-y-3 rounded-lg border border-white/5 bg-[#232428] p-4";
let pending: Promise<void> | undefined;
let checking: ReturnType<typeof refreshCatalog> | undefined;

export function VoiceSection() {
  const [voices, setVoices] = useState(catalog);
  const [installed, setInstalled] = useState<Item[]>([]);
  const [runtime, setRuntime] = useState<RuntimeStatus>();
  const [prefs, setPrefs] = useState(readPrefs);
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState<Progress & { id: string }>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [lang, setLang] = useState("");
  const [matches, setMatches] = useState<Set<string>>();
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [sample, setSample] = useState("");

  async function scan() {
    const [rt, hasMg, local] = await Promise.all([runtimeStatus(), isMgVocaInstalled(), installedVoices(catalog())]);
    setRuntime(rt);
    setInstalled(hasMg ? [mg, ...local] : local);
  }

  async function refresh(search = "") {
    setLoading(true);
    setNotice("");
    try {
      const result = await (checking ??= refreshCatalog(search));
      setVoices(catalog());
      if (result.added) setNewIds(previous => new Set([...previous, ...result.newIds]));
      if (search) {
        setMatches(result.matches);
        setFilter("");
        setLang("");
      }
      setNotice((search ? result.matches.size + " modèle(s) reconnu(s)" : result.added + " nouveau(x) modèle(s)") +
        (result.failures ? " · Certaines sources sont indisponibles." : ""));
    } catch (e) {
      setNotice(String(e));
    } finally {
      checking = undefined;
      setLoading(false);
    }
  }

  useEffect(() => {
    if (pending) {
      setBusy("Installation en cours");
      pending.catch(e => setError(String(e))).finally(() => {
        setBusy("");
        scan().catch(e => setError(String(e)));
      });
    } else scan().catch(e => setError(String(e)));
    if (checking || refreshDue()) void refresh();
    const unsub = onReadingChange(setReading);
    const events = listen<Progress & { id: string }>("library_download_progress", ({ payload }) => {
      if (payload.id.startsWith("voice-")) setProgress(payload);
    });
    return () => { unsub(); void events.then(un => un()); };
  }, []);

  const save = (p: TtsPrefs) => {
    setPrefs(p);
    writePrefs(p);
  };
  const select = (id: string) => {
    stopReading();
    save({ ...prefs, model: id, variant: 0 });
  };
  const active = installed.find(v => v.id === prefs.model);
  const all: Item[] = [mg, ...voices];
  const langs = [...new Set(all.map(v => v.lang))].sort((a, b) => language(a).localeCompare(language(b), "fr"));
  const local = new Map(installed.map(v => [v.id, v]));
  const visible = all.filter(v => {
    if (lang && lang !== v.lang) return false;
    if (filter === "installed" && !local.has(v.id)) return false;
    if (filter === "new" && !newIds.has(v.id)) return false;
    if (filter && !["installed", "new", v.engine].includes(filter)) return false;
    if (matches) return matches.has(v.id);
    return [v.label, v.repo, v.lang, language(v.lang), v.engine].join(" ").toLowerCase().includes(query.trim().toLowerCase());
  }).map(v => local.get(v.id) ?? v);
  const rank = (v: Item) => local.has(v.id) ? 0 : v.lang === "mg" ? 1 : v.lang === "fr" ? 2 : 3;
  visible.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label));

  async function change(v: Item, remove: boolean) {
    if (pending) return;
    stopReading();
    setBusy(v.label);
    setError("");
    setProgress(undefined);
    try {
      pending = (async () => {
        if (remove) {
          await ("builtin" in v ? removeMgVoca() : removeVoice(v));
          if (prefs.model === v.id) select("");
        } else if ("builtin" in v) await downloadMgVoca();
        else await installVoice(v);
      })();
      await pending;
    } catch (e) {
      setError(v.label + " · " + String(e));
    } finally {
      window.dispatchEvent(new Event("tts-voices"));
      pending = undefined;
      setBusy("");
      await scan().catch(e => setError(String(e)));
    }
  }

  async function preview(v: Item) {
    if (reading) return stopReading();
    setError("");
    try {
      await readAloud(sample.trim() || examples[v.lang] || "Bonjour, bienvenue.", {
        ...prefs, model: v.id, variant: active?.id === v.id ? prefs.variant : 0,
      });
    } catch (e) { setError(String(e)); }
  }

  return (
    <div className="max-w-3xl space-y-4 text-xs text-gray-300">
      <div className={card}>
        <label className="block font-bold text-white" htmlFor="voice-active">Voix de projection</label>
        <div className="flex flex-wrap gap-2">
          <select id="voice-active" className={field + " flex-1"} disabled={!!busy}
            value={prefs.model || ""} onChange={e => select(e.target.value)}>
            <option value="">Automatique · MG-Voca ou voix du système</option>
            {prefs.model && !active && <option value={prefs.model}>Voix indisponible</option>}
            {installed.map(v => <option key={v.id} value={v.id}>{v.label} · {v.repo}</option>)}
          </select>
          {(!active || active.speakers > 1) && (
            <select className={field} aria-label="Locuteur" value={!active || active === mg ? prefs.speaker : prefs.variant ?? 0}
              onChange={e => save(!active || active === mg ? { ...prefs, speaker: Number(e.target.value) === 1 ? 1 : 0 }
                : { ...prefs, variant: Number(e.target.value) })}>
              {!active || active === mg ? <><option value={0}>Vehivavy (femme)</option><option value={1}>Lehilahy (homme)</option></>
                : Array.from({ length: active.speakers }, (_, i) => <option key={i} value={i}>Locuteur {i + 1}</option>)}
            </select>
          )}
        </div>
        <p className="text-[11px] text-gray-400">{active ? "Voix générale. Les choix mémorisés dans l’aperçu sont prioritaires."
          : "L’aperçu recherche une voix installée dans la langue du texte, puis une voix du système. Le menu à côté de « Lire » permet de modifier ce choix."}</p>
        <label className="flex items-center gap-3">Vitesse
          <input type="range" min={0.7} max={1.5} step={0.05} value={prefs.rate}
            onChange={e => save({ ...prefs, rate: Number(e.target.value) })} className="flex-1 accent-[#5865f2]" />
          × {prefs.rate.toFixed(2)}
        </label>
        <div className="flex gap-2">
          <input className={field + " flex-1"} placeholder="Texte d’essai personnalisé" value={sample} onChange={e => setSample(e.target.value)} />
          {(active || reading) && <button className={button} onClick={() => active ? preview(active) : stopReading()}>
            {reading ? "Arrêter" : "Écouter"}</button>}
        </div>
      </div>
      <div className={card}>
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-white">Catalogue · {installed.length} installé(s)</h3>
          <button className={button} disabled={loading} onClick={() => refresh()}>
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Actualiser
          </button>
        </div>
        <p className="text-[11px] text-gray-400">Recherche automatique des nouveautés une fois par jour à l’ouverture. Seuls les modèles choisis sont téléchargés.</p>
        <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); if (!loading && query.trim()) void refresh(query.trim()); }}>
          <input type="search" className={field + " flex-1"} placeholder="Nom, langue ou auteur/dépôt" value={query}
            onChange={e => { setQuery(e.target.value); setMatches(undefined); }} />
          <button className={button} disabled={!query.trim() || loading}>Chercher sur Hugging Face</button>
        </form>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Langue" className={field} value={lang} onChange={e => setLang(e.target.value)}>
            <option value="">Toutes les langues</option>
            {langs.map(l => <option key={l} value={l}>{language(l)}</option>)}
          </select>
          <select aria-label="Moteur" className={field} value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="">Tous les moteurs</option><option value="installed">Installées</option>
            {newIds.size > 0 && <option value="new">Nouveautés ({newIds.size})</option>}
            <option value="mgvoca">MG-Voca</option><option value="piper">Piper</option><option value="mms">MMS</option>
          </select>
          <span>{visible.length} modèle(s)</span>
          {(matches || filter || lang || query) && <button className={button} onClick={() => { setMatches(undefined); setQuery(""); setFilter(""); setLang(""); }}>Tout afficher</button>}
        </div>
        {notice && <p role="status">{notice}</p>}
        {runtime && !runtime.supported && <p className="text-amber-300">Moteur local indisponible sur ce système.</p>}
        {runtime?.supported && !runtime.installed && <p>Moteur partagé à télécharger une fois ({Math.ceil(runtime.download_bytes / 1048576)} Mo).</p>}
        {busy && <div>{progress?.id === RUNTIME_DOWNLOAD_ID ? "Moteur ONNX" : busy}
          {progress && <ProgressBar p={progress} />}</div>}
        {error && <p role="alert" className="break-words text-red-400">{error}</p>}
        <div className="max-h-[46vh] divide-y divide-white/5 overflow-y-auto pr-2">
          {visible.map(v => (
            <div key={v.id} className="flex flex-wrap items-center gap-2 py-3">
              <div className="min-w-0 flex-1 break-words">
                <p className="font-semibold text-white">{v.label} · {language(v.lang)}</p>
                <p className="mt-1 text-[11px]">{v.engine === "mgvoca" ? "MG-Voca" : v.engine.toUpperCase()} · {v.repo}
                  {v.speakers > 1 && " · " + v.speakers + " locuteurs"}</p>
                <p className="text-[10px] text-gray-400">{v.license}</p>
              </div>
              {local.has(v.id) ? <>
                <button className={button} disabled={!!busy} onClick={() => preview(v)} title={reading ? "Arrêter" : "Écouter"}>
                  {reading ? <Square size={13} /> : <Play size={13} />}</button>
                <button className={button} disabled={!!busy || active?.id === v.id} onClick={() => select(v.id)}>
                  {active?.id === v.id ? "Sélectionnée" : "Utiliser"}</button>
                <button className={button} disabled={!!busy} onClick={() => change(v, true)} title="Supprimer la voix"><Trash2 size={13} /></button>
              </> : <button className={button + " bg-indigo-600"} disabled={!!busy || !runtime?.supported} onClick={() => change(v, false)}>
                <Download size={13} /> Télécharger {v.size ? "· " + Math.ceil(v.size / 1048576) + " Mo" : ""}
              </button>}
            </div>
          ))}
          {!visible.length && <p className="py-4">Aucun modèle trouvé avec ces filtres.</p>}
        </div>
      </div>
    </div>
  );
}
