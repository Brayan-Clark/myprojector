import type { PlaylistItem } from "./items";

export type Submission = { text: string; sender: string; received: number };
export function submission(value: unknown): Submission | undefined {
  const row = typeof value === "string" ? { text: value, sender: "Mobile" } : (value as Partial<Submission>);
  if (typeof row?.text !== "string" || !row.text.trim() || row.text.length > 32768) return;
  return {
    text: row.text,
    sender: typeof row.sender === "string" ? row.sender.slice(0, 8) : "Mobile",
    received: Date.now(),
  };
}
export function inboxFrom(raw: string | null): Submission[] {
  try {
    const rows = JSON.parse(raw || "[]");
    if (!Array.isArray(rows)) return [];
    return rows
      .slice(0, 20)
      .filter((row) => submission(row) && Number.isFinite(row.received) && typeof row.sender === "string");
  } catch {
    return [];
  }
}
// Opt-in snapshot. Never serialize the full playlist, which contains local paths and operator notes.
export function publicProgram(rows: PlaylistItem[]) {
  return rows
    .filter((row) => ["text", "hymnes", "custom", "bible"].includes(row.type || "") && row.lyrics?.trim())
    .map((row) => ({ title: row.title.slice(0, 150), lyrics: row.lyrics }));
}
export function isTunnel(url: string) {
  const [a, b] = new URL(url).hostname.split(".").map(Number);
  return a === 100 && b >= 64 && b <= 127;
}

export function restoredPlaylist(raw: string | null, backup: string | null): PlaylistItem[] {
  for (const candidate of [raw, backup]) {
    if (!candidate) return [];
    try {
      const rows = JSON.parse(candidate);
      if (!Array.isArray(rows)) continue;
      const valid = rows.filter(
        (row) =>
          row &&
          ["number", "string"].includes(typeof row.id) &&
          typeof row.title === "string" &&
          typeof row.lyrics === "string",
      );
      if (!rows.length || valid.length) return valid;
    } catch {
      /* essayer la copie précédente */
    }
  }
  return [];
}
