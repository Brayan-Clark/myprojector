import { invoke } from "@tauri-apps/api/core";
import { downloadFile, listInstalled, readInstalledJson, removeInstalled } from "../library";
import { runtimeStatus, synthesizeMg, MG_FRONTEND_FINGERPRINT } from "./mgvoca";
import type { Voice } from "./catalog";

export const MODEL_PROGRESS = "voice-catalog";
const prefix = (v: Voice) => "catalog-" + v.id;
const configs = (v: Voice) => v.engine === "piper" ? [v.file + ".json"] :
  v.engine === "mgvoca" ? [v.file.slice(0, -5) + ".json"] : ["config.json", "vocab.json", "tokenizer_config.json"];
const files = (v: Voice) => [prefix(v) + ".onnx", ...configs(v).map((_, i) => prefix(v) + "-" + i + ".json")];

export function mmsTokens(text: string, vocab: Record<string, number>, blank: number) {
  const ids = [blank];
  for (const c of text.toLowerCase().replace(/’/g, "'").normalize("NFC")) {
    if (Number.isInteger(vocab[c])) ids.push(vocab[c], blank);
  }
  if (ids.length === 1) throw new Error("Aucun caractère reconnu par cette voix MMS.");
  return ids;
}

export function piperTokens(ipa: string, map: Record<string, number[]>) {
  const ids = [...map["^"], ...map["_"]];
  for (const c of ipa.normalize("NFD")) {
    if (map[c]) ids.push(...map[c], ...map["_"]);
  }
  return [...ids, ...map["$"]];
}

export async function prepareVoice(v: Voice, speaker: number, speed: number) {
  const [cfg, vocab, tokenizer] = await Promise.all(files(v).slice(1).map(async f =>
    JSON.parse(await readInstalledJson("voices", f))));
  if (v.engine === "mgvoca") {
    if (cfg.frontend_fingerprint !== MG_FRONTEND_FINGERPRINT || cfg.sample_rate !== 24000 ||
        JSON.stringify(cfg.voices) !== '["F","M"]') throw new Error("Version MG-Voca incompatible.");
    return { rate: 24000, count: 2, render: (text: string) => synthesizeMg(text, speaker === 1 ? 1 : 0, speed, v) };
  }
  let scales = [0.667, 1, 0.8];
  let encode: (text: string) => Promise<number[]>;
  let rate = 16000;
  let count = 1;
  if (v.engine === "mms") {
    if (cfg.model_type !== "vits" || cfg.sampling_rate !== rate || !tokenizer.add_blank || tokenizer.phonemize ||
        tokenizer.is_uroman || !Number.isInteger(vocab[tokenizer.pad_token]) ||
        !Object.values<number>(vocab).every(i => Number.isInteger(i) && i >= 0 && i < cfg.vocab_size))
      throw new Error("Ce modèle MMS nécessite un autre traitement du texte.");
    encode = async text => mmsTokens(text, vocab, vocab[tokenizer.pad_token]);
  } else {
    rate = cfg.audio?.sample_rate;
    count = cfg.num_speakers ?? 1;
    if (!Number.isInteger(rate) || rate < 8000 || rate > 96000 || !Number.isInteger(count) || count < 1 || count > 4096 ||
        !cfg.phoneme_id_map || !cfg.espeak?.voice || (cfg.phoneme_type && cfg.phoneme_type !== "espeak"))
      throw new Error("Configuration Piper incompatible.");
    const inference = cfg.inference || {};
    scales = [inference.noise_scale ?? 0.667, (inference.length_scale ?? 1) / speed, inference.noise_w ?? 0.8];
    const { phones } = await import("./espeak");
    encode = async text => piperTokens(await phones(text, cfg.espeak.voice), cfg.phoneme_id_map);
  }
  return { rate, count, async render(text: string) {
    const tokens = await encode(text);
    const request = { id: v.id, sha256: v.sha256, engine: v.engine, tokens, scales,
      speaker: Math.min(Math.max(0, speaker), count - 1) };
    return new Float32Array(await invoke<ArrayBuffer>("catalog_synthesize", { request }));
  }};
}

export async function installedVoices(voices: Voice[]) {
  const disk = new Map((await listInstalled("voices")).map(f => [f.filename, f.size]));
  const installed: Voice[] = [];
  for (const v of voices) {
    if (!files(v).every(f => disk.get(f))) continue;
    const cfg = await readInstalledJson("voices", files(v)[1]).then(s => JSON.parse(s)).catch(() => ({}));
    installed.push({ ...v, speakers: v.engine === "piper" ? Math.max(1, Math.min(4096, Number(cfg?.num_speakers) || 1)) : v.speakers });
  }
  return installed;
}

export async function removeVoice(v: Voice) {
  await invoke("voice_unload");
  for (const f of files(v)) {
    for (const name of [f, f + ".part"]) await removeInstalled("voices", name);
  }
}

export async function installVoice(v: Voice) {
  const rt = await runtimeStatus();
  if (!rt.supported) throw new Error("Moteur indisponible sur ce système.");
  if (!rt.installed) await invoke("voice_runtime_install");
  const names = files(v);
  const get = (path: string, index: number) => downloadFile({
    kind: "voices", id: MODEL_PROGRESS, filename: names[index],
    url: "https://huggingface.co/" + v.repo + "/resolve/" + v.revision + "/" + path,
  });
  try {
    for (const [i, f] of configs(v).entries()) await get(f, i + 1);
    const voice = await prepareVoice(v, 0, 1);
    await get(v.file, 0);
    // Vérifie le graphe et le format de sortie avant de signaler l'installation.
    const pcm = await voice.render(v.engine === "mgvoca" ? "Manao ahoana." : v.engine === "piper" ? "Test." : "a b");
    if (!pcm?.length) throw new Error("Ce modèle ne produit aucun son.");
    return { ...v, speakers: voice.count };
  } catch (error) {
    await removeVoice(v).catch(() => {});
    throw error;
  }
}
