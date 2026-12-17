import { looksMalagasy } from "./speech";

export interface SpeechItem {
  type?: string;
  id: string | number;
  title: string;
  lyrics: string;
  book?: string;
  version?: string;
  number?: string;
  book_index?: number;
  lang?: string;
}

const versions: Record<string, string> = {
  mg65: "mg", mg1965: "mg", diem: "mg", sbf: "mg",
  louissegond: "fr", lsg: "fr", lsg1910: "fr", louissegond1910: "fr", ostervald: "fr", bds: "fr", s21: "fr",
  rvr: "es", rvr60: "es", rvr1960: "es", rv60: "es", reinavalera: "es", reinavalera1960: "es",
  kjv: "en", nkjv: "en", niv: "en", esv: "en",
};
const markers = Object.entries({
  fr: "le les un une des du dans par sur qui est il elle ils nous vous avec au aux ce cette ces son notre votre mon mes je tu et que car ne pas pour aussi comme seigneur dieu jésus aimé monde amour merci bonjour paix grâce tous soit qu il était lumière ciel terre aujourd hui éternel salut bienvenue louez louange dit commencement créa toutes choses",
  es: "el los las un una en del al por para es con que y su sus él ella ellos mi mis nos nosotros vosotros ustedes como se pero no porque así muy tanto amó dios señor jesús mundo amor gracias hola buenos días paz gracia todos sea cielo tierra hoy está principio creó bienvenidos bienvenido alabad alabanza gracias cristo dijo",
  en: "a an the this that is are was were and for so with from as in of to on it he she his her you we my our let not who has have god lord jesus loved world grace love thank hello peace all your be heaven earth today praise welcome amazing sweet sound",
  mg: "ny sy ary izay dia fa ho tsy aho ianao izy isika izahay ianareo azy anao anay amin ao eo eto izao koa ireo ilay indray mba satria raha nefa kanefa andriamanitra jehovah jesosy tompo fiainana fitiavana olona tany lanitra hoe mpanompo zanaka manao ahoana daholo isika rehetra misaotra fiadanana anio ry ô toa toy tontolo izaho anareo isaorana fiderana anie izany zavatra",
}).map(([lang, words]) => ({ lang, words: new Set(words.split(" ")) }));

/** Les mots partagés (« un », « que »…) ne départagent pas deux langues. */
export function detectLanguage(text: string): string | undefined {
  const words = text.toLowerCase().normalize("NFC").match(/\p{L}+/gu) || [];
  const scores = markers.map(({ lang, words: dictionary }) => {
    let score = 0;
    for (const word of words) if (dictionary.has(word)) score++;
    if (lang === "es" && /[¿¡ñ]/i.test(text)) score += 2;
    if (lang === "fr" && /[çœèê]/i.test(text)) score += 2;
    return { lang, score };
  }).sort((a, b) => b.score - a.score);
  if (scores[0].score > scores[1].score && (scores[0].score >= 2 || words.length <= 3)) return scores[0].lang;
  if (!scores[1].score && looksMalagasy(text)) return "mg";
  return undefined;
}

export function languageFor(item: SpeechItem, slide: string) {
  const version = item.version?.replace(/\.(sqlite3?|db)$/i, "").toLowerCase().replace(/[\s_-]/g, "");
  const explicit = item.lang?.toLowerCase().split(/[-_]/)[0];
  if (explicit && /^[a-z]{2,3}$/.test(explicit)) return explicit;
  return (version && versions[version]) || detectLanguage(slide) || detectLanguage(item.lyrics.slice(0, 3500));
}

export interface Scope { key: string; label: string }
export function voiceScopes(item: SpeechItem, lang?: string): Scope[] {
  const bible = item.type === "bible" || !!item.version;
  const source = bible ? ["bible", item.version || "", item.book_index ?? item.book] : [item.type || "hymnes", item.book];
  const scopes: Scope[] = [{
    key: JSON.stringify(["item", ...source, bible ? item.number || item.id : item.id]),
    label: bible ? "Ce chapitre" : item.type === "hymnes" ? "Ce chant" : "Ce contenu",
  }];
  if (item.book) scopes.push({ key: JSON.stringify(["book", ...source]), label: (bible ? "Livre · " : "Recueil · ") + item.book });
  if (bible && item.version) scopes.push({ key: JSON.stringify(["version", item.version]), label: "Version · " + item.version.replace(/\.(sqlite3?|db)$/i, "").replace(/_/g, " ") });
  if (lang) scopes.push({ key: JSON.stringify(["lang", lang]), label: "Langue · " + languageName(lang) });
  return scopes;
}

const names = new Intl.DisplayNames(["fr"], { type: "language" });
export function languageName(lang: string) {
  return /^[a-z]{2,3}$/.test(lang) ? names.of(lang) || lang : lang;
}

export interface OptionVoice {
  id: string;
  label: string;
  lang: string;
  speakers: number;
  system?: boolean;
}
export interface Choice { id: string; variant: number }
export type Rules = Record<string, Choice>;

export function resolveVoice(voices: OptionVoice[], lang: string, scopes: Scope[], rules: Rules,
  temporary?: Choice, global?: Choice, mgSpeaker = 0) {
  const candidates = [
    { choice: temporary, source: "Choix temporaire" },
    ...scopes.map(scope => ({ choice: rules[scope.key], source: scope.label })),
    { choice: global, source: "Voix générale" },
  ];
  for (const { choice, source } of candidates) {
    if (!choice) continue;
    const voice = voices.find(v => v.id === choice.id);
    if (voice) return { voice, variant: Math.max(0, Math.min(choice.variant, voice.speakers - 1)), source };
  }
  const voice = voices.find(v => v.lang === lang);
  return { voice, variant: voice?.id === "mgvoca" ? mgSpeaker : 0, source: "Automatique" };
}
