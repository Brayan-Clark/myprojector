import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { AudioLines, CheckCircle2, Download, Loader2, Play, Square, Trash2 } from "lucide-react";
import { downloadMgVoca, isMgVocaInstalled, removeMgVoca, runtimeStatus, MGVOCA_BYTES, MGVOCA_DOWNLOAD_ID, RUNTIME_DOWNLOAD_ID, type RuntimeStatus } from "../../lib/tts/mgvoca";
import { readAloud, stopReading, onReadingChange, readPrefs, writePrefs, type TtsPrefs } from "../../lib/tts/reader";
import { ProgressBar } from "./ui";
import type { Progress } from "./useLibrary";

const TRY_TEXT = "Manao ahoana daholo! Fa toy izao no nitiavan'Andriamanitra izao tontolo izao.";

/**
 * Voix de lecture : la voix malgache MG-Voca (à télécharger une fois), le
 * choix de la voix et de la vitesse. La lecture elle-même se lance depuis
 * l'aperçu de projection (bouton « Lire »), jamais toute seule.
 */
export function VoiceSection() {
  const [installed, setInstalled] = useState<boolean | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<TtsPrefs>(readPrefs);
  const [reading, setReading] = useState(false);
  const [systemVoices, setSystemVoices] = useState(0);
  const [runtime, setRuntime] = useState<RuntimeStatus | null>(null);
  const [step, setStep] = useState("");

  useEffect(() => {
    isMgVocaInstalled().then(setInstalled);
    runtimeStatus().then(setRuntime).catch(() => setRuntime(null));
  }, []);
  useEffect(() => onReadingChange(setReading), []);
  useEffect(() => {
    if (!("speechSynthesis" in window)) return undefined;
    const count = () => setSystemVoices(window.speechSynthesis.getVoices().length);
    count();
    window.speechSynthesis.addEventListener("voiceschanged", count);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", count);
  }, []);
  useEffect(() => {
    let un: (() => void) | undefined;
    listen<{ id: string; received: number; total: number }>("library_download_progress", (e) => {
      // Deux téléchargements à la suite : le moteur, puis la voix.
      if (e.payload.id === RUNTIME_DOWNLOAD_ID || e.payload.id === MGVOCA_DOWNLOAD_ID) {
        setStep(e.payload.id === RUNTIME_DOWNLOAD_ID ? "Moteur de la voix" : "Voix malgache");
        setProgress({ received: e.payload.received, total: e.payload.total });
      }
    }).then((u) => { un = u; });
    return () => { if (un) un(); };
  }, []);

  const save = (p: TtsPrefs) => {
    setPrefs(p);
    writePrefs(p);
  };
  const tryVoice = (p = prefs) => readAloud(TRY_TEXT, { lang: "mg", speaker: p.speaker, rate: p.rate });

  const install = async () => {
    setError(null);
    setProgress({ received: 0, total: 0 });
    try {
      await downloadMgVoca();
      setInstalled(true);
      tryVoice();
    } catch (e) {
      setError(String((e as Error)?.message || e));
    } finally {
      setProgress(null);
    }
  };

  const remove = async () => {
    stopReading();
    await removeMgVoca();
    setInstalled(false);
  };

  return (
    <div className="max-w-2xl space-y-4">
      <div className="rounded-lg border border-white/5 bg-[#232428] p-5">
        <div className="flex items-start gap-3">
          <AudioLines size={22} className="mt-0.5 text-[#8891f2]" />
          <div className="flex-1">
            <p className="text-sm font-bold text-white">Voix malgache (MG-Voca)</p>
            <p className="mt-1 text-[11px] leading-relaxed text-gray-400">
              Une vraie voix malgache pour lire un verset, une strophe ou une annonce à voix haute, sur les
              haut-parleurs de ce poste. Les nombres, les dates et les heures sont dits en malgache. Elle se
              télécharge une seule fois, avec son moteur, et fonctionne ensuite sans Internet.
            </p>
          </div>
        </div>

        <div className="mt-4">
          {runtime && !runtime.supported ? (
            <p className="text-[11px] text-amber-300">
              La voix malgache n'est pas disponible sur ce système (Linux 64 bits, Windows 64 bits ou Mac à puce Apple).
            </p>
          ) : progress ? (
            <div>
              {step && <p className="mb-1 text-[10px] font-bold uppercase tracking-widest text-gray-500">{step}</p>}
              <ProgressBar p={progress} />
            </div>
          ) : installed ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1 rounded-md border border-emerald-500/20 bg-emerald-500/10 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-emerald-400">
                <CheckCircle2 size={12} /> Installée
              </span>
              <button
                onClick={() => (reading ? stopReading() : tryVoice())}
                className="flex items-center gap-1.5 rounded bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-white/20"
              >
                {reading ? <><Square size={12} /> Arrêter</> : <><Play size={12} /> Écouter un essai</>}
              </button>
              <button
                onClick={remove}
                className="ml-auto flex items-center gap-1.5 rounded px-2 py-1.5 text-[11px] text-gray-500 transition hover:bg-red-500/15 hover:text-red-400"
                title="Supprimer la voix du disque"
              >
                <Trash2 size={12} /> Supprimer
              </button>
            </div>
          ) : (
            <button
              onClick={install}
              disabled={installed === null}
              className="flex items-center gap-2 rounded bg-[#5865f2] px-4 py-2 text-[11px] font-bold text-white transition hover:bg-[#4752c4] disabled:opacity-50"
            >
              {installed === null ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              Télécharger la voix ({Math.round((MGVOCA_BYTES + (runtime && !runtime.installed ? runtime.download_bytes : 0)) / 1048576)} Mo)
            </button>
          )}
          {error && <p className="mt-2 text-[11px] text-red-400">{error}</p>}
        </div>
      </div>

      <div className="rounded-lg border border-white/5 bg-[#232428] p-5 space-y-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-gray-500">Voix</p>
          <div className="mt-2 flex gap-2">
            {([0, 1] as const).map((speaker) => (
              <button
                key={speaker}
                onClick={() => {
                  const p = { ...prefs, speaker };
                  save(p);
                  if (installed) tryVoice(p);
                }}
                className={`flex-1 rounded border px-3 py-2 text-[11px] font-bold transition ${
                  prefs.speaker === speaker
                    ? "border-[#5865f2] bg-[#5865f2]/15 text-white"
                    : "border-white/10 text-gray-400 hover:bg-white/5"
                }`}
              >
                {speaker === 0 ? "Vehivavy (femme)" : "Lehilahy (homme)"}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase tracking-widest text-gray-500">Vitesse</p>
            <span className="text-[11px] tabular-nums text-gray-400">× {prefs.rate.toFixed(2)}</span>
          </div>
          <input
            type="range" min={0.7} max={1.5} step={0.05} value={prefs.rate}
            onChange={(e) => save({ ...prefs, rate: Number(e.target.value) })}
            className="mt-2 w-full accent-[#5865f2]"
          />
        </div>
        <p className="text-[11px] leading-relaxed text-gray-500">
          Les textes qui ne sont pas en malgache sont lus par la voix du système
          {systemVoices ? ` (${systemVoices} voix trouvées sur ce poste).` : " — aucune n'a été trouvée sur ce poste : seuls les textes malgaches pourront être lus."}
        </p>
      </div>
    </div>
  );
}
