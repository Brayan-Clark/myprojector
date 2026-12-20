import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookMarked,
  BookOpen,
  Check,
  FileText,
  HardDrive,
  Headphones,
  History,
  Keyboard,
  ArrowRight,
  ArrowLeft,
  LayoutGrid,
  ChevronRight,
  Menu,
  ClipboardCheck,
  Music,
  RefreshCw,
  Save,
  Search,
  Smartphone,
  Stethoscope,
  Sunrise,
  X,
  AudioLines,
} from "lucide-react";
import { ProjectorMark } from "../ProjectorMark";
import type { Language } from "../ServiceDesk";
import "./library.css";
import { DocsSection } from "./DocsSection";
import { MofonainaSection } from "./MofonainaSection";
import { SabbathSchoolSection } from "./SabbathSchoolSection";
import { AudioSection } from "./AudioSection";
import { ModulesSection } from "./ModulesSection";
import { StorageSection } from "./StorageSection";
import { DiagnosticSection } from "./DiagnosticSection";
import { HistorySection } from "./HistorySection";
import { BackupSection } from "./BackupSection";
import { RemoteSection } from "./RemoteSection";
import { HelpSection } from "./HelpSection";
import { UpdateSection } from "./UpdateSection";
import { VoiceSection } from "./VoiceSection";

type SectionId =
  | "hymnes"
  | "bible"
  | "docs"
  | "mofonaina"
  | "sabbath"
  | "audio"
  | "storage"
  | "diagnostic"
  | "history"
  | "backup"
  | "remote"
  | "update"
  | "help"
  | "voice";

interface Section {
  id: SectionId;
  label: string;
  hint: string;
  icon: typeof Music;
  /** Titre et phrase affichés en haut du panneau de contenu. */
  heading: string;
  blurb: string;
  /** La recherche de l'en-tête a-t-elle un sens ici ? */
  searchable?: boolean;
}

/**
 * Les sections, regroupées.
 *
 * Elles étaient présentées comme une liste plate de douze entrées, où
 * « Mofon'aina » voisinait avec « Diagnostic ». Rien n'indiquait qu'on passait
 * des contenus à télécharger aux réglages de la machine, et il fallait relire
 * les douze libellés pour retrouver le bon. Les trois groupes ci-dessous
 * correspondent aux trois raisons d'ouvrir la bibliothèque : chercher du
 * contenu, entretenir le poste, se faire aider.
 */
const GROUPS: { title: string; sections: Section[] }[] = [
  {
    title: "Contenus",
    sections: [
      {
        id: "hymnes",
        label: "Recueils",
        hint: "Chants",
        icon: Music,
        heading: "Recueils de chants",
        blurb:
          "Installe les recueils dont ton assemblée se sert. Chacun est utilisable hors ligne.",
        searchable: true,
      },
      {
        id: "bible",
        label: "Bibles",
        hint: "Versions",
        icon: BookOpen,
        heading: "Versions bibliques",
        blurb:
          "Plusieurs versions peuvent cohabiter : la projection en parallèle s'appuie dessus.",
        searchable: true,
      },
      {
        id: "sabbath",
        label: "École du Sabbat",
        hint: "Leçons",
        icon: BookMarked,
        heading: "École du Sabbat",
        blurb:
          "Leçons du trimestre, dans la langue et la classe de ton choix. Chaque jour s'ajoute à l'agenda comme un texte projetable.",
        searchable: true,
      },
      {
        id: "mofonaina",
        label: "Mofon'aina",
        hint: "Méditations",
        icon: Sunrise,
        heading: "Mofon'aina",
        blurb:
          "Méditations quotidiennes du livret, avec le verset, la source et le plan de lecture.",
        searchable: true,
      },
      {
        id: "docs",
        label: "Documents",
        hint: "Livres PDF",
        icon: FileText,
        heading: "Documents",
        blurb: "Livres et dossiers par département, projetables page par page.",
        searchable: true,
      },
      {
        id: "audio",
        label: "Audio",
        hint: "Playbacks",
        icon: Headphones,
        heading: "Playbacks audio",
        blurb:
          "Écoute directe en ligne, ou téléchargement pour ne dépendre de rien pendant le culte.",
        searchable: true,
      },
      {
        id: "history",
        label: "Historique",
        hint: "Chants projetés",
        icon: History,
        heading: "Historique",
        blurb:
          "Ce qui a déjà été projeté, pour ne pas reprendre le même chant deux semaines de suite.",
        searchable: true,
      },
    ],
  },
  {
    title: "Ce poste",
    sections: [
      {
        id: "storage",
        label: "Stockage",
        hint: "Espace disque",
        icon: HardDrive,
        heading: "Stockage",
        blurb:
          "Ce que l'application occupe sur le disque, et ce que tu peux libérer sans rien perdre.",
      },
      {
        id: "diagnostic",
        label: "Diagnostic",
        hint: "État machine",
        icon: Stethoscope,
        heading: "Diagnostic",
        blurb:
          "À lancer sur un poste neuf : la plupart des problèmes de projection viennent de l'environnement.",
      },
      {
        id: "backup",
        label: "Sauvegarde",
        hint: "Profil",
        icon: Save,
        heading: "Sauvegarde",
        blurb:
          "Exporte tes réglages et tes agendas pour les retrouver sur un autre poste.",
      },
      {
        id: "voice",
        label: "Voix",
        hint: "Lecture à voix haute",
        icon: AudioLines,
        heading: "Lecture à voix haute",
        blurb:
          "Télécharge des voix et choisis celle qui lira les diapositives hors ligne.",
      },
      {
        id: "remote",
        label: "Télécommande",
        hint: "Depuis le mobile",
        icon: Smartphone,
        heading: "Télécommande",
        blurb: "Pilote la projection depuis un téléphone sur le même réseau.",
      },
    ],
  },
  {
    title: "Aide",
    sections: [
      {
        id: "update",
        label: "Mise à jour",
        hint: "Version",
        icon: RefreshCw,
        heading: "Mise à jour",
        blurb:
          "Rien ne s'installe sans ton accord : on ne redémarre pas une machine en plein culte.",
      },
      {
        id: "help",
        label: "Raccourcis",
        hint: "Aide",
        icon: Keyboard,
        heading: "Prise en main et raccourcis",
        blurb:
          "Suivez ces trois étapes pour préparer votre première projection.",
      },
    ],
  },
];

const ALL_SECTIONS = GROUPS.flatMap((g) => g.sections);

const nav = {
  fr: [
    "Bibliothèque",
    "Accueil",
    "Retour à la régie",
    "Contenus",
    "Ce poste",
    "Aide",
    "Préparer le culte",
    "Vérifier l’agenda",
    "Trouver un contenu",
    "Accès rapide",
    "Rechercher",
    "Aucun résultat",
    "Agenda vide",
    "éléments",
    "Ouvrir la préparation",
    "Fermer",
  ],
  en: [
    "Library",
    "Home",
    "Back to controls",
    "Resources",
    "This computer",
    "Help",
    "Prepare the service",
    "Check agenda",
    "Browse resources",
    "Quick access",
    "Search",
    "No results",
    "Empty agenda",
    "items",
    "Open preparation",
    "Close",
  ],
  mg: [
    "Tahiry",
    "Fandraisana",
    "Hiverina",
    "Votoaty",
    "Solosaina",
    "Fanampiana",
    "Fanomanana ny fanompoana",
    "Hanamarina ny fandaharana",
    "Hizaha ny votoaty",
    "Fidirana haingana",
    "Hikaroka",
    "Tsy misy valiny",
    "Tsy misy fandaharana",
    "singa",
    "Hanokatra ny fanomanana",
    "Hikatona",
  ],
};
const names: Record<SectionId, [string, string, string]> = {
  hymnes: ["Recueils", "Hymns", "Hira"],
  bible: ["Bibles", "Bibles", "Baiboly"],
  sabbath: ["École du Sabbat", "Sabbath School", "Sekoly Sabata"],
  mofonaina: ["Mofon’aina", "Mofon’aina", "Mofon’aina"],
  docs: ["Documents", "Documents", "Antontan-taratasy"],
  audio: ["Audio", "Audio", "Feo"],
  history: ["Historique", "History", "Tantara"],
  storage: ["Stockage", "Storage", "Fitahirizana"],
  diagnostic: ["Diagnostic", "Diagnostics", "Fanaraha-maso"],
  backup: ["Sauvegarde", "Backup", "Tahiry fiarovana"],
  voice: ["Voix", "Voices", "Feo mamaky"],
  remote: ["Télécommande", "Remote control", "Fanaraha-maso lavitra"],
  update: ["Mise à jour", "Updates", "Fanavaozana"],
  help: ["Guide et raccourcis", "Guide & shortcuts", "Torolalana"],
};
const descriptions = [
  ["Chants et paroles", "Hymns and lyrics", "Hira sy tononkira"],
  [
    "Traductions et versions",
    "Translations and versions",
    "Dikan-teny samihafa",
  ],
  ["Leçons du trimestre", "Quarterly lessons", "Lesona isan-telovolana"],
  ["Méditations du jour", "Daily readings", "Fisaintsainana isan’andro"],
  ["Livres et fichiers PDF", "Books and PDF files", "Boky sy PDF"],
  ["Musiques d’accompagnement", "Backing tracks", "Feon-kira"],
];

export function Library({
  onClose,
  onLoadDb,
  onAddToPlaylist,
  lang,
  prepare,
  count,
}: {
  lang: Language;
  prepare: (tab: number) => void;
  count: number;
  onClose: () => void;
  onLoadDb: (category: string, file: string) => void;
  onAddToPlaylist: (item: any) => void;
}) {
  const [section, setSection] = useState<SectionId | null>(null);
  const [menu, showMenu] = useState(false);
  const panel = useRef<HTMLDialogElement>(null);
  const region = useRef<HTMLElement>(null);
  const l = lang === "fr" ? 0 : lang === "en" ? 1 : 2;
  const t = nav[lang];
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const searchRef = useRef<HTMLInputElement>(null);
  const current = useMemo(
    () => ALL_SECTIONS.find((s) => s.id === section),
    [section],
  );
  const go = (id: SectionId | null) => {
    setSection(id);
    setSearch("");
    showMenu(false);
    if (region.current) region.current.scrollTop = 0;
    region.current?.focus();
  };
  const addWithFeedback = useCallback(
    (item: any) => {
      onAddToPlaylist(item);
      setToast(
        [
          `« ${item.title} » ajouté à l’agenda`,
          `Added to agenda · ${item.title}`,
          `Tafiditra ao amin’ny fandaharana · ${item.title}`,
        ][l],
      );
      window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToast(null), 2800);
    },
    [onAddToPlaylist, l],
  );
  useEffect(() => {
    const el = panel.current!;
    el.showModal();
    return () => {
      el.close();
      window.clearTimeout(toastTimer.current);
    };
  }, []);
  const normalized = (value: string) =>
    value
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/’/g, "'");
  const keyword = normalized(search.trim());
  const sections = ALL_SECTIONS.filter((s) =>
    normalized([...names[s.id], s.label, s.hint, s.heading].join(" ")).includes(
      keyword,
    ),
  );
  const shortcuts = ["remote", "diagnostic", "help"] as const;

  return (
    <dialog
      ref={panel}
      id="projector-library"
      aria-label={t[0]}
      lang={lang}
      onCancel={(e) => {
        e.preventDefault();
        if (menu) showMenu(false);
        else if (search) setSearch("");
        else onClose();
      }}
      onKeyDown={(e) => {
        if (e.altKey && ["1", "2", "3"].includes(e.key)) return;
        e.stopPropagation();
        if (e.ctrlKey || e.metaKey) {
          if (e.key.toLowerCase() === "f" && searchRef.current) {
            e.preventDefault();
            searchRef.current.focus();
            searchRef.current.select();
          }
          if (e.key.toLowerCase() === "k") {
            e.preventDefault();
            prepare(1);
          }
        }
      }}
    >
      <header className="lib-top">
        <button
          className="lib-toggle"
          aria-label="Menu"
          aria-expanded={menu}
          onClick={() => showMenu(!menu)}
        >
          <Menu size={20} />
        </button>
        <button onClick={() => go(null)} className="mp-brand">
          <ProjectorMark />
          MyProjector
        </button>
        <span className="lib-path">{t[0]}</span>
        {(!current || current.searchable) && (
          <label className="lib-search">
            <Search size={16} />
            <input
              ref={searchRef}
              value={search}
              aria-label={t[10]}
              placeholder={
                current
                  ? t[10] + " · " + names[current.id][l]
                  : [
                      "Trouver une rubrique…",
                      "Find a section…",
                      "Hitady sokajy…",
                    ][l]
              }
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (
                  !current &&
                  e.key === "Enter" &&
                  search.trim() &&
                  sections.length
                )
                  go(sections[0].id);
              }}
            />
            {search ? (
              <button
                aria-label={t[15]}
                onClick={() => {
                  setSearch("");
                  searchRef.current?.focus();
                }}
              >
                <X size={16} />
              </button>
            ) : (
              <kbd>Ctrl F</kbd>
            )}
          </label>
        )}
        <button className="lib-back" onClick={onClose} title={t[2] + " · Esc"}>
          <ArrowLeft size={16} />
          <span>{t[2]}</span>
        </button>
      </header>
      <div className="lib-body">
        {menu && (
          <button
            className="lib-scrim"
            aria-label={t[15]}
            onClick={() => showMenu(false)}
          />
        )}
        <nav className={menu ? "lib-nav visible" : "lib-nav"} aria-label={t[0]}>
          <button
            aria-current={!section ? "page" : undefined}
            onClick={() => go(null)}
          >
            <LayoutGrid size={17} />
            {t[1]}
          </button>
          {GROUPS.map((group, i) => (
            <div key={group.title}>
              <h3>{t[i + 3]}</h3>
              {group.sections.map(({ id, icon: Icon }) => (
                <button
                  key={id}
                  aria-current={section === id ? "page" : undefined}
                  onClick={() => go(id)}
                >
                  <Icon size={17} />
                  {names[id][l]}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <main ref={region} tabIndex={-1}>
          <div className="lib-page">
            {!current ? (
              <>
                {!search.trim() && (
                  <div className="lib-sunrise">
                    <div className="lib-eyebrow">
                      <ClipboardCheck size={15} />
                      {count
                        ? count +
                          " " +
                          (count === 1
                            ? ["élément", "item", "singa"][l]
                            : t[13])
                        : t[12]}
                    </div>
                    <h1>{t[6]}</h1>
                    <p>
                      {count
                        ? [
                            "Vérifiez les médias et les passages avant de projeter.",
                            "Check media and passages before presenting.",
                            "Hamarino ny rakitra sy ny andininy alohan’ny fampisehoana.",
                          ][l]
                        : [
                            "Commencez par un chant ou un passage biblique.",
                            "Start with a hymn or a Bible passage.",
                            "Atombohy amin’ny hira na andinin-teny.",
                          ][l]}
                    </p>
                    <button onClick={() => prepare(count ? 2 : 1)}>
                      {count ? t[7] : t[8]}
                      <ArrowRight size={16} />
                    </button>
                  </div>
                )}
                <h2>{search.trim() ? t[10] : t[3]}</h2>
                <div className="lib-tiles">
                  {(search.trim() ? sections : ALL_SECTIONS.slice(0, 6)).map(
                    ({ id, icon: Icon }, i) => (
                      <button key={id} data-tile={id} onClick={() => go(id)}>
                        <span className="lib-symbol">
                          <Icon size={23} />
                        </span>
                        <span>
                          <b>{names[id][l]}</b>
                          {!search.trim() && (
                            <small>{descriptions[i][l]}</small>
                          )}
                        </span>
                        <ChevronRight size={16} />
                      </button>
                    ),
                  )}
                </div>
                {search.trim() && !sections.length && (
                  <p className="lib-empty">{t[11]}</p>
                )}
                {!search.trim() && (
                  <>
                    <h2>{t[9]}</h2>
                    <div className="lib-tools">
                      {shortcuts.map((id) => {
                        const Icon = ALL_SECTIONS.find(
                          (s) => s.id === id,
                        )!.icon;
                        return (
                          <button key={id} onClick={() => go(id)}>
                            <Icon size={17} />
                            {names[id][l]}
                          </button>
                        );
                      })}
                      <button onClick={() => prepare(1)}>
                        <Search size={17} />
                        {t[10]} <kbd>Ctrl K</kbd>
                      </button>
                    </div>
                  </>
                )}
              </>
            ) : (
              <>
                <div className="lib-heading">
                  <button onClick={() => go(null)}>{t[1]}</button>
                  <ChevronRight size={13} />
                  {names[current.id][l]}
                  <h1>{l === 0 ? current.heading : names[current.id][l]}</h1>
                  {l === 0 && <p>{current.blurb}</p>}
                </div>
                {section === "docs" && (
                  <DocsSection
                    search={search}
                    onAddToPlaylist={addWithFeedback}
                  />
                )}
                {section === "mofonaina" && (
                  <MofonainaSection
                    search={search}
                    onAddToPlaylist={addWithFeedback}
                  />
                )}
                {section === "sabbath" && (
                  <SabbathSchoolSection
                    search={search}
                    onAddToPlaylist={addWithFeedback}
                  />
                )}
                {section === "audio" && (
                  <AudioSection
                    search={search}
                    onAddToPlaylist={addWithFeedback}
                  />
                )}
                {section === "history" && <HistorySection search={search} />}
                {section === "storage" && <StorageSection />}
                {section === "diagnostic" && <DiagnosticSection />}
                {section === "backup" && <BackupSection />}
                {section === "remote" && <RemoteSection />}
                {section === "update" && <UpdateSection />}
                {section === "voice" && <VoiceSection />}
                {section === "help" && <HelpSection language={l} prepare={prepare} back={onClose}/>}
                {(section === "hymnes" || section === "bible") && (
                  <ModulesSection
                    category={section}
                    search={search}
                    onLoadDb={onLoadDb}
                  />
                )}
              </>
            )}
          </div>
        </main>
      </div>

      {/* Confirmation d'ajout à l'agenda */}
      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed bottom-6 left-1/2 z-[210] flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-emerald-500/30 bg-[#232428] px-5 py-3 shadow-2xl shadow-black/50"
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500">
            <Check size={13} className="text-white" strokeWidth={3} />
          </span>
          <span className="text-xs font-semibold text-gray-100">{toast}</span>
        </div>
      )}
    </dialog>
  );
}
