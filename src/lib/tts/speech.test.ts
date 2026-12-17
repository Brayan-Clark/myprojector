import { describe, expect, it } from "vitest";
import { frontendIdentityJson, phonemize, numberWords } from "./mgText";
import { splitForSpeech, looksMalagasy, slideTextForSpeech, wavBytes } from "./speech";
import { MG_FRONTEND_FINGERPRINT } from "./mgvoca";

import { sha256Hex } from "./sha256";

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
