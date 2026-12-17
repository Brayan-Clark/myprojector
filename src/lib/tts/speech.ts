// ---------------------------------------------------------------------------
// Lecture à voix haute — outils purs (testés par speech.test.ts).
// ---------------------------------------------------------------------------

/**
 * Découpe un texte en morceaux d'au plus `max` caractères, sur les fins de
 * phrase puis les virgules et les espaces : la première phrase sonne vite, et
 * la voix ne sature pas sur un long paragraphe.
 */
export function splitForSpeech(text: string, max = 260): string[] {
  const sentences = String(text || "").replace(/\s+/g, " ").trim().split(/(?<=[.!?…;:])\s+/).filter(Boolean);
  const out: string[] = [];
  for (const s of sentences) {
    let rest = s;
    while (rest.length > max) {
      let cut = rest.lastIndexOf(", ", max);
      if (cut < max / 3) cut = rest.lastIndexOf(" ", max);
      if (cut < max / 3) cut = max;
      out.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

// Mots très fréquents du malgache, rares ailleurs : suffisent à reconnaître un
// verset ou une strophe en malgache sans rien demander à l'opérateur.
const MG_WORDS = new Set([
  "ny", "sy", "ary", "izay", "dia", "fa", "ho", "tsy", "aho", "ianao", "izy", "isika", "izahay",
  "ianareo", "azy", "anao", "ahy", "amin", "ao", "eo", "any", "teo", "tao", "izao", "koa", "ireo",
  "ilay", "indray", "mba", "satria", "raha", "nefa", "kanefa", "andriamanitra", "jehovah", "jesosy",
  "tompo", "fiainana", "fitiavana", "olona", "tany", "lanitra", "hoe", "mpanompo", "zanaka",
]);

/** Le texte est-il (surtout) en malgache ? */
export function looksMalagasy(text: string): boolean {
  const words = String(text || "").toLowerCase().normalize("NFC").split(/[^a-zàâäéèêëìîïòôöùûüỳñ']+/).filter(Boolean);
  if (!words.length) return false;
  const hits = words.filter((w) => MG_WORDS.has(w.replace(/'.*$/, ""))).length;
  return hits / words.length >= 0.12 || hits >= 4;
}

/**
 * Texte d'une diapo, prêt à être lu : sans numéros de verset en tête de ligne,
 * sans balises Markdown, sans lignes vides.
 */
export function slideTextForSpeech(lines: string[]): string {
  return (lines || [])
    .map((l) => String(l || "")
      .replace(/^\s*\d+[.:]?\s+/, "")          // « 16 Fa toy izao… » → « Fa toy izao… »
      .replace(/^\s*#{1,6}\s*/, "")             // titres Markdown
      .replace(/[*_`~>|]/g, "")                 // emphase, citations, tableaux
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")  // liens : on garde le texte
      .trim())
    .filter((l) => l && !/^\d+$/.test(l))
    .map((l) => (/[.!?…:;,]$/.test(l) ? l : `${l},`))
    .join(" ")
    .replace(/,$/, ".");
}

/** Échantillons Float32 mono → WAV 16 bits (pour un essai enregistrable). */
export function wavBytes(samples: Float32Array, sampleRate: number): Uint8Array {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i += 1) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i += 1) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Uint8Array(buf);
}
