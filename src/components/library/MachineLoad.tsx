import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { formatBytes } from "../../lib/library";

type Sample = { cpu: number; used: number; total: number; encoding: boolean };
type FileInfo = { filename: string; size: number };
export function MachineLoad() {
  const [data, show] = useState<Sample>();
  const [heavy, list] = useState<FileInfo[]>([]);
  const [error, report] = useState("");
  useEffect(() => {
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      try {
        if (!document.hidden) {
          const sample = await invoke<Sample>("machine_load");
          if (live) show(sample);
        }
      } catch (e) {
        if (live) report(String(e));
      }
      if (live) timer = setTimeout(read, 3000);
    };
    void read();
    invoke<FileInfo[]>("list_media_files")
      .then((rows) => {
        if (live)
          list(
            rows
              .filter(
                (f) => f.size > 80 * 1024 * 1024 && /\.(mp4|mov|mkv|webm|m4v|avi|og[gv])$/i.test(f.filename),
              )
              .sort((a, b) => b.size - a.size)
              .slice(0, 5),
          );
      })
      .catch((e) => {
        if (live) report(String(e));
      });
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  return (
    <section className="rounded-xl border border-white/10 bg-slate-900 p-4 text-sm">
      <div className="flex justify-between">
        <strong>Charge du PC</strong>
        <span className="text-teal-200">FFmpeg · {data?.encoding ? "Conversion en cours" : "Au repos"}</span>
      </div>
      {data && (
        <div className="grid grid-cols-2 gap-4 my-3">
          <label>
            CPU · {Math.round(data.cpu)} %
            <progress className="w-full accent-indigo-400" value={data.cpu} max={100} />
          </label>
          <label>
            RAM · {formatBytes(data.used)} / {formatBytes(data.total)}
            <progress className="w-full accent-teal-400" value={data.used} max={data.total || 1} />
          </label>
        </div>
      )}
      {heavy.length > 0 && (
        <details>
          <summary className="cursor-pointer">Vidéos de l’agenda de plus de 80 Mo · les plus lourdes</summary>
          {heavy.map((f) => (
            <div key={f.filename} className="break-all text-gray-300">
              {f.filename} · {formatBytes(f.size)}
            </div>
          ))}
          <p>Utilisez Optimiser en dehors de la projection.</p>
        </details>
      )}
      {!!error && <p className="text-amber-200">{error}</p>}
    </section>
  );
}
