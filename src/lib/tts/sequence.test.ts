import { afterEach, describe, expect, it, vi } from "vitest";
import { readingSteps } from "./sequence";
import { readSequence, stopReading } from "./reader";

const first = { id: 1, version: "MG65", book: "Jaona", number: "1", title: "Jaona 1", lyrics: "1\nAlpha.\n\n2\nBeta." };
const second = { ...first, number: "2", lyrics: "1\nGamma." };
const chapters = [first, second, { ...second, version: "DIEM" }, { ...first, book: "Marka" }];

describe("Défilement de la lecture", () => {
  it("lit la diapo seule ou tout le chapitre sans prononcer les numéros", () => {
    expect([...readingSteps(first, 1, "slide")].map(s => s.text)).toEqual(["Beta."]);
    expect([...readingSteps(first, 1, "whole")].map(s => s.text)).toEqual(["Alpha.", "Beta."]);
  });
  it("s’arrête à la fin du livre dans la traduction affichée", () => {
    expect([...readingSteps(first, 1, "bookRemaining", undefined, chapters)].map(s => s.text)).toEqual(["Beta.", "Gamma."]);
    expect([...readingSteps(second, 0, "book", undefined, chapters)].map(s => s.index)).toEqual([0, 1, 0]);
    expect([...readingSteps(second, 0, "bookRemaining", undefined, chapters)].map(s => s.text)).toEqual(["Gamma."]);
  });
  it("respecte la découpe des présentations Markdown", () => {
    const item = { ...first, type: "markdown", lyrics: "# Titre\n---\nBonjour !\n---\nFin." };
    expect([...readingSteps(item, 1, "remaining")].map(s => s.text)).toEqual(["Bonjour !", "Fin."]);
  });
  it("ne continue pas sur un livre absent", () => {
    expect(() => [...readingSteps(first, 0, "book")]).toThrow("Livre introuvable");
  });
});

afterEach(() => vi.unstubAllGlobals());

it("attend la fin de la phrase et ne projette plus rien après un arrêt", async () => {
  const show = vi.fn();
  const speak = vi.fn();
  vi.stubGlobal("window", { speechSynthesis: { cancel: vi.fn(), speak, getVoices: () => [{ voiceURI: "fr", lang: "fr" }] } });
  vi.stubGlobal("SpeechSynthesisUtterance", class {});
  const result = readSequence(["Bonjour", "Bienvenue", "Fin"].map(text => ({ text, opts: { systemURI: "fr", lang: "fr" }, show })));
  await vi.waitFor(() => expect(speak).toHaveBeenCalledTimes(1));
  expect(show).toHaveBeenCalledTimes(1);
  speak.mock.calls[0][0].onend();
  await vi.waitFor(() => expect(speak).toHaveBeenCalledTimes(2));
  stopReading();
  expect(await result).toBe("stopped");
  expect(show).toHaveBeenCalledTimes(2);
});

it("annule un livre encore en cours de chargement", async () => {
  vi.stubGlobal("window", {});
  const show = vi.fn();
  async function* load() {
    await Promise.resolve();
    yield { text: "Bonjour", opts: {}, show };
  }
  const task = readSequence(load());
  stopReading();
  expect(await task).toBe("stopped");
  expect(show).not.toHaveBeenCalled();
});
