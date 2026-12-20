import { it, expect } from "vitest";
import { arrange, warnings } from "./preparation";
import { DEFAULT_SPLIT } from "./slides";

const song = {
  type: "hymnes" as const,
  id: "a",
  title: "Chant",
  lyrics: "A\n\nB\n\nC",
};
it("répète le refrain sans modifier le recueil", () => {
  expect(arrange(song, [0, 1, 2, 1], "b")).toMatchObject({
    type: "custom",
    lyrics: "A\n\nB\n\nC\n\nB",
    id: "b",
  });
  expect(song.lyrics).toBe("A\n\nB\n\nC");
  expect(() => arrange(song, [3], "b")).toThrow();
});
it("distingue les contenus en ligne des médias locaux", () => {
  expect(warnings({ ...song, type: "youtube" }, DEFAULT_SPLIT)).toHaveLength(1);
  expect(warnings({ ...song, type: "image" }, DEFAULT_SPLIT)).toEqual([]);
  expect(warnings({ ...song, lyrics: " " }, DEFAULT_SPLIT)).toHaveLength(1);
});
it("contrôle les bornes du passage sans confondre 1 et 10", () => {
  expect(
    warnings(
      {
        ...song,
        type: "bible",
        lyrics: "10\nA\n\n11\nB",
        startVerse: "1",
        endVerse: "11",
      },
      DEFAULT_SPLIT,
    ),
  ).toEqual(["Verset introuvable • 1"]);
});
