import { invoke } from "@tauri-apps/api/core";
import seed from "./piper.json";
import { sha256Hex } from "./sha256";

export interface Voice {
  id: string;
  repo: string;
  revision: string;
  engine: "piper" | "mms" | "mgvoca";
  lang: string;
  label: string;
  file: string;
  license: string;
  speakers: number;
  size?: number;
  sha256?: string;
}
interface Repo {
  id: string;
  sha: string;
  gated?: boolean;
  private?: boolean;
  tags?: string[];
  siblings: { rfilename: string; size?: number; lfs?: { sha256?: string } }[];
}
const languages = new Map(Object.entries(seed.languages).map(([lang, code]) => [code, lang]));
languages.set("mlg", "mg");
const validRepo = /^[a-zA-Z0-9][\w.-]{0,95}\/[a-zA-Z0-9][\w.-]{0,95}$/;
const identity = (repo: string, file: string) => sha256Hex(repo + ":" + file).slice(0, 24);

export function discover(repo: Repo): Voice[] {
  if (!repo || repo.private || repo.gated || !validRepo.test(repo.id) || !/^[a-f0-9]{40}$/.test(repo.sha)
      || !Array.isArray(repo.siblings)) return [];
  const files = new Set(repo.siblings.map(s => s.rfilename));
  const mms = repo.id.toLowerCase().match(/mms-tts-([a-z]{3})(?:-|$)/);
  const results: Voice[] = [];
  for (const { rfilename: file, size, lfs } of repo.siblings) {
    if (!file.endsWith(".onnx") || file.split("/").some(p => !/^[\w-][\w.-]*$/.test(p))) continue;
    const stem = file.split("/").pop()!.slice(0, -5);
    const locale = stem.match(/^([a-z]{2})_[A-Z]{2}-[\w-]+$/);
    const base = { id: identity(repo.id, file), repo: repo.id, revision: repo.sha, file, size,
      sha256: lfs?.sha256, speakers: 1 };
    if (locale && files.has(file + ".json")) {
      results.push({ ...base, engine: "piper", lang: locale[1], label: stem,
        license: repo.tags?.find(t => t.startsWith("license:"))?.slice(8) || "Licence à vérifier" });
    } else if (/mgvoca/i.test(stem) && files.has(file.slice(0, -5) + ".json")
        && !(repo.id === "darioooooo0o/malagasy-tts-mgvoca" && file === "onnx/mgvoca.onnx")) {
      results.push({ ...base, engine: "mgvoca", lang: "mg", label: stem, speakers: 2,
        license: repo.tags?.find(t => t.startsWith("license:"))?.slice(8) || "Licence à vérifier" });
    } else if (mms && file === (files.has("onnx/model_quantized.onnx") ? "onnx/model_quantized.onnx" : "onnx/model.onnx")
      && ["config.json", "vocab.json", "tokenizer_config.json"].every(f => files.has(f))) {
      results.push({ ...base, engine: "mms", lang: languages.get(mms[1]) || mms[1],
        label: repo.id.split("/")[1], license: "CC BY-NC 4.0 · non commercial" });
    }
  }
  return results;
}

const bundled: Voice[] = Object.entries(seed.models).map(([label, info]) => {
  const [locale, name, quality] = label.split("-");
  const lang = locale.slice(0, 2);
  const file = [lang, locale, name, quality, label + ".onnx"].join("/");
  return { id: identity(seed.source, file), repo: seed.source, revision: seed.revision,
    label, file, engine: "piper", lang, license: "Licence à vérifier",
    speakers: info.speakers, size: info.size, sha256: info.sha256 };
});
for (const [author, sha, file] of [
  ["elloza", "d7a0998aec609849544bbd5813db358948f5b0f0", "onnx/model_quantized.onnx"],
  ["neonwatty", "14e10f3e7df5a97cd6ecccf9355e2a977576e336", "onnx/model.onnx"],
]) {
  const repo = author + "/mms-tts-mlg-onnx";
  bundled.push({ id: identity(repo, file), repo, revision: sha, file, label: "MMS malgache",
    lang: "mg", engine: "mms", speakers: 1, license: "CC BY-NC 4.0 · non commercial" });
}

const CACHE = "tts.catalog.v1";
export function catalog(): Voice[] {
  const all = new Map(bundled.map(v => [v.id, v]));
  try {
    for (const v of JSON.parse(localStorage.getItem(CACHE) || "[]")) all.set(v.id, v);
  } catch { /* Le catalogue intégré reste disponible. */ }
  return [...all.values()];
}
export const refreshDue = () => Date.now() >= Number(localStorage.getItem("tts.nextCheck") || 0);

async function lookup(query: string, order?: string) {
  const data = await invoke<Repo | Repo[]>("voice_hub", { query, order });
  return (Array.isArray(data) ? data : [data]).flatMap(discover);
}

export async function refreshCatalog(search = "") {
  const jobs = search
    ? [lookup(search, validRepo.test(search) ? undefined : "downloads")]
    : [lookup(seed.source), lookup("mgvoca", "lastModified"), lookup("piper", "lastModified"), lookup("piper", "downloads"),
       lookup("mms-tts", "lastModified"), lookup("Xenova/mms-tts", "downloads"), lookup("mms-tts-mlg", "downloads")];
  const responses = await Promise.allSettled(jobs);
  const all = new Map(catalog().map(v => [v.id, v]));
  const added = new Set<string>();
  const matches = new Set<string>();
  let failures = 0;
  for (const r of responses) {
    if (r.status === "rejected") { failures++; continue; }
    for (const v of r.value) {
      matches.add(v.id);
      // Une actualisation ne doit pas modifier l’empreinte d’un modèle déjà installé.
      if (!all.has(v.id)) {
        all.set(v.id, v);
        added.add(v.id);
      }
    }
  }
  if (!search) localStorage.setItem("tts.nextCheck", String(Date.now() + (failures ? 600000 : 86400000)));
  if (failures === jobs.length) throw new Error("Hugging Face inaccessible ou dépôt introuvable. Catalogue local conservé.");
  localStorage.setItem(CACHE, JSON.stringify([...all.values()]));
  return { matches, added: added.size, newIds: added, failures };
}
