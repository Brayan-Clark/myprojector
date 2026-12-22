import { invoke, isTauri } from "@tauri-apps/api/core";
import { blocksToMarkdown } from "./sabbathSchool";
import { newItemId, type PlaylistItem } from "./items";

export const modes = [
  "Mission Spotlight",
  "Récits missionnaires",
  "Vidéos des leçons",
  "Explorer",
  "Leçons en PDF",
  "Leçons audio",
  "Lectures des offrandes",
  "Semaine de la famille",
] as const;
export type Resource = {
  title: string;
  group?: string;
  index?: string;
  video?: string;
  fileType?: "video" | "document" | "audio";
  text?: string;
};
export function quarter(d: Date) {
  return d.getFullYear() + "-0" + (Math.floor(d.getMonth() / 3) + 1);
}
export function resourcePath(mode: number, lang: string, q: string) {
  if (mode === 3) return lang + "/explore/index.json";
  if (mode === 6 || mode === 7)
    return (
      lang +
      "/explore/" +
      (mode === 6 ? "stewardship-offertory-readings-" : "family-wop-") +
      q.slice(0, 4) +
      "/sections/index.json"
    );
  if (mode === 2 || mode === 4 || mode === 5)
    return (
      lang +
      "/ss/" +
      q +
      "/" +
      (mode === 2 ? "video" : mode === 4 ? "pdf" : "audio") +
      ".json"
    );
  return (
    lang +
    "/explore/mission-" +
    (mode === 0 ? "spotlight" : "story-readings") +
    "-" +
    q +
    "/sections/index.json"
  );
}
function clip(v: any, group: string): Resource[] {
  if (
    !/^https:\/\/sabbath-school-(media|pdf|resources-assets)\.adventech\.io\/.+\.(mp4|mp3|pdf)(\?.*)?$/.test(
      v?.src,
    )
  )
    return [];
  const ext = v.src.split("?")[0].split(".").pop();
  return [
    {
      title: String(v.title || v.target || group),
      group: group ? String(group) : undefined,
      video: v.src,
      fileType: ext === "pdf" ? "document" : ext === "mp3" ? "audio" : "video",
    },
  ];
}
export function resources(data: any): Resource[] {
  if (Array.isArray(data))
    return data.flatMap(
      (g) =>
        g.clips?.flatMap((v: any) => clip(v, g.artist)) ||
        clip(g, g.artist || g.target),
    );
  if (data.segments)
    return data.segments.flatMap((s: any) => {
      const text = blocksToMarkdown(s.blocks || []);
      return [
        ...[s.video, s.pdf, s.audio]
          .flatMap((a) => (Array.isArray(a) ? a : []))
          .flatMap((v: any) => clip(v, data.title)),
        ...(text.trim() ? [{ text, title: String(s.title || data.title || "") }] : []),
      ];
    });
  return (data.groups || data.sections || []).flatMap((g: any) =>
    (g.documents || g.resources || [])
      .filter((r: any) => typeof r.index === "string")
      .map((r: any) => ({
        group: String(g.title || data.title || ""),
        title: String(r.title || r.index),
        index: r.index + (g.resources ? "/sections" : "") + "/index.json",
      })),
  );
}
export async function catalogue(path: string): Promise<Resource[]> {
  if (!/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)+\.json$/i.test(path))
    throw Error("Adresse inconnue");
  const browser = async () => {
    const res = await fetch("https://sabbath-school.adventech.io/api/v3/" + path, {
      cache: "no-cache", redirect: "error", signal: AbortSignal.timeout?.(12000),
    });
    if (!res.ok) throw Error("Catalogue inaccessible · " + res.status);
    const limit = 8 * 1024 * 1024;
    const reader = res.body?.getReader();
    if (!reader) throw Error("Catalogue vide");
    const decoder = new TextDecoder();
    let size = 0, text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      if ((size += value.byteLength) > limit) {
        await reader.cancel();
        throw Error("Catalogue trop volumineux");
      }
      text += decoder.decode(value, { stream: true });
    }
  };
  // Certains environnements AppImage et WebKit utilisent des magasins de certificats distincts.
  const data = isTauri()
    ? await invoke<string>("adventech_catalog", { path }).catch(async (error) => {
        if (/404|403|volumineux/i.test(String(error))) throw error;
        try { return await browser(); }
        catch { throw error; }
      })
    : await browser();
  if (data.trimStart().startsWith("<"))
    throw Error(
      "Pas de catalogue publié pour cette sélection. Essayez une autre langue ou un autre trimestre.",
    );
  const rows = resources(JSON.parse(data));
  if (!rows.length)
    throw Error("Aucun contenu projetable dans cette publication.");
  return rows;
}
export function schedule(items: PlaylistItem[], start: string) {
  const [h, m] = start.split(":").map(Number);
  let current = (h || 0) * 60 + (m || 0);
  const rows = items.map((item) => {
    const minutes = Number.isFinite(item.minutes)
      ? Math.max(0, Math.min(1440, item.minutes!))
      : 0;
    const time = current;
    current += minutes;
    return { item, time, minutes };
  });
  return { rows, end: current };
}
export function hhmm(minutes: number) {
  return [Math.floor(minutes / 60) % 24, Math.floor(minutes) % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
}
export function conferenceNotes(text: string): PlaylistItem[] {
  return text
    .split(/^---\s*$/m)
    .filter((t) => t.trim())
    .map((t) => {
      const [title, ...lines] = t.trim().split("\n");
      return {
        id: newItemId(),
        title: title.slice(0, 150),
        type: "text",
        lyrics: lines.join("\n").trim() || title,
      };
    });
}
export function cueAt(times: number[], position: number) {
  let i = -1;
  while (i + 1 < times.length && times[i + 1] <= position) i++;
  return i;
}
