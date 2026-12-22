import { it, expect } from "vitest";
import {
  quarter,
  resources,
  resourcePath,
  conferenceNotes,
  cueAt,
  schedule,
  hhmm,
} from "./events";
import { getSlides } from "./slides";
import { templateItems, findTemplate } from "./serviceTemplates";
import { assembleSabbathPlan } from "./sabbathPlan";
import { arrange } from "./preparation";
import { trackForSong } from "./audioTrack";

it("préserve les étapes et les notes internes sans les projeter", () => {
  const rows = templateItems(findTemplate("conference")!);
  expect(rows[4].operatorNote).toBeTruthy();
  expect(rows[4].lyrics).toBe("");
  expect(hhmm(schedule(rows, "23:30").end)).toBe("00:47");
  expect(hhmm(schedule(rows, "09:00").rows[1].time)).toBe("09:05");
});
it("utilise la classe choisie et respecte la désactivation de Mofon’aina", () => {
  const plan = assembleSabbathPlan(
    "2026-12-26",
    {},
    "madagascar-sekoly",
    false,
  );
  expect(plan.items[0].title).toBe("Hira fanokafana");
  expect(plan.missing).toHaveLength(1);
});
it("suit les documents et vidéos publiées par Adventech", () => {
  expect(resourcePath(0, "en", quarter(new Date(2026, 11, 26)))).toBe(
    "en/explore/mission-spotlight-2026-04/sections/index.json",
  );
  expect(
    resources({
      sections: [{ documents: [{ title: "A", index: "en/explore/a" }] }],
    })[0].index,
  ).toBe("en/explore/a/index.json");
  const src =
    "https://sabbath-school-resources-assets.adventech.io/en/film.mp4";
  expect(
    resources({
      segments: [
        {
          video: [{ title: "A", src }, { src: "https://example.org/film.mp4" }],
        },
      ],
    }),
  ).toEqual([{ title: "A", video: src, fileType: "video" }]);
  expect(
    resources([{ artist: "Test", clips: [{ src, title: "A" }] }])[0].video,
  ).toBe(src);
});
it("sépare une conférence en textes avec de nouveaux identifiants", () => {
  const rows = conferenceNotes("Accueil\nBienvenue\n---\nLecture\nJean 3");
  expect(rows.map((r) => r.lyrics)).toEqual(["Bienvenue", "Jean 3"]);
  expect(rows[0].id).not.toBe(rows[1].id);
});
it("conserve la variante choisie et respecte le temps d’introduction", () => {
  const row = arrange(
    {
      id: "a",
      type: "hymnes",
      number: "9",
      title: "Hira",
      playback: "test",
      playbackFile: "9--8.mp3",
      lyrics: "A\n\nB",
    },
    [1, 0, 1],
    "b",
  );
  expect(trackForSong(row)?.filename).toBe("9--8.mp3");
  expect(cueAt([3, 5, 8], 2)).toBe(-1);
  expect(cueAt([3, 5, 8], 5)).toBe(1);
});

it("indexe les leçons audio, les PDF et les lectures annuelles", () => {
  const pdf = "https://sabbath-school-pdf.adventech.io/pdf/mg/test.pdf";
  const src = "https://sabbath-school-media.adventech.io/audio/mg/test.mp3";
  expect(
    resources([
      { src: pdf, title: "Lesona" },
      { src, title: "Haino" },
    ]).map((r) => r.fileType),
  ).toEqual(["document", "audio"]);
  expect(resources({ segments: [{ pdf: [{ src: pdf }] }] })[0].fileType).toBe(
    "document",
  );
  expect(resourcePath(5, "mg", "2027-01")).toBe("mg/ss/2027-01/audio.json");
  expect(resourcePath(6, "fr", "2027-02")).toBe(
    "fr/explore/stewardship-offertory-readings-2027/sections/index.json",
  );
  expect(resourcePath(7, "mg", "2027-03")).toBe(
    "mg/explore/family-wop-2027/sections/index.json",
  );
});

import { readCues } from "./cueFile";
it("ne partage les repères qu’avec la même piste et un minutage valide", () => {
  const target = { collection: "test", filename: "9--8.mp3", slides: 3 };
  const file = {
    ...target,
    kind: "myprojector.cues",
    version: 1,
    times: [1, 5, 8],
  };
  expect(readCues(JSON.stringify(file), target)).toEqual(file.times);
  expect(() =>
    readCues(JSON.stringify(file), { ...target, filename: "9--7.mp3" }),
  ).toThrow();
  expect(() =>
    readCues(JSON.stringify({ ...file, times: [2, 1] }), target),
  ).toThrow();
});

it("regroupe le déroulé en titres projetables sans les notes de régie", () => {
  const plan = assembleSabbathPlan("2026-12-26", {}, "conference", false, true);
  expect(plan.items).toHaveLength(1);
  const item = plan.items[0];
  expect(item.operatorNote).toBeTruthy();
  expect(getSlides(item)).toEqual(findTemplate("conference")!.steps.map(s => s.title));
  expect(getSlides({...item, lyrics: "  Hira\r\n\n Toriteny  "})).toEqual(["Hira","Toriteny"]);
});
