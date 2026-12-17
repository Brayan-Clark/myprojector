import { afterEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { catalog, discover, refreshCatalog, refreshDue } from "./catalog";
import { mmsTokens, piperTokens } from "./models";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const repo = (id: string, ...files: string[]) => ({
  id, sha: "a".repeat(40), siblings: files.map(rfilename => ({ rfilename })),
});
const model = "fr_FR-essai-medium.onnx";
const example = repo("auteur/piper-essai", model, model + ".json");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("Catalogue de voix", () => {
  it("conserve les voix de départ hors connexion", () => {
    const voices = catalog();
    expect(voices.filter(v => v.engine === "piper").length).toBeGreaterThanOrEqual(193);
    expect(voices.filter(v => v.lang === "mg").length).toBeGreaterThanOrEqual(2);
    expect(new Set(voices.map(v => v.id)).size).toBe(voices.length);
    expect(voices.find(v => v.label === "es_ES-carlfm-x_low")?.file).toBe("es/es_ES/carlfm/x_low/es_ES-carlfm-x_low.onnx");
  });
  it("reconnaît Piper et distingue les fournisseurs", () => {
    const [v] = discover(example);
    expect(v).toMatchObject({ lang: "fr", engine: "piper" });
    expect(discover({ ...example, id: "autre/essai" })[0].id).not.toBe(v.id);
  });
  it("préfère le modèle MMS quantifié et reconnaît le malgache", () => {
    const files = ["onnx/model.onnx", "onnx/model_quantized.onnx", "config.json", "vocab.json", "tokenizer_config.json"];
    expect(discover(repo("auteur/mms-tts-mlg-onnx", ...files))).toMatchObject([
      { lang: "mg", file: files[1], engine: "mms" },
    ]);
  });
  it("découvre les variantes de MG-Voca avec leur configuration", () => {
    expect(discover(repo("auteur/mgvoca", "mgvoca.onnx", "mgvoca.json"))[0]).toMatchObject({ engine: "mgvoca", speakers: 2 });
  });
  it("écarte les dépôts protégés, chemins invalides et modèles incomplets", () => {
    for (const bad of [{ ...example, private: true }, { ...example, gated: true }, { ...example, sha: "main" },
      repo("a/b", model), repo("a/b", "../" + model, "../" + model + ".json")]) expect(discover(bad)).toEqual([]);
  });
  it("fusionne les résultats et conserve le cache si la connexion est perdue", async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) });
    vi.mocked(invoke).mockResolvedValue([example]);
    expect(refreshDue()).toBe(true);
    expect((await refreshCatalog()).added).toBe(1);
    expect(refreshDue()).toBe(false);
    expect((await refreshCatalog()).added).toBe(0);
    vi.mocked(invoke).mockRejectedValue(new Error());
    await expect(refreshCatalog()).rejects.toThrow("Catalogue local conservé");
    expect(catalog().some(v => v.repo === example.id)).toBe(true);
  });
  it("interroge un dépôt précis sans lancer toute l’actualisation", async () => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
    vi.mocked(invoke).mockResolvedValue(example);
    expect((await refreshCatalog(example.id)).matches.size).toBe(1);
    expect(invoke).toHaveBeenCalledExactlyOnceWith("voice_hub", { query: example.id, order: undefined });
  });
});

it("encode les lettres MMS et les séparateurs même lorsque le jeton vaut zéro", () => {
  expect(mmsTokens("A’b!", { a: 0, "'": 2, b: 3 }, 0)).toEqual([0, 0, 0, 2, 0, 3, 0]);
  expect(() => mmsTokens("?!", {}, 0)).toThrow();
});
it("encode les bornes et les séparateurs Piper", () => {
  expect(piperTokens("a!", { "^": [1], _: [0], "$": [2], a: [9], "!": [4] })).toEqual([1, 0, 9, 0, 4, 0, 2]);
});
