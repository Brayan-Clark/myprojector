import { it, expect } from "vitest";
import { restoredPlaylist, publicProgram, inboxFrom, isTunnel, submission } from "./desk";
it("partage uniquement les textes publics", () => {
  expect(
    publicProgram([
      { id: "1", title: "Test", type: "text", lyrics: "public", operatorNote: "privé" },
      { id: "2", title: "Photo", type: "image", lyrics: "/secret" },
    ]),
  ).toEqual([{ title: "Test", lyrics: "public" }]);
});
it("borne la réception et ignore les données invalides", () => {
  expect(inboxFrom("bad")).toEqual([]);
  expect(submission(" ".repeat(20))).toBeUndefined();
  expect(submission("x".repeat(32769))).toBeUndefined();
  expect(inboxFrom(JSON.stringify(Array(23).fill(submission("Programme"))))).toHaveLength(20);
});
it("identifie les adresses du VPN", () => {
  for (const b of [63, 64, 127, 128])
    expect(isTunnel("http://100." + b + ".1.1:11224")).toBe(b === 64 || b === 127);
});
it("récupère une copie après corruption et respecte un effacement volontaire", () => {
  const rows = [{ id: "1", title: "Jean", lyrics: "Texte" }];
  const copy = JSON.stringify(rows);
  expect(restoredPlaylist("[", copy)).toEqual(rows);
  expect(restoredPlaylist("[]", copy)).toEqual([]);
  expect(restoredPlaylist(null, copy)).toEqual([]);
  expect(restoredPlaylist("{}", "bad")).toEqual([]);
});
