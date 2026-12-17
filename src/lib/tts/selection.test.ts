import { describe, expect, it } from "vitest";
import { detectLanguage, languageFor, resolveVoice, voiceScopes, type SpeechItem } from "./selection";

const item: SpeechItem = {
  type: "bible", book: "Jean", book_index: 43, number: "3", title: "Jean 3",
  version: "Louis_Segond.SQLite3", lyrics: "Car Dieu a tant aimé le monde", id: 3,
};
const voices = [
  { id: "mgvoca", label: "MG-Voca", speakers: 2, lang: "mg" },
  { id: "marie", label: "Marie", speakers: 1, lang: "fr" },
  { id: "paul", label: "Paul", speakers: 4, lang: "fr" },
  { id: "system:fr", label: "Français", speakers: 1, lang: "fr", system: true },
];
const scopes = voiceScopes(item, "fr");
const [chapter, book, version, french] = scopes;
const marie = { id: "marie", variant: 0 };
const paul = { id: "paul", variant: 3 };
const rules = { [book.key]: paul, [french.key]: marie };

describe("Langue de lecture", () => {
  it.each([
    ["Car Dieu a tant aimé le monde qu’il a donné son Fils", "fr"],
    ["Bonjour à tous et bienvenue", "fr"],
    ["Ary hoy Jesosy taminy: Izaho no lalana sy fahamarinana ary fiainana.", "mg"],
    ["Manao ahoana daholo", "mg"],
    ["Porque de tal manera amó Dios al mundo", "es"],
    ["¡Buenos días a todos!", "es"],
    ["For God so loved the world", "en"],
    ["Amen", undefined], ["123", undefined], ["", undefined],
  ])("%s", (text, expected) => expect(detectLanguage(text)).toBe(expected));

  it("emploie la traduction pour les versets très courts", () => {
    expect(languageFor(item, "Amen")).toBe("fr");
    expect(languageFor({ ...item, version: "MG65.SQLite3" }, "Amen")).toBe("mg");
    expect(languageFor({ ...item, version: "RVR1960.db" }, "Amen")).toBe("es");
  });
  it("consulte le reste du contenu quand la diapo est ambiguë", () => {
    expect(languageFor({ ...item, version: undefined }, "Amen")).toBe("fr");
    expect(languageFor({ ...item, version: undefined }, "Buenos días a todos")).toBe("es");
  });
});

describe("Préférences de lecture", () => {
  it("sépare les chapitres, les livres et les traductions", () => {
    const next = voiceScopes({ ...item, number: "4" }, "fr");
    expect(next[0]).not.toEqual(chapter);
    expect(next[1]).toEqual(book);
    const other = voiceScopes({ ...item, book_index: 44, book: "Actes" }, "fr");
    expect(other[1].key).not.toEqual(book.key);
    expect(other[2]).toEqual(version);
    expect(voiceScopes({ ...item, version: "S21" })[1].key).not.toEqual(book.key);
  });
  it("évite les collisions entre deux recueils avec le même identifiant de chant", () => {
    const hymn = { id: 1, type: "hymnes", title: "A", lyrics: "abc", book: "A" };
    expect(voiceScopes(hymn)[0].key).not.toEqual(voiceScopes({ ...hymn, book: "B" })[0].key);
    expect(voiceScopes(hymn)[1]).toEqual(voiceScopes({ ...hymn, id: 2 })[1]);
  });
  it("donne la priorité au choix temporaire puis au contenu, au livre et à la langue", () => {
    const override = { ...rules, [chapter.key]: marie };
    expect(resolveVoice(voices, "fr", scopes, override, paul)).toMatchObject({ voice: { id: "paul" }, variant: 3 });
    expect(resolveVoice(voices, "fr", scopes, override).voice?.id).toBe("marie");
    expect(resolveVoice(voices, "fr", scopes, rules, undefined, marie).voice?.id).toBe("paul");
    expect(resolveVoice(voices, "fr", scopes, { [french.key]: marie }, undefined, paul).voice?.id).toBe("marie");
  });
  it("ignore une voix désinstallée et préfère une voix locale du bon langage", () => {
    expect(resolveVoice(voices.slice(0, 2), "fr", scopes, rules).voice?.id).toBe("marie");
    expect(resolveVoice(voices, "fr", scopes, {}).voice?.id).toBe("marie");
    expect(resolveVoice(voices, "mg", [], {}, undefined, undefined, 1).variant).toBe(1);
    expect(resolveVoice(voices, "es", [], {}).voice).toBeUndefined();
  });
});
