import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronUp, Square, Volume2, X } from "lucide-react";
import { catalog } from "../lib/tts/catalog";
import { isMgVocaInstalled, runtimeStatus } from "../lib/tts/mgvoca";
import { installedVoices } from "../lib/tts/models";
import { onReadingChange, readSequence, readPrefs, stopReading } from "../lib/tts/reader";
import { languageFor, languageName, resolveVoice, voiceScopes, type Choice, type OptionVoice, type Rules, type SpeechItem } from "../lib/tts/selection";

import { readingSteps, type ReadingRange } from "../lib/tts/sequence";
import type { SplitOptions } from "../lib/slides";
import { isTypingTarget } from "../lib/keys";

const RULES = "tts.voiceRules.v1";
function loadRules(): Rules {
  try { return JSON.parse(localStorage.getItem(RULES) || "{}") || {}; }
  catch { return {}; }
}

function useVoices() {
  const [downloaded, setDownloaded] = useState<OptionVoice[]>([]);
  const [system, setSystem] = useState<OptionVoice[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let generation = 0;
    const scan = async () => {
      const n = ++generation;
      try {
        const [rt, mg, models] = await Promise.all([runtimeStatus(), isMgVocaInstalled(), installedVoices(catalog())]);
        if (n !== generation) return;
        const voices = models.map(v => ({ id: v.id, label: v.label + " · " + v.repo.split("/")[0], lang: v.lang, speakers: v.speakers }));
        if (mg) voices.unshift({ id: "mgvoca", label: "MG-Voca", lang: "mg", speakers: 2 });
        setDownloaded(rt.installed ? voices : []);
      } catch { if (n === generation) setDownloaded([]); }
      finally { if (n === generation) setReady(true); }
    };
    const synth = window.speechSynthesis;
    const listSystem = () => setSystem((synth?.getVoices() || []).map(v => ({
      id: "system:" + v.voiceURI, lang: v.lang.toLowerCase().split(/[-_]/)[0],
      label: v.name, speakers: 1, system: true,
    })));
    void scan();
    listSystem();
    window.addEventListener("tts-voices", scan);
    synth?.addEventListener("voiceschanged", listSystem);
    return () => {
      generation++;
      window.removeEventListener("tts-voices", scan);
      synth?.removeEventListener("voiceschanged", listSystem);
    };
  }, []);
  return { voices: [...downloaded, ...system], ready };
}

function speakerName(v: OptionVoice, index: number) {
  return v.id === "mgvoca" ? (index ? "Lehilahy" : "Vehivavy") : "Locuteur " + (index + 1);
}

interface ControlsProps {
  item: SpeechItem;
  index: number;
  text: string;
  split: SplitOptions;
  project: (item: SpeechItem, index: number) => void;
  loadBook: (item: SpeechItem) => Promise<SpeechItem[]>;
}

export function ReadingControls({ item, index, text, split, project, loadBook }: ControlsProps) {
  const projectRef = useRef(project);
  projectRef.current = project;
  const sequence = useRef(0);
  const [range, setRange] = useState<ReadingRange>("slide");
  const expected = useRef<{ item: SpeechItem; index: number } | null>(null);
  const bible = item.type === "bible";
  const bookAvailable = bible && item.book && item.version;
  const { voices, ready } = useVoices();
  const [prefs, setPrefs] = useState(readPrefs);
  const [reading, setReading] = useState(false);
  const [rules, setRules] = useState(loadRules);
  const [temporary, setTemporary] = useState<Choice | "auto">();
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [anchor, setAnchor] = useState<DOMRect>();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const detected = useMemo(() => languageFor(item, text), [item, text]);
  const lang = detected || (navigator.language || "fr").slice(0, 2);
  const scopes = voiceScopes(item, detected);
  const global = prefs.model ? { id: prefs.model, variant: prefs.model === "mgvoca" ? prefs.speaker : prefs.variant ?? 0 } : undefined;
  const { voice, variant, source } = temporary === "auto"
    ? resolveVoice(voices, lang, [], {}, undefined, undefined, prefs.speaker)
    : resolveVoice(voices, lang, scopes, rules, temporary, global, prefs.speaker);
  const label = voice ? voice.label + (voice.speakers > 1 ? " · " + speakerName(voice, variant) : "") : "Choisir une voix";

  useEffect(() => onReadingChange(setReading), []);
  useEffect(() => {
    const update = () => { setPrefs(readPrefs()); setTemporary(undefined); };
    window.addEventListener("tts-prefs", update);
    return () => window.removeEventListener("tts-prefs", update);
  }, []);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(""), 5000);
    return () => clearTimeout(timer);
  }, [note]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setOpen(false);
    };
    const position = () => setAnchor(button.current?.getBoundingClientRect());
    position();
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", position);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", position);
    };
  }, [open]);
  useEffect(() => { if (open && anchor) panel.current?.focus(); }, [open, anchor]);

  function remember(key: string, choice?: Choice) {
    const updated = { ...rules };
    if (choice) updated[key] = choice;
    else delete updated[key];
    try {
      localStorage.setItem(RULES, JSON.stringify(updated));
      setRules(updated);
      setTemporary(undefined);
    } catch { setNote("Impossible de mémoriser la voix sur ce poste."); }
  }

  useEffect(() => {
    if (expected.current && (expected.current.item !== item || expected.current.index !== index)) {
      expected.current = null;
      stopReading();
    }
  }, [item, index]);
  useEffect(() => () => { if (expected.current) stopReading(); }, []);
  useEffect(() => {
    if (!expected.current) {
      setTemporary(undefined);
      setRange("slide");
      setOpen(false);
    }
  }, [item]);

  async function play(mode = range) {
    if (reading) return stopReading();
    if (!voice) { setSearch(""); setOpen(true); return; }
    setNote("");
    setOpen(false);
    const token = ++sequence.current;
    expected.current = { item, index };
    async function* passages() {
      const chapters = mode === "book" || mode === "bookRemaining" ? await loadBook(item) : [];
      for (const step of readingSteps(item, index, mode, split, chapters)) {
        const language = languageFor(step.item, step.text);
        const selection = temporary === "auto"
          ? resolveVoice(voices, language || lang, [], {}, undefined, undefined, prefs.speaker)
          : resolveVoice(voices, language || lang, voiceScopes(step.item, language), rules, temporary, global, prefs.speaker);
        const current = selection.voice;
        if (!current) throw new Error("Aucune voix disponible pour cette langue.");
        yield {
          text: step.text,
          opts: {
            lang: current.lang, rate: prefs.rate, variant: selection.variant,
            speaker: selection.variant === 1 ? 1 as const : 0 as const,
            ...(current.system ? { systemURI: current.id.slice(7) } : { model: current.id }),
          },
          show: () => {
            if (expected.current?.item !== step.item || expected.current.index !== step.index) {
              expected.current = { item: step.item, index: step.index };
              projectRef.current(step.item, step.index);
            }
          },
        };
      }
    }
    try {
      const result = await readSequence(passages());
      if (result === "mg-missing" || result === "no-voice") setNote("Lecture impossible. Choisissez une autre voix.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Lecture impossible. Vérifiez la voix et le livre.");
    } finally {
      if (sequence.current === token) expected.current = null;
    }
  }

  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.repeat || e.code !== "KeyV" || isTypingTarget(e.target)) return;
      if (document.getElementById("projector-library") || document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      if (ready || reading) void play(e.shiftKey ? "remaining" : "slide");
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });

  const matches = voices.filter(v => (v.label + " " + languageName(v.lang) + " " + v.lang).toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => Number(b.lang === lang) - Number(a.lang === lang));

  const control = "flex items-center gap-1.5 px-2 py-1.5 hover:bg-white/15 focus-visible:outline-offset-[-2px]";
  return <>
    <div className="absolute bottom-2 left-2 z-[70] flex max-w-[calc(100%-3.5rem)] overflow-hidden rounded-md border border-white/20 bg-black/85 text-[10px] font-bold text-white shadow-lg">
      <button title="Alt+V : diapo affichée · Alt+Maj+V : continuer jusqu’à la fin du chapitre ou du contenu" disabled={!ready && !reading} onClick={() => play()} className={control + (reading ? " bg-pink-700" : "")}>
        {reading ? <><Square size={11} /> ARRÊTER</> : <><Volume2 size={12} /> {range === "slide" ? "LIRE" : "CONTINU"}</>}
      </button>
      <button ref={button} aria-expanded={open} aria-haspopup="dialog" aria-label="Choisir la voix de lecture"
        title={label + " · " + source} onClick={() => { setSearch(""); setOpen(!open); }}
        className={control + " min-w-0 border-l border-white/20"}>
        <span className="text-indigo-200">{(voice?.lang || lang).toUpperCase()}</span>
        <span className="max-w-32 truncate font-medium">{ready ? label : "Chargement…"}</span>
        <ChevronUp size={12} className="shrink-0" />
      </button>
    </div>
    {note && !open && <div role="status" className="absolute bottom-10 left-2 right-2 z-[71] rounded bg-black/90 p-2 text-[11px] text-amber-200">{note}</div>}
    {open && anchor && createPortal(
      <div role="dialog" aria-label="Voix de lecture" ref={panel} tabIndex={-1}
        onKeyDown={e => {
          if (e.altKey && e.code === "KeyV") return;
          e.stopPropagation();
          if (e.key === "Escape") { setOpen(false); button.current?.focus(); }
        }}
        style={{ bottom: Math.max(8, window.innerHeight - anchor.top + 6), right: Math.max(8, Math.min(window.innerWidth - 348, window.innerWidth - anchor.right - 48)),
          maxHeight: Math.max(130, anchor.top - 16) }}
        className="fixed z-[150] w-[340px] max-w-[calc(100vw-16px)] space-y-3 overflow-y-auto rounded-xl border border-white/15 bg-[#232428] p-3 text-xs text-gray-200 shadow-2xl outline-none">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-bold text-white">Voix de lecture</h3>
            <p className="mt-1 truncate text-[11px] text-gray-400">
              {detected ? "Texte en " + languageName(lang) : "Langue incertaine · " + languageName(lang) + " par défaut"}
            </p>
          </div>
          <button aria-pressed={source === "Automatique"} title="Utiliser la langue du texte pour ce contenu sans effacer les préférences"
            className={"ml-auto rounded px-2 py-1 font-semibold " + (source === "Automatique" ? "bg-indigo-500/25 text-indigo-200" : "bg-white/10 text-gray-200")}
            onClick={() => { if (reading) stopReading(); setTemporary("auto"); }}>Auto</button>
          <button aria-label="Fermer" onClick={() => setOpen(false)} className="rounded p-1 hover:bg-white/10"><X size={16} /></button>
        </div>
        <label className="block space-y-1">
          <span className="font-semibold">Étendue de la lecture</span>
          <select className="w-full rounded border border-white/10 p-2" value={range} disabled={reading}
            onChange={e => setRange(e.target.value as ReadingRange)}>
            <option value="slide">Diapo affichée · Alt+V</option>
            <option value="remaining">À partir d’ici · Alt+Maj+V</option>
            <option value="whole">{bible ? "Chapitre entier" : "Contenu entier"}</option>
            {bookAvailable && <option value="bookRemaining">Jusqu’à la fin du livre</option>}
            {bookAvailable && <option value="book">Livre entier · {item.book}</option>}
          </select>
          {range !== "slide" && <span className="block text-[11px] text-indigo-200">Les diapos défileront avec la lecture. Alt+V pour arrêter.</span>}
        </label>
        {voices.length > 5 && <input placeholder="Rechercher une voix ou une langue" type="search" value={search}
          onChange={e => setSearch(e.target.value)} className="w-full rounded border border-white/10 bg-[#151619] p-2 text-white" />}
        {!voices.some(v => v.lang === lang) && ready && <p className="text-[11px] text-amber-200">
          Aucune voix en {languageName(lang)}. Choisissez une autre voix ou téléchargez-en une dans Bibliothèque → Voix.
        </p>}
        <div className="max-h-48 space-y-1 overflow-y-auto">
          {matches.map(v => <button key={v.id} aria-pressed={v.id === voice?.id} onClick={() => {
            if (reading) stopReading();
            setTemporary({ id: v.id, variant: v.id === voice?.id ? variant : v.id === "mgvoca" ? prefs.speaker : 0 });
          }} className={"flex w-full items-center gap-2 rounded-md px-2 py-2 text-left " +
              (v.id === voice?.id ? "bg-indigo-500/25 text-white" : "hover:bg-white/10")}>
            <span className="w-6 shrink-0 text-[10px] font-bold uppercase text-indigo-200">{v.lang}</span>
            <span className="min-w-0 flex-1 truncate" title={v.label}>{v.label}</span>
            {v.system && <span className="text-[10px] text-gray-400">Système</span>}
            {v.id === voice?.id && <Check size={14} className="shrink-0 text-indigo-200" />}
          </button>)}
          {!matches.length && search && <p>Aucune voix trouvée.</p>}
        </div>
        {voice && voice.speakers > 1 && <select aria-label="Locuteur" className="w-full rounded border border-white/10 p-2"
          value={variant} onChange={e => { if (reading) stopReading(); setTemporary({ id: voice.id, variant: Number(e.target.value) }); }}>
          {Array.from({ length: voice.speakers }, (_, i) => <option key={i} value={i}>{speakerName(voice, i)}</option>)}
        </select>}
        <div className="space-y-1 border-t border-white/10 pt-2">
          <p className="mb-1 text-[11px] font-semibold">Mémoriser cette voix pour</p>
          {scopes.map(scope => {
            const saved = rules[scope.key];
            const selected = saved && saved.id === voice?.id && saved.variant === variant;
            const storedVoice = voices.find(v => v.id === saved?.id);
            return <div key={scope.key} className="flex items-center gap-1">
              <button disabled={!voice} onClick={() => voice && remember(scope.key, { id: voice.id, variant })}
                className="flex min-w-0 flex-1 items-center gap-2 rounded px-2 py-1.5 text-left text-[11px] hover:bg-white/10 disabled:opacity-50">
                <span className="min-w-0 flex-1 truncate" title={scope.label}>{scope.label}</span>
                {selected ? <span className="text-emerald-300">Mémorisée</span> : saved
                  ? <span className="max-w-28 truncate text-gray-400" title={storedVoice?.label}>{storedVoice?.label || "Indisponible"}</span>
                  : <span className="text-indigo-200">+ Retenir</span>}
              </button>
              {saved && <button aria-label={"Oublier · " + scope.label} title="Oublier cette préférence"
                onClick={() => remember(scope.key)} className="rounded p-1.5 hover:bg-red-500/20"><X size={13} /></button>}
            </div>;
          })}
        </div>
        {note && <p role="status" className="text-amber-200">{note}</p>}
        <div className="flex items-center justify-between gap-2">
          {temporary ? <button className="text-[11px] text-indigo-200 hover:underline" onClick={() => setTemporary(undefined)}>Annuler le choix temporaire</button>
            : <span className="truncate text-[11px] text-gray-400">{voice ? source : "Aucune voix sélectionnée"}</span>}
          <button disabled={!voice && !reading} className="flex shrink-0 items-center gap-1.5 rounded bg-indigo-600 px-3 py-2 font-bold text-white hover:bg-indigo-500 disabled:opacity-50" onClick={() => play()}>
            {reading ? <><Square size={12} /> Arrêter</> : <><Volume2 size={14} /> {range === "slide" ? "Lire la diapo" : "Lire en continu"}</>}
          </button>
        </div>
      </div>, document.body)}
  </>;
}
