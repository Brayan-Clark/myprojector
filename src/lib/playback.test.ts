import { describe, it, expect, vi, afterEach } from "vitest";
import { trackForSong } from "./audioTrack";
import { hymnChoices, indexTracks, trackFileName } from "./library";
import { cleanUrl } from "./media";
import { BUILTIN_TEMPLATES, templateItems, totalMinutes } from "./serviceTemplates";

afterEach(() => vi.unstubAllGlobals());

describe("Playback des recueils", () => {
  const song = { book: "cantique", type: "hymnes", number: "9", playback: null };
  const rows = ["7", "8", "21"].map(id => ({ id, c_num: "9", title: "Version " + id, url: "https://example.org/" + id }));
  const file = (filename: string) => ({filename, size: 12, path: "/data/audio/test/" + filename});

  it("reconnaît le recueil livré et les anciens agendas sans c_playbacks", () => {
    expect(trackForSong(song)?.collection).toBe("fihirana-adventista");
    expect(trackForSong({...song, type: undefined, book: "cantique.db"})?.collection).toBe("fihirana-adventista");
    expect(trackForSong({...song, book: "fihirana_ffpm"})).toBeNull();
    expect(trackForSong({...song, type: "custom"})).toBeNull();
    expect(trackForSong({...song, playback: "autre"})?.collection).toBe("autre");
  });

  it("distingue trois arrangements de même numéro, même si le catalogue est réordonné", () => {
    const variants = indexTracks(rows);
    expect(variants.map(trackFileName)).toEqual(["9--7.mp3","9--8.mp3","9--21.mp3"]);
    expect(indexTracks([...rows].reverse()).map(trackFileName).reverse()).toEqual(variants.map(trackFileName));
    const choices = hymnChoices(variants, "9", [file("9--8.mp3"), file("90.mp3")]);
    expect(choices).toHaveLength(3);
    expect(choices.map(c => !!c.path)).toEqual([false,true,false]);
    expect(hymnChoices(variants, "7", [])).toEqual([]);
    expect(trackForSong({...song, playbackFile:"9--8.mp3"})?.filename).toBe("9--8.mp3");
    expect(trackForSong({...song, playbackFile:"10--8.mp3"})?.filename).toBe("9.mp3");
  });

  it("garde les anciens téléchargements lisibles même sans le catalogue", () => {
    expect(hymnChoices([], "9", [file("9.mp3"),file("9--8.mp3"),file("9--7.mp3.part")])).toHaveLength(2);
    expect(hymnChoices(indexTracks(rows), "9", [file("9.mp3")]).slice(-1)[0]?.url).toBeUndefined();
  });

  it("évite les correspondances par id dans un recueil partiellement numéroté", () => {
    const tracks = indexTracks([{...rows[0], id:"9", c_num: undefined}, rows[1]]);
    expect(hymnChoices(tracks,"9",[]).map(c => c.title)).toEqual(["Version 8"]);
  });
});

it("sert les deux fonds intégrés sans serveur média, y compris pour les anciens thèmes", () => {
  expect(cleanUrl("/backgrounds/tree.png")).toBe("/backgrounds/tree.png");
  expect(cleanUrl("/backgrounds/sunset.jpg")).toBe("/backgrounds/sunset.png");
  expect(cleanUrl("/backgrounds/sunset.png")).toBe("/backgrounds/sunset.png");
  vi.stubGlobal("localStorage", {getItem: () => "11226"});
  expect(cleanUrl("/home/test/backgrounds/tree.png")).toBe("http://127.0.0.1:11226/fs/backgrounds/tree.png");
});

it("propose les deux temps du sabbat en malgache dans l’agenda", () => {
  const [culte, ecole] = ["madagascar-culte","madagascar-sekoly"].map(id => BUILTIN_TEMPLATES.find(t=>t.id===id)!);
  const titles = templateItems(culte).map(t => t.title);
  expect(titles).toContain("Ampahafolony sy fanatitra");
  expect(titles.indexOf("Toriteny")).toBeGreaterThan(titles.indexOf("Vakiteny avy ao amin’ny Baiboly"));
  expect(templateItems(ecole).some(t => t.title.includes("lesona"))).toBe(true);
  expect(totalMinutes(culte) + totalMinutes(ecole)).toBeLessThan(180);
});

it("repère les médias sur un volume amovible monté dans /media",()=>{
 vi.stubGlobal("localStorage",{getItem:(key:string)=>key==="appDataPath"?"/media/user/USB/MyProjector":"11223"});
 expect(cleanUrl("/media/user/USB/MyProjector/media/vidéo.mp4")).toBe("http://127.0.0.1:11223/fs/media/vid%C3%A9o.mp4");
 expect(cleanUrl("/media/user/USB/MyProjector/data/audio/1.mp3")).toBe("http://127.0.0.1:11223/fs/data/audio/1.mp3");
});
