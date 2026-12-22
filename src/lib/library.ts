// Accès aux contenus téléchargeables du dépôt Brayan-Clark/adventools (branche
// `data`). Tout est optionnel : rien n'est téléchargé sans action explicite de
// l'utilisateur, et l'application fonctionne entièrement sans.

import { belongsToHymn } from "./audioTrack";
import { invoke } from "@tauri-apps/api/core";

export const DATA_BASE =
  "https://raw.githubusercontent.com/Brayan-Clark/adventools/data";

export type LibraryKind = "docs" | "mofonaina" | "audio" | "voices";

export interface DocCategory { id: string; title: string; icon?: string; color?: string; bg?: string }
export interface DocDepartment { id: string; translations: Record<string, string> }
export interface DocItem {
  id: string;
  title: string;
  fileName: string;
  categoryId: string;
  url: string;
  size: string;
  tags?: string[];
}
export interface DocsManifest {
  departments: DocDepartment[];
  categories: DocCategory[];
  documents: DocItem[];
}

export interface PlaybackCollection {
  id: string;
  title: string;
  lang?: string;
  count?: number;
  color?: string;
}
export interface PlaybackTrack {
  variant?: boolean;
  unlinked?: boolean;
  id: string;
  /** Numéro du cantique dans le recueil — c'est LUI qui fait le lien, pas `id`. */
  c_num?: string;
  title: string;
  url: string;
}

export interface Meditation {
  date: string;
  titre_du_jour: string;
  verset_texte: string;
  verset_reference: string;
  contenu: string;
  // --- Extras publiés par le livret, à partir du trimestre 4 de 2026 --------
  //
  // Tous optionnels, et le livret ne les publie PAS tous les jours : la
  // lecture du livre paraît le dimanche, le coucher du soleil le vendredi et
  // le sabbat. Chaque ligne doit donc être affichée conditionnellement, sinon
  // on montre des champs vides la plupart des jours.
  /** Référence de la citation (« RH, 2 Febroary 1897. »). */
  source?: string;
  /** Jour de la semaine tel qu'imprimé dans le livret (« Talata »). */
  jour_semaine?: string;
  /**
   * Plan de lecture biblique de l'année — « Diabe » dans le livret.
   * ⚠ Le nom du champ dit « psaume » mais le contenu ne s'y limite pas.
   */
  psaume_du_jour?: string;
  /** Lecture du livre de l'année — « Velomin'ny teniny ». */
  lecture_du_jour?: string;
  /** Heure du coucher du soleil — « Filentehan'ny masoandro ». */
  coucher_du_soleil?: string;
}
export interface MofonainaFile {
  trimestre: { annee: number; numero_trimestre: number; titre_principal: string };
  meditations: Meditation[];
  /** Abréviations utilisées par les sources du livret (« RH », « DHK »…). */
  abbreviations?: Record<string, string>;
}

/** Un trimestre tel que décrit par `mofonaina/manifest.json`. */
export interface MofonainaQuarter {
  id: string;
  annee: number;
  trimestre: number;
  titre: string;
  file: string;
  url: string;
  /** Première et dernière méditation. Le livret ne suit PAS le calendrier :
   *  le trimestre 4 de 2026 commence le 27 septembre. */
  startDate: string;
  endDate: string;
  count: number;
  size?: string;
  version: number;
}
export interface MofonainaManifest {
  version: number;
  updatedAt: string;
  quarters: MofonainaQuarter[];
}

export interface LibraryFile { filename: string; path: string; size: number }

/**
 * Catalogue distant, avec repli hors ligne.
 *
 * `stale: true` signifie que la connexion a échoué et qu'on ressert la dernière
 * copie reçue. Sans ce repli, une coupure réseau masquait aussi les contenus
 * déjà téléchargés : la bibliothèque devenait entièrement inutilisable hors
 * ligne, alors que les fichiers étaient bien sur le disque.
 */
export interface Cached<T> { data: T; stale: boolean }

/** Une clé de cache sert de nom de fichier côté Rust : slug uniquement. */
const cacheKey = (s: string) => s.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/\.+/g, ".");

async function getJson<T>(path: string, key: string): Promise<Cached<T>> {
  try {
    // Cache-buster : GitHub sert les manifestes via un CDN qui garde longtemps
    // les anciennes versions.
    const res = await fetch(`${DATA_BASE}/${path}?c=${Date.now()}`,
      path.startsWith("audio/playbacks/") && typeof AbortSignal.timeout === "function"
        ? { signal: AbortSignal.timeout(12000) } : undefined);
    if (!res.ok) throw new Error(`${path} : HTTP ${res.status}`);
    const text = await res.text();
    const data = JSON.parse(text) as T;
    // Mise en cache au fil de l'eau : le prochain démarrage hors ligne s'en sert.
    invoke("cache_manifest", { key, contents: text }).catch((e) =>
      console.warn("Mise en cache du catalogue impossible", key, e)
    );
    return { data, stale: false };
  } catch (e) {
    const cached = await readCache(key);
    if (cached !== null) return { data: JSON.parse(cached) as T, stale: true };
    throw e;
  }
}

const readCache = (key: string) =>
  invoke<string | null>("read_cached_manifest", { key }).catch(() => null);

export const fetchDocsManifest = () =>
  getJson<DocsManifest>("docs/manifest.json", "docs-manifest");

export const fetchPlaybackCollections = () =>
  getJson<PlaybackCollection[]>("audio/playbacks/manifest.json", "audio-collections");

const trackCache = new Map<string, PlaybackTrack[]>();
const pendingTracks = new Map<string, Promise<Cached<PlaybackTrack[]>>>();
const trackKey = (id: string) => cacheKey(`audio-tracks-${id}`);
const trackNumber = (t: PlaybackTrack) => String(t.c_num || t.id || "").trim();

// Un même c_num peut désigner plusieurs arrangements. L’id est stable même
// si le catalogue change d’ordre. Les chants uniques gardent leur ancien nom.
export function indexTracks(rows: PlaybackTrack[]): PlaybackTrack[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const n = trackNumber(row);
    counts.set(n, (counts.get(n) || 0) + 1);
  }
  // Dans un catalogue mixte, un id de piste seul n’est pas un numéro de chant.
  const numbered = rows.some(t => String(t.c_num ?? "").trim());
  return rows.map(t => ({
    ...t, variant: counts.get(trackNumber(t))! > 1,
    unlinked: numbered && !String(t.c_num ?? "").trim(),
  }));
}

export function fetchPlaybackTracks(id: string) {
  const pending = pendingTracks.get(id);
  if (pending) return pending;
  const request = getJson<PlaybackTrack[]>(`audio/playbacks/${id}.json`, trackKey(id))
    .then(({ data, stale }) => {
      const tracks = indexTracks(data);
      trackCache.set(id, tracks);
      return { data: tracks, stale };
    }).finally(() => pendingTracks.delete(id));
  pendingTracks.set(id, request);
  return request;
}

/**
 * Manifeste des trimestres Mofon'aina.
 *
 * Il apporte ce que la simple liste de fichiers ne pouvait pas donner : le
 * titre du livret, ses vraies dates de début et de fin, le nombre de
 * méditations, le poids et un numéro de version. Sans lui, une fiche de
 * trimestre ne pouvait afficher que « 2026 · trimestre 4 », et rien ne
 * permettait de savoir qu'un trimestre déjà installé avait été corrigé depuis.
 */
export const fetchMofonainaManifest = () =>
  getJson<MofonainaManifest>("mofonaina/manifest.json", "mofonaina-manifest");

/**
 * Trimestres Mofon'aina disponibles (listés côté Rust : l'API GitHub n'est pas
 * autorisée par la CSP). Repli quand le manifeste est absent — il n'existe que
 * depuis septembre 2026, et les anciennes publications n'en ont pas.
 */
export async function fetchMofonainaFiles(): Promise<Cached<string[]>> {
  const key = "mofonaina-index";
  try {
    const data = await invoke<string[]>("list_remote_mofonaina");
    invoke("cache_manifest", { key, contents: JSON.stringify(data) }).catch(() => {});
    return { data, stale: false };
  } catch (e) {
    const cached = await readCache(key);
    if (cached !== null) return { data: JSON.parse(cached) as string[], stale: true };
    throw e;
  }
}

export const listInstalled = (kind: LibraryKind, collection?: string) =>
  invoke<LibraryFile[]>("list_library_files", { kind, collection: collection ?? null });

export const removeInstalled = (kind: LibraryKind, filename: string, collection?: string) =>
  invoke<void>("delete_library_file", { kind, filename, collection: collection ?? null });

export const downloadFile = (
  args: { url: string; kind: LibraryKind; filename: string; id: string; collection?: string }
) => invoke<string>("download_library_file", { ...args, collection: args.collection ?? null });

export const readInstalledJson = (kind: LibraryKind, filename: string) =>
  invoke<string>("read_library_json", { kind, filename });

/** Nom de fichier local d'un document : préfixé par son id pour éviter toute
 *  collision entre catégories (plusieurs "Ifm.pdf" existent dans le dépôt). */
export function docFileName(doc: DocItem): string {
  const base = decodeURIComponent(doc.url.split("/").pop() || "document.pdf");
  return `${doc.id}-${base}`.replace(/[/\\]/g, "-");
}

/** Nom de fichier local d'une piste : le numéro de cantique, pour retrouver
 *  l'audio d'un chant sans relire le manifeste distant. */
export function trackFileName(track: PlaybackTrack): string {
  const num = trackNumber(track);
  return track.variant ? `${num}--${track.id}.mp3` : `${num}.mp3`;
}

export function formatBytes(n: number): string {
  if (n <= 0) return "—";
  const mo = n / (1024 * 1024);
  return mo >= 1 ? `${mo.toFixed(1)} Mo` : `${Math.round(n / 1024)} Ko`;
}

/**
 * Découpe une méditation en "versets" projetables (un paragraphe par écran).
 *
 * La source (« RH, 2 Febroary 1897. ») termine la dernière diapo au lieu
 * d'occuper un écran à elle seule : c'est une référence, pas une pensée.
 */
export function meditationToLyrics(m: Meditation): string {
  const paragraphs = m.contenu.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const source = m.source?.trim();
  if (source && paragraphs.length > 0) {
    // ⚠ Un SEUL retour à la ligne. Une ligne vide est le séparateur de diapos
    // (voir `getSlides`) : avec `\n\n`, la source se retrouvait projetée seule
    // sur un écran — exactement ce que cette fonction cherche à éviter.
    paragraphs[paragraphs.length - 1] += `\n— ${source}`;
  } else if (source) {
    paragraphs.push(`— ${source}`);
  }
  return [`${m.verset_texte}\n(${m.verset_reference})`, ...paragraphs].join("\n\n");
}

export interface HymnChoice {
  filename: string;
  title: string;
  url?: string;
  path?: string;
}

export function hymnChoices(tracks: PlaybackTrack[], number: string, files: LibraryFile[]): HymnChoice[] {
  const matches = new Map<string, HymnChoice>();
  for (const track of tracks) {
    if (track.unlinked || trackNumber(track) !== number) continue;
    const filename = trackFileName(track);
    if (belongsToHymn(filename, number))
      matches.set(filename, { filename, title: track.title, url: track.url });
  }
  for (const file of files) {
    if (!belongsToHymn(file.filename, number)) continue;
    if (tracks.some(t => t.unlinked && trackFileName(t) === file.filename)) continue;
    const known = matches.get(file.filename);
    // Un ancien fichier 9.mp3 peut contenir n’importe laquelle des variantes.
    matches.set(file.filename, {
      filename: file.filename, title: "Piste locale · " + file.filename,
      ...known, path: file.path,
    });
  }
  return Array.from(matches.values());
}

// À l’ouverture d’un recueil, une seule lecture du catalogue suffit.
// La bibliothèque reste le point d’actualisation des catalogues en cache.
export async function loadHymnChoices(collection: string, number: string): Promise<HymnChoice[]> {
  const files = await listInstalled("audio", collection).catch(() => []);
  let tracks = trackCache.get(collection);
  if (!tracks) {
    try {
      const cached = await readCache(trackKey(collection));
      if (cached) {
        tracks = indexTracks(JSON.parse(cached));
        trackCache.set(collection, tracks);
      }
    } catch { /* un catalogue illisible sera rechargé */ }
  }
  if (!tracks?.length) {
    const local = hymnChoices([], number, files);
    if (local.length) return local;
    tracks = (await fetchPlaybackTracks(collection)).data;
  }
  return hymnChoices(tracks, number, files);
}
