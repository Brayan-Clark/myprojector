import { Camera, FileText, Keyboard, Search, ClipboardCheck, Monitor } from "lucide-react";

const SHORTCUTS: { keys: string; label: string; highlight?: boolean }[] = [
  { keys: "Ctrl + K", label: "Rechercher dans l’agenda, les chants et la Bible", highlight: true },
  { keys: "Alt + 1", label: "Vue Recueils" },
  { keys: "Alt + 2", label: "Vue Bibles" },
  { keys: "Alt + 3", label: "Ouvrir la bibliothèque" },
  { keys: "Alt + S", label: "Rechercher un chant" },
  { keys: "Alt + Entrée", label: "Projeter la sélection" },
  { keys: "Alt + V", label: "Lire la diapo affichée / arrêter la lecture", highlight: true },
  { keys: "Alt + Maj + V", label: "Lire à partir d’ici jusqu’à la fin du chapitre ou du contenu" },
  { keys: "Alt + P", label: "Lancer le 1er élément de l'agenda" },
  { keys: "Alt + L", label: "Activer / couper la projection" },
  { keys: "Alt + B", label: "Écran de base (accueil)" },
  { keys: "Alt + H", label: "Masquer le contenu" },
  { keys: "Alt + N", label: "Écran noir", highlight: true },
  { keys: "Alt + W", label: "Écran blanc", highlight: true },
  { keys: "Alt + R", label: "Reprendre (retirer le voile)", highlight: true },
  { keys: "Alt + C", label: "Afficher / masquer l'horloge" },
  { keys: "Alt + M", label: "Afficher / masquer le bandeau" },
  { keys: "↑ / ↓", label: "Diapo précédente / suivante" },
  { keys: "↓ en fin de chant", label: "Retour à l'écran de base" },
  { keys: "Page suiv. / préc.", label: "Diapo suivante / précédente (clicker)" },
  { keys: ".", label: "Écran noir (clicker)", highlight: true },
  { keys: "Échap", label: "Reprendre l'affichage (clicker)", highlight: true },
];

const FORMATS = [
  { label: "Projetables", value: "PDF, TXT, Markdown, images, vidéos, audio" },
  { label: "Ouverts par le système", value: "PPTX, DOCX, DOC, ODP — via le programme installé sur la machine" },
  { label: "Diapos Markdown", value: "séparées par une ligne ---, avec maths $…$ et médias ![](fichier.mp4)" },
];

/** Aide et raccourcis, déplacés hors de la colonne latérale où ils n'avaient pas leur place. */
const guide = [
  {
    icon:Search,
    title:["Choisir un contenu","Choose a slide","Hisafidy votoaty"],
    description:["Cherchez un chant ou une référence. Entrée ouvre l’aperçu sans modifier la projection.","Search for a hymn or verse. Press Enter to preview it without changing the live screen.","Mitadiava hira na andininy. Tsindrio Entrée hijerena azy nefa tsy manova ny efijery."],
    action:["Rechercher","Search","Hikaroka"],
  },
  {
    icon:ClipboardCheck,
    title:["Préparer l’agenda","Prepare the agenda","Hanomana ny fandaharana"],
    description:["En régie, utilisez + puis Sélection pour ajouter le contenu. Vérifiez les fichiers et le second écran.","Use + then Selection in the controls to add your content. Check local files and the second display.","Tsindrio + avy eo Sélection mba hanampy votoaty. Hamarino ny rakitra sy ny efijery faharoa."],
    action:["Vérifier l’agenda","Check agenda","Hanamarina"],
  },
  {
    icon:Monitor,
    title:["Lancer la projection","Start presenting","Hanomboka"],
    description:["En régie, cliquez sur Lancer. Sélectionnez une strophe à droite pour la projeter, puis avancez avec les flèches.","Click Lancer in the controls. Select a verse on the right to project it, then use the arrow keys.","Tsindrio Lancer. Safidio eo ankavanana ny andininy haseho, avy eo ampiasao ny zana-tsipìka."],
    action:["Retour à la régie","Back to controls","Hiverina"],
  },
];

export function HelpSection({language,prepare,back}:{language:number;prepare:(tab:number)=>void;back:()=>void}) {
  return (
    <div className="space-y-6">
      <ol className="grid gap-3 lg:grid-cols-3">
        {guide.map(({icon:Icon,title,description,action},i)=><li key={i} className="flex flex-col items-start gap-3 rounded-xl border border-white/10 bg-[#202438] p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Icon size={17} className="text-indigo-300"/>{i+1}. {title[language]}</h3>
          <p className="mb-auto text-[13px] leading-relaxed text-slate-300">{description[language]}</p>
          <button className="rounded-lg bg-indigo-400/15 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-400/30" onClick={()=>i===2?back():prepare(i+1)}>{action[language]} →</button>
        </li>)}
      </ol>
      <section>
        <div className="mb-3 flex items-center gap-2">
          <Keyboard size={15} className="text-[#8891f2]" />
          <h3 className="text-sm font-bold text-white">Raccourcis clavier</h3>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {SHORTCUTS.map((s) => (
            <div
              key={s.keys}
              className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${
                s.highlight ? "border-amber-500/25 bg-amber-500/[0.06]" : "border-white/5 bg-[#232428]"
              }`}
            >
              <kbd className="shrink-0 rounded bg-black/40 px-2 py-1 font-mono text-[10px] font-bold text-gray-200">
                {s.keys}
              </kbd>
              <span className="min-w-0 flex-1 text-xs text-gray-300">{s.label}</span>
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center gap-2">
          <FileText size={15} className="text-[#8891f2]" />
          <h3 className="text-sm font-bold text-white">Formats de fichiers</h3>
        </div>
        <div className="overflow-hidden rounded-lg border border-white/5 bg-[#232428]">
          {FORMATS.map((f) => (
            <div key={f.label} className="border-b border-white/5 px-4 py-3 last:border-0">
              <p className="text-[11px] font-bold text-gray-200">{f.label}</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-gray-400">{f.value}</p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center gap-2">
          <Camera size={15} className="text-[#8891f2]" />
          <h3 className="text-sm font-bold text-white">Caméra virtuelle (DroidCam)</h3>
        </div>
        <ul className="space-y-1.5 rounded-lg border border-white/5 bg-[#232428] p-4 text-[11px] leading-relaxed text-gray-400">
          <li>Lancez DroidCam <strong className="text-gray-200">avant</strong> d'activer la caméra.</li>
          <li>Cliquez sur <strong className="text-gray-200">Caméra</strong> dans la barre d'outils.</li>
          <li>Si l'appareil n'est pas détecté, utilisez <strong className="text-gray-200">⟳ Rafraîchir</strong>.</li>
        </ul>
      </section>
    </div>
  );
}
