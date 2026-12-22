import { useEffect, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { save } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { newItemId, type PlaylistItem } from "../lib/items";

export default function Poster({ add }: { add: (a: PlaylistItem) => void }) {
  const ref = useRef<HTMLCanvasElement>(null),
    code = useRef<HTMLDivElement>(null);
  const [title, name] = useState("Bienvenue"),
    [sub, subtitle] = useState(localStorage.getItem("church") || ""),
    [link, url] = useState(""),
    [color, tint] = useState("#234673"),
    [notice, msg] = useState("");
  const [image, load] = useState<HTMLImageElement>();
  useEffect(() => {
    const c = ref.current!.getContext("2d")!;
    const g = c.createLinearGradient(0, 0, 1600, 900);
    g.addColorStop(0, color);
    g.addColorStop(1, "#091024");
    c.fillStyle = g;
    c.fillRect(0, 0, 1600, 900);
    if (image) {
      const scale = Math.min(260 / image.width, 190 / image.height);
      c.drawImage(image, 110, 75, image.width * scale, image.height * scale);
    }
    c.fillStyle = "#ffd99b";
    c.fillRect(110, 316, 125, 9);
    c.font = "bold 94px sans-serif";
    c.fillStyle = "white";
    c.fillText(title, 110, 465, link ? 1030 : 1380);
    c.font = "48px sans-serif";
    sub
      .split("\n")
      .slice(0, 4)
      .forEach((l, i) => c.fillText(l, 110, 580 + 68 * i, link ? 1030 : 1380));
    requestAnimationFrame(() => {
      const qr = code.current?.querySelector("canvas");
      if (qr) c.drawImage(qr, 1190, 485, 300, 300);
    });
  }, [title, sub, link, color, image]);
  async function write(exporting: boolean) {
    try {
      const path = exporting
        ? await save({
            defaultPath: "annonce.png",
            filters: [{ name: "PNG", extensions: ["png"] }],
          })
        : null;
      if (exporting && !path) return;
      const blob = await new Promise<Blob | null>((r) =>
        ref.current!.toBlob(r),
      );
      if (!blob) throw Error("Image indisponible");
      const lyrics = await invoke<string>("save_poster", {
        bytes: Array.from(new Uint8Array(await blob.arrayBuffer())),
        path,
      });
      if (!exporting) add({ id: newItemId(), title, type: "image", lyrics });
      msg(exporting ? "PNG enregistré" : "Annonce ajoutée");
    } catch (e) {
      msg(String(e));
    }
  }
  return (
    <>
      <h2>Créer une annonce</h2>
      <div className="evline">
        <select aria-label="Exemple" onChange={(e) => name(e.target.value)}>
          {[
            "Bienvenue",
            "Tongasoa",
            "Conférence biblique",
            "Baptême",
            "Réunion de prière",
            "Concert",
            "Programme de la semaine",
            "Mariage",
          ].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <input
          value={title}
          aria-label="Titre"
          onChange={(e) => name(e.target.value)}
        />
        <input
          type="color"
          aria-label="Couleur"
          value={color}
          onChange={(e) => tint(e.target.value)}
        />
      </div>
      <textarea
        placeholder="Date, lieu, verset… (4 lignes)"
        value={sub}
        onChange={(e) => subtitle(e.target.value)}
      />
      <div className="evline">
        <input
          placeholder="Lien du QR code"
          maxLength={280}
          value={link}
          onChange={(e) => url(e.target.value)}
        />
        <label>
          Logo{" "}
          <input
            type="file"
            accept="image/jpeg,image/png"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const img = new Image();
              img.onload = () => {
                URL.revokeObjectURL(img.src);
                load(img);
              };
              img.onerror = () => {
                URL.revokeObjectURL(img.src);
                msg("Image illisible");
              };
              img.src = URL.createObjectURL(f);
            }}
          />
        </label>
      </div>
      <div hidden ref={code}>
        {link && <QRCodeCanvas value={link} size={300} marginSize={4} />}
      </div>
      <canvas
        style={{ width: "100%", maxHeight: "36vh", objectFit: "contain" }}
        ref={ref}
        width={1600}
        height={900}
      />
      <div className="evline">
        <button onClick={() => write(true)}>Exporter en PNG</button>
        <button className="accent" onClick={() => write(false)}>
          Ajouter à l’agenda
        </button>
        {notice}
      </div>
    </>
  );
}
