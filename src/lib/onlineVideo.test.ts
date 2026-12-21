import { describe, expect, it } from "vitest";
import { onlineBackup, temporaryVideo, unusedDownloads, webUrl, youtubeId } from "./onlineVideo";
import { quarterLabels, regroup } from "./quarterGroups";

describe("Sources de projection", () => {
  const id = "YE7VzlLtp-4";
  it.each([id, "youtu.be/" + id + "?t=1", "https://m.youtube.com/watch?v=" + id,
    "youtube.com/shorts/" + id, "youtube.com/live/" + id, "https://www.youtube-nocookie.com/embed/" + id])(
    "extrait la vidéo de %s", url => expect(youtubeId(url)).toBe(id));
  it.each(["https://example.org/watch?v=" + id, "youtu.be/" + id + "a", "<script>", "youtube.com/watch"])(
    "rejette %s", url => expect(youtubeId(url)).toBeNull());
  it("accepte les sites HTTPS et écarte les protocoles non projetables", () => {
    expect(webUrl("exemple.org")).toBe("https://exemple.org/");
    for (const url of ["javascript:alert(1)", "file:///etc", "http://example.org", "https://user@site.org"])
      expect(webUrl(url)).toBeNull();
  });
  const video = { type: "video", youtubeSource: id, lyrics: "/tmp/media/agenda-" + "a".repeat(32) + ".mp4" };
  it("ne supprime que la dernière référence temporaire", () => {
    expect(unusedDownloads([video], [video])).toEqual([]);
    expect(unusedDownloads([video, video], [])).toEqual([video.lyrics]);
    expect(temporaryVideo({ ...video, lyrics: "C:\\app\\media\\agenda-" + "a".repeat(32) + ".mp4" })).toBe(true);
    expect(temporaryVideo({ ...video, lyrics: "/tmp/media/original.mp4" })).toBe(false);
    expect(temporaryVideo({ ...video, youtubeSource: undefined })).toBe(false);
    expect(onlineBackup(video)).toMatchObject({ type: "youtube", lyrics: id });
  });
});

it("classe les trimestres par identifiant complet, y compris les futures classes", () => {
  const resources = ["2026-04", "2026-04-cc", "2027-01-new"].map(id => ({ index: "mg/ss/" + id }));
  const labels = quarterLabels([
    { id: "2026-04-cc", quarterly_group: { name: "Lesona Zatovo" } },
    { id: "2027-01-new", quarterly_group: { name: "Autre classe" } },
    { id: "2026-04", quarterly_group: { name: " " } },
  ]);
  const groups = [{ title: "Lesona Lehibe", resources }];
  expect(regroup(groups, labels).map(g => g.title)).toEqual(["Lesona Lehibe", "Lesona Zatovo", "Autre classe"]);
  expect(regroup(groups, labels)[1].resources).toEqual([resources[1]]);
  expect(regroup(groups, {})).toEqual(groups);
});
