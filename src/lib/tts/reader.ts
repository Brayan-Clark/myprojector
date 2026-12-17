// ---------------------------------------------------------------------------
// Lecture à voix haute, sur les haut-parleurs de CE poste (donc la sono de
// l'église si l'ordinateur y est branché) — jamais d'elle-même : toujours un
// clic de l'opérateur.
//
// • Une voix choisie dans le catalogue peut être imposée pour toute la lecture.
// • Malgache : la voix MG-Voca si elle est téléchargée. La phrase suivante est
//   calculée pendant que la précédente sonne : pas de blanc entre elles.
// • Autres langues : la voix du système (synthèse vocale de la page), quand
//   le système en propose une.
//
// Une seule lecture à la fois ; `stopReading()` l'arrête net.
// ---------------------------------------------------------------------------
import { catalog, type Voice } from "./catalog";
import { prepareVoice } from "./models";
import { isMgVocaInstalled, synthesizeMg, mgVocaSampleRate } from "./mgvoca";
import { splitForSpeech, wavBytes } from "./speech";
import { detectLanguage } from "./selection";

export type ReadResult = "done" | "stopped" | "mg-missing" | "no-voice";

export interface ReadOptions {
  /** Langue imposée ou détectée dans le texte. */
  lang?: string;
  systemURI?: string;
  model?: string;
  variant?: number;
  /** Voix MG-Voca : 0 = Vehivavy (femme), 1 = Lehilahy (homme). */
  speaker?: 0 | 1;
  rate?: number;
}

const PREFS_KEY = "ttsPrefs";
export interface TtsPrefs { speaker: 0 | 1; rate: number; model?: string; variant?: number }
export function readPrefs(): TtsPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
    return {
      model: typeof p.model === "string" ? p.model : undefined,
      variant: Number.isInteger(p.variant) ? p.variant : 0,
      speaker: p.speaker === 1 ? 1 : 0,
      rate: Math.min(1.5, Math.max(0.7, Number(p.rate) || 1)),
    };
  } catch {
    return { speaker: 0, rate: 1 };
  }
}
export function writePrefs(p: TtsPrefs): void {
  localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  window.dispatchEvent(new Event("tts-prefs"));
}

let run = 0;
let isReading = false;
let player: HTMLAudioElement | null = null;
let finish: (() => void) | null = null;
const listeners = new Set<(reading: boolean) => void>();
const emit = (reading: boolean) => {
  isReading = reading;
  listeners.forEach(fn => fn(reading));
};

/** Être prévenu quand une lecture commence ou s'arrête. */
export function onReadingChange(fn: (reading: boolean) => void): () => void {
  listeners.add(fn);
  fn(isReading);
  return () => listeners.delete(fn);
}

export function stopReading(): void {
  run += 1;
  if (player) {
    player.pause();
    player.removeAttribute("src");
    player.load();
  }
  player = null;
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  finish?.();
  finish = null;
  emit(false);
}

/**
 * Joue une phrase. ⚠ Par un élément <audio>, pas par Web Audio : sous
 * WebKitGTK, sur certaines machines (PipeWire qui tarde à répondre),
 * `AudioContext` ne démarre jamais — la lecture restait bloquée, sans son.
 * L'élément <audio> passe par le même chemin GStreamer que les playbacks des
 * cantiques, qui, eux, sonnent. Un minuteur de secours garantit qu'une phrase
 * ne bloque jamais la suivante.
 */
function play(pcm: Float32Array, rate: number, me: number, speed = 1): Promise<void> {
  return new Promise((resolve, reject) => {
    if (me !== run) return resolve();
    const url = URL.createObjectURL(new Blob([wavBytes(pcm, rate)], { type: "audio/wav" }));
    const el = new Audio();
    player = el;
    let done = false;
    const end = (failed = false) => {
      if (done) return;
      done = true;
      clearTimeout(guard);
      URL.revokeObjectURL(url);
      if (player === el) player = null;
      if (failed && me === run) reject(new Error("Lecture audio impossible."));
      else resolve();
    };
    const guard = setTimeout(() => { el.pause(); end(true); }, (pcm.length / rate / speed) * 1000 + 4000);
    finish = end;
    el.onended = () => end();
    el.onerror = () => end(true);
    el.src = url;
    el.playbackRate = speed;
    el.play().catch(() => end(true));
  });
}

async function localRenderer(opts: ReadOptions, selected?: Voice) {
  return selected ? prepareVoice(selected, opts.variant ?? 0, opts.rate ?? 1) : {
    rate: await mgVocaSampleRate(),
    render: (chunk: string) => synthesizeMg(chunk, opts.speaker, opts.rate),
  };
}

async function readLocal(text: string, opts: ReadOptions, me: number,
  voice: Awaited<ReturnType<typeof localRenderer>>, selected?: Voice) {
  const chunks = splitForSpeech(text, selected ? 175 : 260);
  const render = (i: number) => voice.render(chunks[i]).catch(error => ({ error }));
  let next = chunks.length && me === run ? render(0) : null;
  for (let i = 0; i < chunks.length && me === run; i++) {
    const pcm = await next;
    if (me !== run) break;
    if (pcm && "error" in pcm) throw pcm.error;
    next = i + 1 < chunks.length ? render(i + 1) : null;
    if (pcm) await play(pcm, voice.rate, me, selected?.engine === "mms" ? opts.rate : 1);
  }
}

function systemVoice(lang: string, uri?: string): SpeechSynthesisVoice | null {
  if (!("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  return voices.find(v => uri ? v.voiceURI === uri : v.lang.toLowerCase().split(/[-_]/)[0] === lang) || null;
}

function readWithSystem(text: string, voice: SpeechSynthesisVoice, opts: ReadOptions, me: number): Promise<void> {
  return new Promise((resolve, reject) => {
    if (me !== run) return resolve();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = opts.rate ?? 1;
    u.onend = () => resolve();
    u.onerror = () => me === run ? reject(new Error("Voix système indisponible.")) : resolve();
    finish = resolve;
    window.speechSynthesis.speak(u);
  });
}

interface Passage { text: string; opts: ReadOptions; show?: () => void }

/** Une seule session pour toute la séquence, y compris pendant le chargement du livre. */
export async function readSequence(passages: AsyncIterable<Passage> | Iterable<Passage>): Promise<ReadResult> {
  stopReading();
  const me = run;
  // Une seule lecture des fichiers de configuration par voix, même pour un livre entier.
  let renderer: Awaited<ReturnType<typeof localRenderer>> | undefined;
  let previous = "";
  let models: Voice[] | undefined;
  emit(true);
  try {
    for await (const { text, opts, show } of passages) {
      if (me !== run) return "stopped";
      const clean = text.trim();
      if (!clean) continue;
      const lang = opts.lang || detectLanguage(clean) || (navigator.language || "fr").slice(0, 2);
      show?.();
      if (!opts.systemURI && (opts.model || lang === "mg")) {
        const custom = opts.model && opts.model !== "mgvoca";
        const selected = custom ? (models ??= catalog()).find(v => v.id === opts.model) : undefined;
        if (custom && !selected) return "no-voice";
        const key = JSON.stringify([opts.model, opts.speaker, opts.variant, opts.rate]);
        if (!renderer || key !== previous) {
          if (!selected && !(await isMgVocaInstalled())) return "mg-missing";
          renderer = await localRenderer(opts, selected);
          previous = key;
        }
        if (me !== run) return "stopped";
        await readLocal(clean, opts, me, renderer, selected);
      } else {
        const voice = systemVoice(lang, opts.systemURI);
        if (!voice) return "no-voice";
        for (const chunk of splitForSpeech(clean, 180)) {
          if (me !== run) return "stopped";
          await readWithSystem(chunk, voice, opts, me);
        }
      }
      if (me !== run) return "stopped";
    }
    return me === run ? "done" : "stopped";
  } finally {
    if (me === run) {
      finish = null;
      emit(false);
    }
  }
}

export function readAloud(text: string, opts: ReadOptions = {}): Promise<ReadResult> {
  return readSequence([{ text, opts }]);
}
