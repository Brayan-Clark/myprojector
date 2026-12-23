import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { confirm } from "@tauri-apps/plugin-dialog";
import { publicProgram } from "../../lib/desk";

export function Delivery({ id }: { id: string }) {
  const [text, write] = useState("");
  const [notice, notify] = useState("");
  async function deliver(kind: string, value: string) {
    try {
      await invoke("deliver", { id, kind, text: value });
      notify(
        !value
          ? "Retiré"
          : kind === "program"
            ? "Copie disponible pendant 10 minutes dans Projection."
            : "Consigne disponible pendant 90 secondes.",
      );
    } catch (e) {
      notify(String(e));
    }
  }
  async function share() {
    try {
      const rows = publicProgram(JSON.parse(localStorage.getItem("currentPlaylist") || "[]"));
      if (rows.length > 200) return notify("Plus de 200 textes. Utilisez le fichier agenda.");
      if (!rows.length) return notify("Aucun texte dans l’agenda.");
      if (
        await confirm(
          `Partager les ${rows.length} textes avec ${id} pendant 10 minutes ? Le destinataire pourra les conserver. Les notes de régie et les fichiers restent sur ce PC.\n\n${rows
            .slice(0, 8)
            .map((r) => r.title)
            .join("\n")}`,
          { title: "Copie du programme" },
        )
      )
        await deliver("program", JSON.stringify(rows));
    } catch (e) {
      notify(String(e));
    }
  }
  return (
    <details className="rounded-lg bg-black/20 p-3">
      <summary className="cursor-pointer text-indigo-200">Message privé et envoi du programme · {id}</summary>
      <div className="flex flex-wrap gap-2 mt-3 text-xs">
        {["5 minutes restantes", "Dernière minute", "Merci de conclure"].map((value) => (
          <button key={value} className="rounded bg-white/10 p-2" onClick={() => write(value)}>
            {value}
          </button>
        ))}
        <input
          className="w-full rounded bg-slate-900 p-2"
          placeholder="Consigne visible uniquement sur ce téléphone"
          maxLength={160}
          value={text}
          onChange={(e) => write(e.target.value)}
        />
        <button
          disabled={!text.trim()}
          className="bg-indigo-600 p-2 rounded disabled:opacity-50"
          onClick={() => void deliver("cue", text.trim())}
        >
          Envoyer le message
        </button>
        <button className="p-2" onClick={() => void deliver("cue", "")}>
          Effacer
        </button>
      </div>
      <div className="mt-3 flex gap-4 text-xs">
        <button className="rounded bg-teal-800 p-2" onClick={() => void share()}>
          Partager les textes de l’agenda
        </button>
        <button onClick={() => void deliver("program", "")}>Retirer le partage</button>
      </div>
      <p role="status" className="text-amber-200 text-xs mt-2">
        {notice}
      </p>
    </details>
  );
}
