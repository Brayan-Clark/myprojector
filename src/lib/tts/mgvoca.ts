// ---------------------------------------------------------------------------
// MG-Voca : voix malgaches neuronales (Vehivavy, Lehilahy), sur ce poste.
//
// Le texte est préparé ici (mgText.ts, identique au mg_text.py d'origine) ;
// le modèle tourne côté Rust (src-tauri/src/voice.rs), avec la version
// officielle d'ONNX Runtime, téléchargée avec la voix.
//
// ⚠ Pas en WebAssembly dans la webview : sous WebKitGTK, sur les Celeron sans
// AVX (le matériel des églises), la session ne finissait jamais de se créer.
// Voir l'en-tête de voice.rs.
//
// Téléchargement (une fois, à la demande) : le moteur (13 Mo sous Linux),
// puis la configuration (empreinte du traitement du texte vérifiée), puis le
// modèle (21 Mo) depuis Hugging Face, révision figée.
//
// Voix entraînées sur Afrivoice Malagasy (Digital Umuganda, CC BY 4.0) ;
// moteur tiny-voca / mg-voca (Apache 2.0).
// ---------------------------------------------------------------------------
import type { Voice } from "./catalog";
import { invoke } from "@tauri-apps/api/core";
import { cleanUrl } from "../media";
import { downloadFile, listInstalled, removeInstalled } from "../library";
import { phonemize, NothingToPronounce } from "./mgText";

const REPO = "darioooooo0o/malagasy-tts-mgvoca";
const REVISION = "9474e447c0a9b63b44fea19e833f2999038738bf";
const BASE = `https://huggingface.co/${REPO}/resolve/${REVISION}/onnx/`;
const MODEL = { name: "mgvoca.onnx", size: 21356577 };
const CONFIG = { name: "mgvoca.json", size: 740 };
export const MGVOCA_BYTES = MODEL.size + CONFIG.size;
export const MGVOCA_DOWNLOAD_ID = "voice-mgvoca";
export const RUNTIME_DOWNLOAD_ID = "voice-runtime";
const SAMPLE_RATE = 24000;

interface VocaConfig {
  sample_rate: number;
  max_tokens: number;
  frontend_fingerprint: string;
}
export interface RuntimeStatus { supported: boolean; installed: boolean; download_bytes: number }

const fileUrl = (name: string) => cleanUrl(`/data/voices/${name}`)!;

/**
 * Empreinte (SHA-256) de notre traitement du texte malgache, attendue par le
 * modèle. Constante plutôt que calculée : `crypto.subtle` n'existe pas dans
 * toutes les webviews. speech.test.ts vérifie qu'elle égale le calcul.
 */
export const MG_FRONTEND_FINGERPRINT = "a248f563f8b0002e2f955d34c86e0e3d5b223011d95475f86a5b79901b3c0a5a";

export const runtimeStatus = () => invoke<RuntimeStatus>("voice_runtime_status");

export async function isMgVocaInstalled(): Promise<boolean> {
  try {
    const [files, rt] = await Promise.all([listInstalled("voices"), runtimeStatus()]);
    const size = (n: string) => files.find((f) => f.filename === n)?.size ?? 0;
    return rt.installed && size(MODEL.name) === MODEL.size && size(CONFIG.name) === CONFIG.size;
  } catch {
    return false;
  }
}

export async function downloadMgVoca(): Promise<void> {
  const rt = await runtimeStatus();
  if (!rt.supported) throw new Error("La voix malgache n'est pas disponible sur ce système.");
  if (!rt.installed) await invoke("voice_runtime_install");
  // La configuration d'abord : une version du modèle incompatible avec notre
  // traitement du texte est refusée avant de télécharger ses 21 Mo.
  await downloadFile({ url: BASE + CONFIG.name, kind: "voices", filename: CONFIG.name, id: `${MGVOCA_DOWNLOAD_ID}-config` });
  const cfg = (await (await fetch(fileUrl(CONFIG.name), { cache: "no-store" })).json()) as VocaConfig;
  if (cfg.frontend_fingerprint !== MG_FRONTEND_FINGERPRINT) {
    await removeInstalled("voices", CONFIG.name).catch(() => {});
    throw new Error("Version de la voix incompatible avec l'application.");
  }
  await downloadFile({ url: BASE + MODEL.name, kind: "voices", filename: MODEL.name, id: MGVOCA_DOWNLOAD_ID });
  if (!(await isMgVocaInstalled())) {
    await removeInstalled("voices", MODEL.name).catch(() => {});
    throw new Error("Téléchargement incomplet, réessayez.");
  }
}

export async function removeMgVoca(): Promise<void> {
  await invoke("voice_unload").catch(() => {});
  await removeInstalled("voices", MODEL.name);
  await removeInstalled("voices", CONFIG.name);
}

export const mgVocaSampleRate = async () => SAMPLE_RATE;

// Jetons d'une phrase → échantillons calculés par Rust.
async function runModel(ids: number[], stress: number[], speaker: 0 | 1, rate: number, model?: Voice): Promise<Float32Array> {
  const buf = await invoke<ArrayBuffer>("mgvoca_synthesize", { tokens: ids, stress, speaker, speed: rate, id: model?.id, sha256: model?.sha256 });
  return new Float32Array(buf);
}

/**
 * Une phrase → échantillons (Float32, 24 kHz), ou null si rien à prononcer.
 * Trop longue pour le modèle : coupée à l'espace la plus proche du milieu.
 */
export async function synthesizeMg(sentence: string, speaker: 0 | 1 = 0, rate = 1, model?: Voice): Promise<Float32Array | null> {
  const maxTokens = 350;
  let text = sentence.trim();
  if (!text) return null;
  if (!/[.!?…]$/.test(text)) text += ".";
  let p: { ids: number[]; stress: number[] };
  try {
    p = phonemize(text);
  } catch (err) {
    if (err instanceof NothingToPronounce) return null;
    throw err;
  }
  if (p.ids.length > maxTokens) {
    const mid = sentence.length / 2;
    const spaces: number[] = [];
    for (let i = 1; i < sentence.length - 1; i += 1) if (/\s/.test(sentence[i])) spaces.push(i);
    if (!spaces.length) return null;
    const cut = spaces.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a));
    const a = await synthesizeMg(sentence.slice(0, cut), speaker, rate, model);
    const b = await synthesizeMg(sentence.slice(cut), speaker, rate, model);
    if (!a || !b) return a || b;
    const both = new Float32Array(a.length + b.length);
    both.set(a);
    both.set(b, a.length);
    return both;
  }
  let pcm = await runModel(p.ids, p.stress, speaker, rate, model);
  // Le modèle ajoute parfois près d'une seconde de silence aux bords.
  let first = -1;
  let last = -1;
  for (let i = 0; i < pcm.length; i += 1) {
    if (Math.abs(pcm[i]) > 0.006) {
      if (first < 0) first = i;
      last = i;
    }
  }
  const margin = Math.round(0.1 * SAMPLE_RATE);
  if (first >= 0) pcm = pcm.slice(Math.max(0, first - margin), last + margin + 1);
  let peak = 0;
  for (let i = 0; i < pcm.length; i += 1) peak = Math.max(peak, Math.abs(pcm[i]));
  if (peak > 0.99) for (let i = 0; i < pcm.length; i += 1) pcm[i] = (pcm[i] / peak) * 0.99;
  return pcm;
}
