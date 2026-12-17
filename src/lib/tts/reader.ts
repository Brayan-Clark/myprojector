// ---------------------------------------------------------------------------
// Lecture à voix haute, sur les haut-parleurs de CE poste (donc la sono de
// l'église si l'ordinateur y est branché) — jamais d'elle-même : toujours un
// clic de l'opérateur.
//
// • Malgache : la voix MG-Voca si elle est téléchargée. La phrase suivante est
//   calculée pendant que la précédente sonne : pas de blanc entre elles.
// • Autres langues : la voix du système (synthèse vocale de la page), quand
//   le système en propose une.
//
// Une seule lecture à la fois ; `stopReading()` l'arrête net.
// ---------------------------------------------------------------------------
import { isMgVocaInstalled, synthesizeMg, mgVocaSampleRate } from "./mgvoca";
import { looksMalagasy, splitForSpeech, wavBytes } from "./speech";

export type ReadResult = "done" | "stopped" | "mg-missing" | "no-voice";

export interface ReadOptions {
  /** Langue imposée ('mg', 'fr', 'en'…) ; sinon devinée (malgache ou non). */
  lang?: string;
  /** Voix MG-Voca : 0 = Vehivavy (femme), 1 = Lehilahy (homme). */
  speaker?: 0 | 1;
  rate?: number;
}

const PREFS_KEY = "ttsPrefs";
export interface TtsPrefs { speaker: 0 | 1; rate: number }
export function readPrefs(): TtsPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
    return { speaker: p.speaker === 1 ? 1 : 0, rate: Math.min(1.5, Math.max(0.7, Number(p.rate) || 1)) };
  } catch {
    return { speaker: 0, rate: 1 };
  }
}
export function writePrefs(p: TtsPrefs): void {
  localStorage.setItem(PREFS_KEY, JSON.stringify(p));
}

let run = 0;
let player: HTMLAudioElement | null = null;
let finish: (() => void) | null = null;
const listeners = new Set<(reading: boolean) => void>();
const emit = (reading: boolean) => listeners.forEach((fn) => fn(reading));

/** Être prévenu quand une lecture commence ou s'arrête. */
export function onReadingChange(fn: (reading: boolean) => void): () => void {
  listeners.add(fn);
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
function play(pcm: Float32Array, rate: number, me: number): Promise<void> {
  return new Promise((resolve) => {
    if (me !== run) return resolve();
    const url = URL.createObjectURL(new Blob([wavBytes(pcm, rate)], { type: "audio/wav" }));
    const el = new Audio();
    player = el;
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      clearTimeout(guard);
      URL.revokeObjectURL(url);
      if (player === el) player = null;
      resolve();
    };
    const guard = setTimeout(end, (pcm.length / rate) * 1000 + 4000);
    finish = end;
    el.onended = end;
    el.onerror = end;
    el.src = url;
    el.play().catch(end);
  });
}

async function readWithMgVoca(text: string, opts: ReadOptions, me: number): Promise<void> {
  const rate = await mgVocaSampleRate();
  const chunks = splitForSpeech(text);
  const render = (i: number) => synthesizeMg(chunks[i], opts.speaker ?? 0, opts.rate ?? 1);
  let next = chunks.length ? render(0) : null;
  for (let i = 0; i < chunks.length && me === run; i += 1) {
    const pcm = await next;
    // La phrase suivante se calcule pendant que celle-ci sonne.
    next = i + 1 < chunks.length ? render(i + 1) : null;
    if (pcm && me === run) await play(pcm, rate, me);
  }
}

function systemVoice(lang: string): SpeechSynthesisVoice | null {
  if (!("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang.toLowerCase().startsWith(lang)) || null;
}

function readWithSystem(text: string, voice: SpeechSynthesisVoice, opts: ReadOptions, me: number): Promise<void> {
  return new Promise((resolve) => {
    if (me !== run) return resolve();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = opts.rate ?? 1;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    finish = resolve;
    window.speechSynthesis.speak(u);
  });
}

/** Lit `text`. Une nouvelle lecture coupe la précédente. */
export async function readAloud(text: string, opts: ReadOptions = {}): Promise<ReadResult> {
  stopReading();
  const me = run;
  const clean = String(text || "").trim();
  if (!clean) return "done";
  const lang = opts.lang || (looksMalagasy(clean) ? "mg" : (navigator.language || "fr").slice(0, 2));
  emit(true);
  try {
    if (lang === "mg") {
      if (!(await isMgVocaInstalled())) return "mg-missing";
      await readWithMgVoca(clean, opts, me);
    } else {
      const voice = systemVoice(lang);
      if (!voice) return "no-voice";
      await readWithSystem(clean, voice, opts, me);
    }
    return me === run ? "done" : "stopped";
  } finally {
    if (me === run) {
      finish = null;
      emit(false);
    }
  }
}
