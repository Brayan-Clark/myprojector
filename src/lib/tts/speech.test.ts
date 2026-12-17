import { describe, expect, it } from "vitest";
import { frontendIdentityJson, phonemize, numberWords } from "./mgText";
import { splitForSpeech, looksMalagasy, slideTextForSpeech, wavBytes } from "./speech";
import { MG_FRONTEND_FINGERPRINT } from "./mgvoca";

// SHA-256 minimal (le projet n'a pas les types de Node pour `node:crypto`).
function sha256Hex(text: string): string {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const bytes = new TextEncoder().encode(text);
  const len = bytes.length;
  const padded = new Uint8Array((((len + 9 + 63) >> 6) << 6));
  padded.set(bytes);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 4, len * 8);
  view.setUint32(padded.length - 8, Math.floor(len / 0x20000000));
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < padded.length; o += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(o + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 64; i += 1) {
      const t1 = (k + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      k = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    [a, b, c, d, e, f, g, k].forEach((v, i) => { h[i] = (h[i] + v) >>> 0; });
  }
  return h.map((v) => v.toString(16).padStart(8, "0")).join("");
}

/**
 * ⚠ La voix MG-Voca refuse un traitement du texte différent du sien : ces
 * valeurs viennent du `mg_text.py` d'origine. Ne pas les « mettre à jour »
 * pour faire passer un test — c'est le code qu'il faut corriger.
 */
describe("texte malgache (MG-Voca)", () => {
  it("a la même empreinte que l'original", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    const fp = sha256Hex(frontendIdentityJson());
    expect(fp).toBe("a248f563f8b0002e2f955d34c86e0e3d5b223011d95475f86a5b79901b3c0a5a");
    // La constante utilisée au téléchargement de la voix.
    expect(MG_FRONTEND_FINGERPRINT).toBe(fp);
  });
  it("dit les nombres en malgache, unités d'abord", () => {
    expect(numberWords(21)).toBe("iraika amby roapolo");
    expect(numberWords(1999)).toBe("sivy amby sivifolo sy sivinjato sy arivo");
    expect(numberWords(123456789)).toBe("sivy amby valopolo sy fitonjato sy enina arivo sy dimy alina sy efatra hetsy sy telo amby roapolo amby zato tapitrisa");
  });
  it("produit les mêmes jetons et accents toniques que l'original", () => {
    const a = phonemize("Manao ahoana daholo! Ireto ny vaovao farany eto Madagasikara.");
    expect(a.ids).toEqual([1, 25, 38, 26, 38, 42, 3, 38, 21, 42, 38, 26, 38, 3, 18, 38, 21, 42, 24, 42, 8, 40, 29, 39, 31, 42, 3, 26, 41, 3, 32, 38, 42, 32, 38, 42, 3, 19, 38, 29, 38, 26, 41, 3, 39, 31, 42, 3, 25, 38, 18, 38, 20, 38, 30, 40, 23, 38, 29, 38, 6, 2]);
    expect(a.stress).toEqual([0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
    const b = phonemize("Ny 18/11/2026 tamin'ny 14:30, nandoa Ar 25 000 i Atoa Rakoto.");
    expect(b.ids).toEqual([1, 26, 41, 3, 32, 38, 24, 42, 3, 38, 25, 17, 40, 26, 26, 41, 3, 19, 42, 24, 42, 3, 26, 42, 32, 38, 25, 17, 29, 38, 3, 39, 26, 40, 26, 38, 3, 38, 25, 17, 41, 3, 29, 42, 38, 28, 42, 24, 42, 3, 30, 41, 3, 29, 42, 38, 3, 38, 29, 40, 32, 42, 3, 31, 38, 25, 40, 26, 26, 41, 3, 39, 19, 38, 31, 29, 38, 3, 38, 25, 17, 40, 26, 26, 41, 3, 19, 42, 24, 42, 3, 42, 29, 38, 3, 30, 41, 3, 31, 39, 24, 42, 28, 42, 24, 42, 3, 25, 40, 26, 40, 31, 29, 38, 5, 26, 38, 26, 18, 42, 38, 3, 18, 40, 25, 41, 3, 38, 29, 40, 32, 42, 3, 30, 41, 3, 29, 42, 38, 3, 38, 24, 40, 26, 38, 3, 38, 29, 40, 38, 29, 41, 3, 40, 3, 38, 26, 18, 29, 40, 38, 25, 38, 31, 42, 38, 3, 29, 38, 23, 42, 31, 42, 6, 2]);
    expect(b.stress).toEqual([0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
  });
});

describe("lecture à voix haute", () => {
  it("reconnaît le malgache", () => {
    expect(looksMalagasy("Fa toy izao no nitiavan'Andriamanitra izao tontolo izao")).toBe(true);
    expect(looksMalagasy("Ry Jehovah Tompo ô, Ianao no fiarovana")).toBe(true);
    expect(looksMalagasy("Car Dieu a tant aimé le monde qu'il a donné son Fils unique")).toBe(false);
    expect(looksMalagasy("Amazing grace, how sweet the sound")).toBe(false);
    expect(looksMalagasy("")).toBe(false);
  });
  it("lit une diapo sans numéro de verset ni Markdown", () => {
    expect(slideTextForSpeech(["16", "Fa toy izao no nitiavan'Andriamanitra", "izao tontolo izao"]))
      .toBe("Fa toy izao no nitiavan'Andriamanitra, izao tontolo izao.");
    expect(slideTextForSpeech(["## **Fanambarana**", "- [Lahatsoratra](https://x.y)"])).toBe("Fanambarana, - Lahatsoratra.");
    expect(slideTextForSpeech([])).toBe("");
  });
  it("découpe en phrases courtes", () => {
    expect(splitForSpeech("Andro voalohany. Andro faharoa! Ary?")).toEqual(["Andro voalohany.", "Andro faharoa!", "Ary?"]);
    expect(splitForSpeech("teny ".repeat(100), 60).every((c) => c.length <= 61)).toBe(true);
  });
  it("fabrique un WAV valide", () => {
    const w = wavBytes(new Float32Array([0, 1, -1]), 24000);
    expect(w.length).toBe(50);
    expect(String.fromCharCode(...w.slice(0, 4))).toBe("RIFF");
  });
});
