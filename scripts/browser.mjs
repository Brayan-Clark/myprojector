// Un seul onglet, sans serveur Tauri, sans données de l’utilisateur ni réseau externe.
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { existsSync } from "node:fs";
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";

function executable() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const paths = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
  ];
  for (const dir of [
    process.env.PROGRAMFILES,
    process.env["PROGRAMFILES(X86)"],
    process.env.LOCALAPPDATA,
  ]) {
    if (dir)
      paths.push(
        dir + "/Google/Chrome/Application/chrome.exe",
        dir + "/Microsoft/Edge/Application/msedge.exe",
      );
  }
  for (const bin of [
    "google-chrome",
    "chromium",
    "chromium-browser",
    "google-chrome-stable",
  ]) {
    try {
      paths.push(
        execFileSync("which", [bin], {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        }).trim(),
      );
    } catch {}
  }
  const found = paths.find((p) => existsSync(p));
  if (!found)
    throw Error(
      "Chrome ou Chromium introuvable. Définissez CHROME_PATH avec le chemin du navigateur.",
    );
  return found;
}

const chrome = executable();
const vite = await createServer({
  server: {
    host: "127.0.0.1",
    port: 0,
    strictPort: false,
    hmr: false,
    watch: null,
    open: false,
  },
  logLevel: "error",
});
let browser;
try {
  await vite.listen();
  const origin = vite.resolvedUrls.local[0];
  browser = await chromium.launch({
    executablePath: chrome,
    headless: true,
    args: [
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--disable-background-networking",
    ],
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    serviceWorkers: "block",
  });
  const errors = [];
  const modules = new Set();
  let message = null;
  let requests = 0, authorized = false;
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/remote-simulator")
      return route.fulfill({
        path: "src-tauri/src/remote.html",
        contentType: "text/html",
      });
    if (url.pathname === "/state" && !authorized)
      return route.fulfill({status: 202, json: {}});
    if (url.pathname === "/state")
      return route.fulfill({ json: { role: "operator", agenda: [] } });
    if (url.pathname === "/message") {
      assert.equal(route.request().headers()["x-projector-code"], "rutheden007");
      message = JSON.parse(route.request().postData());
      return route.fulfill({ body: "ok" });
    }
    if (url.pathname.includes("/explore/")) requests++;
    if (url.href.startsWith(origin)) {
      modules.add(url.pathname);
      return route.continue();
    }
    if (url.host === "sabbath-school.adventech.io") {
      const headers = { "access-control-allow-origin": "*" };
      if (url.pathname.includes("/languages/"))
        return route.fulfill({
          headers,
          json: [
            { code: "mg", name: "Malagasy" },
            { code: "en", name: "English" },
          ],
        });
      if (url.pathname.includes("/mg/explore/mission-spotlight-")) {
        const json = url.pathname.endsWith("sections/index.json")
          ? {
              sections: [
                {
                  documents: [
                    { title: "Vaovao misionera", index: "mg/explore/test/01" },
                  ],
                },
              ],
            }
          : {};
        return route.fulfill({ json, headers });
      }
      if (url.pathname.endsWith("mg/explore/test/01/index.json"))
        return route.fulfill({
          headers,
          json: {
            segments: [
              {
                title: "Tantara",
                video: [{ title: "Horonan-tsary", src: "https://sabbath-school-resources-assets.adventech.io/mg/movie.mp4" }],
                blocks: [{ type: "paragraph", markdown: "Vaovao" }],
              },
            ],
          },
        });
    }
    return route.abort();
  });
  await page.addInitScript(() => {
    const song = {
      id: "one",
      title: "Hira test",
      type: "hymnes",
      book: "cantique",
      number: "1",
      lyrics: "Andininy\n\nFiverenana",
    };
    if (!localStorage.currentPlaylist)
      localStorage.currentPlaylist = JSON.stringify([song]);
    const handlers = [];
    window.__TAURI_INTERNALS__ = {
      metadata: {
        currentWindow: { label: "main" },
        currentWebview: { label: "main" },
      },
      transformCallback: fn => handlers.push(fn),
      unregisterCallback() {},
      invoke: async (cmd, args) => {
        if (cmd.includes("available_monitors"))
          return [
            {
              size: { width: 1280, height: 720 },
              position: { x: 0, y: 0 },
              scaleFactor: 1,
              workArea: {
                position: { x: 0, y: 0 },
                size: { width: 1280, height: 720 },
              },
            },
          ];
        if (cmd.includes("event|listen")) {
          if (args.event === "phone_message") window.receiveProgram = text => handlers[args.handler - 1]({payload:text});
          return 1;
        }
        if (cmd.includes("dialog|open")) return window.sermonFile ? "/fixture/sermon.json" : "/fixture/Conference.pptx";
        if (cmd === "read_playlist_file") return window.sermonFile;
        if (cmd.includes("dialog|message") && args.title === "Sermon Adventools") return "Yes";
        if (cmd.includes("dialog|message")) return "Ok";
        switch (cmd) {
          case "set_remote_state": window.remoteState = JSON.parse(args.state); return;
          case "mission_video": return "/fixture/media/movie.mp4";
          case "office_status":
            return { available: true };
          case "convert_office_to_pdf":
            return "/fixture/media/Conference.pdf";
          case "extract_pptx_videos":
            return [
              {
                slide: 2,
                path: "/fixture/media/exemple.mp4",
                name: "exemple.mp4",
              },
            ];
          case "import_media":
            return args.sourcePath;
          case "media_server_port":
            return 11223;
          case "get_app_data_path":
            return "/fixture";
          case "storage_report":
            return { total: 1024 };
          case "list_dbs":
            return args.category === "hymnes" ? ["cantique.db"] : [];
          case "fetch_hymns":
            return [song];
          case "read_cached_manifest":
            return JSON.stringify([
              { id: "1", c_num: "1", title: "Piano" },
              { id: "2", c_num: "1", title: "Orgue" },
            ]);
          case "list_library_files":
            return [
              {
                filename: "1--2.mp3",
                path: "/fixture/data/audio/fihirana-adventista/1--2.mp3",
              },
            ];
          default:
            return [];
        }
      },
    };
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  });
  page.setDefaultTimeout(15000);
  await page.goto(origin, { timeout: 60000 });
  const button = (name, root = page) =>
    root.getByRole("button", { name, exact: true }).first().click();
  const items = () =>
    page.evaluate(() => JSON.parse(localStorage.currentPlaylist));
  const hub = page.locator("dialog.eventhub");
  await page.getByText("Hira test", { exact: true }).first().click();
  await page.getByTitle("Options de lecture").first().click();
  const variants = page.getByLabel("Choisir le playback");
  assert.equal(await variants.locator("option").count(), 2);
  await variants.selectOption("1--1.mp3");
  await variants.selectOption("1--2.mp3");
  await page.getByText("Disponible hors ligne").first().waitFor();
  await page.getByTitle("Options de lecture").first().click();
  await button("Thèmes");
  await page.waitForFunction(() => {
    const imgs = [...document.querySelectorAll(".mp-theme img")];
    return imgs.length >= 7 && imgs.every((x) => x.naturalWidth > 0);
  });
  await page.getByTitle("Appliquer Sekoly Sabata").click();
  await page.locator("#verse-0").click();
  await page.waitForFunction(() => {
    const img = document.querySelector("img[alt=Background]");
    return img?.src.endsWith("/tree.png") && img.naturalWidth > 0;
  });
  console.log("✓ Playbacks et fonds de projection");
  assert.equal(requests, 0);
  assert(
    ![...modules].some((s) =>
      /\/(EventHub|Mission|Poster|Offline|PdfViewer|MarkdownView)\.tsx$/.test(
        s,
      ),
    ),
    "Module facultatif chargé au démarrage",
  );
  await page.getByTitle("Mes événements").click();
  await button("Programme", hub);
  await button("Ajouter les étapes", hub);
  await hub.getByPlaceholder("Responsable").first().fill("Rakoto");
  await hub.getByPlaceholder("Note de régie").first().click();
  await button("Régie", hub);
  await button("Verrouiller l’agenda", hub);
  await button("Déverrouiller l’agenda", hub);
  assert(![...modules].some((s) => /\/(Mission|Poster|Offline)\.tsx$/.test(s)));
  assert.equal(requests, 0);
  await button("Programme", hub);
  await button("Un programme par lignes", hub);
  await button("Mission", hub);
  await hub.getByText("Vaovao misionera", { exact: false }).first().click();
  await button("Consulter la publication", hub);
  await hub.getByText("Horonan-tsary", {exact:false}).first().click();
  await button("Télécharger et ajouter à l’agenda", hub);
  await hub.getByText("Ajouté à l’agenda · Horonan-tsary").waitFor();
  await hub.locator("summary").filter({ hasText: "Tantara" }).click();
  await button("Ajouter les diapositives", hub);
  await button("Fermer ×", hub);
  await page.getByTitle("Ajouter à l’agenda").click();
  await button("PowerPoint…");
  await page.waitForFunction(() =>
    JSON.parse(localStorage.currentPlaylist).some(
      (t) => t.title === "Conference.pptx",
    ),
  );
  const agenda = await items();
  assert.equal(agenda[0].speaker, "Rakoto");
  assert(agenda.some(x => x.type === "video" && x.lyrics === "/fixture/media/movie.mp4"));
  assert(
    agenda.some((x) => x.title === "Tantara" && x.lyrics.includes("Vaovao")),
  );
  assert(
    agenda.some(
      (x) => x.type === "document" && x.slideVideos?.[0]?.slide === 2,
    ),
  );
  const program = agenda.find(x => x.program);
  assert(program.lyrics.split("\n").length > 1);
  await page.getByText(program.title, {exact:true}).last().click();
  await page.getByRole("button", { name: "02 " + program.lyrics.split("\n")[1] }).click();
  await page.waitForFunction(title => window.remoteState?.current === title,program.lyrics.split("\n")[1]);
  await page.evaluate(() => window.receiveProgram({sender:"ab12cd34",text:"Annonce à relire"}));
  await page.evaluate(() => window.receiveProgram("Sermon · Finoana\nHebreo 11:1\n\nMatoky\n\nAntso"));
  const inbox = page.getByLabel("Programmes reçus");
  await inbox.selectOption("1");
  await button("Ajouter à l’agenda");
  await page.getByText("Annonce à relire",{exact:true}).waitFor();
  await button("Ignorer");
  await page.getByText("Sermon · Finoana", {exact:true}).last().click();
  const slides = page.getByRole("region",{name:"Navigation du texte"});
  await button("Projeter", slides);
  await page.waitForFunction(() => window.remoteState?.current === "Hebreo 11:1" && window.remoteState?.slides === 3);
  await button("Suivant", slides);
  await page.waitForFunction(() => window.remoteState?.current === "Matoky" && window.remoteState?.next === "Antso");
  await button("Précédent", slides);
  await page.waitForFunction(() => window.remoteState?.current === "Hebreo 11:1");
  assert.equal((await items()).filter(item => item.title === "Sermon · Finoana").length, 1);
  console.log("✓ Sermon Adventools · un élément et trois diapositives, aller et retour");
  const beforeFile = await items();
  await page.evaluate(() => {
    window.sermonFile = JSON.stringify({kind:"myprojector.service",version:1,title:"Adventools",
      items:[{id:"adventools-1",type:"text",title:"Sermon · Fanantenana",lyrics:"Fiandohana\n\nFamaranana"}]});
  });
  await page.getByTitle("Ouvrir un culte enregistré").click();
  await page.getByText("Sermon · Fanantenana",{exact:true}).first().waitFor();
  await page.waitForFunction(n => JSON.parse(localStorage.currentPlaylist).length === n, beforeFile.length + 1);
  assert.deepEqual((await items()).slice(0,-1), beforeFile);
  console.log("✓ Fichier de sermon ajouté sans remplacer le programme");
  const draft = "Jao. 3:16\nFitiavana\n---\nHira\nFiverenana";
  await page.goto(
    origin + "remote-simulator#adventools=" + encodeURIComponent(draft),
  );
  await page.locator("#code").fill("Ruth Eden-007");
  await page.locator("#join").click();
  await page.getByText("Demande reçue.", {exact:false}).waitFor();
  authorized = true;
  await page.locator("#note").waitFor();
  assert(!page.url().includes("#"));
  assert.equal(await page.locator("#note").inputValue(), draft);
  assert.equal(message, null);
  await page.locator("#send").click();
  await page.getByText("Envoyé à la régie").waitFor();
  assert.equal(message, draft);
  console.log("✓ Modules à la demande et réception du programme Adventools");
  await page.evaluate(() => { localStorage.live_bg = location.origin + "/scripts/fixtures/fond.webm"; });
  await page.goto(origin + "?live=true", {timeout:60000});
  await page.waitForFunction(() => {
    const v = document.querySelector("video");
    return v && v.currentTime > 0 && !v.paused && v.muted && v.loop;
  });
  console.log("✓ Fond vidéo démarré sans clic");
  assert.deepEqual(errors, []);
  console.log(
    "✓ Conférence, horaires, mission en malgache et import PowerPoint simulé",
  );
} finally {
  await browser?.close();
  await vite.close();
}
