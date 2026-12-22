import { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { invoke } from "@tauri-apps/api/core";
import {
  Bluetooth,
  Copy,
  Loader2,
  ShieldCheck,
  Smartphone,
  Wifi,
  WifiOff,
  RefreshCw,
} from "lucide-react";
import { ErrorBox, Spinner } from "./ui";

interface Hotspot {
  ssid: string;
  password: string;
}
interface RemoteStatus {
  enabled: boolean;
  code: string;
  port: number;
  urls: string[];
  devices: Record<string, string>;
}

/**
 * Télécommande : pilote la projection depuis un téléphone du même réseau.
 * Éteinte par défaut, protégée par un code régénéré à chaque activation.
 */
export function RemoteSection() {
  const [status, setStatus] = useState<RemoteStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [network, setNetwork] = useState<Hotspot | null>(null);
  const [wifiBusy, setWifiBusy] = useState(false);
  const [wifiError, setWifiError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const supported = /Linux|Win/i.test(navigator.platform);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setStatus(await invoke<RemoteStatus>("remote_status"));
    } catch (e: any) {
      setError(String(e));
    }
  }, []);

  useEffect(() => {
    void load();
    if (supported)
      invoke<Hotspot | null>("hotspot", { enabled: null })
        .then(setNetwork)
        .catch((e) => setWifiError(String(e)));
  }, [load, supported]);

  // Certains pilotes attribuent une adresse plusieurs secondes après le démarrage.
  useEffect(() => {
    if (!status?.enabled && !network) return;
    const timer = window.setInterval(() => {
      if (!busy && !wifiBusy) void load();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [status?.enabled, network, busy, wifiBusy, load]);

  async function toggleWifi() {
    setWifiBusy(true);
    setWifiError("");
    setShowPassword(false);
    try {
      const next = await invoke<Hotspot | null>("hotspot", {
        enabled: !network,
      });
      setNetwork(next);
      if (next && !status?.enabled) {
        setStatus(
          await invoke<RemoteStatus>("set_remote_enabled", { enabled: true }),
        );
      } else await load();
    } catch (e) {
      setWifiError(String(e));
    } finally {
      setWifiBusy(false);
    }
  }

  const toggle = async () => {
    if (!status) return;
    setBusy(true);
    try {
      setStatus(
        await invoke<RemoteStatus>("set_remote_enabled", {
          enabled: !status.enabled,
        }),
      );
    } catch (e: any) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      /* presse-papiers indisponible */
    }
  };

  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!status) return <Spinner label="État de la télécommande" />;

  const hotspotPanel = (
    <div className="space-y-3 rounded-lg border border-white/10 bg-[#232428] p-4 text-xs leading-relaxed text-gray-300">
      <div className="flex flex-wrap items-center gap-2">
        <Wifi size={16} className="text-indigo-300" />
        <h3 className="text-xs font-bold text-white">
          Créer un réseau temporaire
        </h3>
        {supported && (
          <button
            disabled={busy || wifiBusy}
            onClick={toggleWifi}
            className="ml-auto flex items-center gap-2 rounded bg-indigo-600 px-3 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {wifiBusy && <Loader2 size={13} className="animate-spin" />}
            {network
              ? "Arrêter le Wi-Fi"
              : "Créer le Wi-Fi et activer la télécommande"}
          </button>
        )}
      </div>
      {network ? (
        <>
          <p>
            Sur le téléphone, rejoignez{" "}
            <strong className="font-mono text-white">{network.ssid}</strong>.
            Acceptez de rester connecté même sans Internet.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            Mot de passe Wi-Fi
            <code className="break-all rounded bg-black/30 px-2 py-1 text-sm text-white">
              {showPassword ? network.password : "••••••••••••••••"}
            </code>
            <button
              className="text-indigo-200 underline"
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? "Masquer" : "Afficher"}
            </button>
          </div>
          {showPassword && <div className="flex items-center gap-3">
            <QRCodeSVG value={`WIFI:T:WPA;S:${network.ssid};P:${network.password};;`}
              size={148} marginSize={4} title="Rejoindre le Wi-Fi temporaire" />
            <span>Scannez avec l’appareil photo pour rejoindre ce Wi-Fi. Gardez ce QR privé.</span>
          </div>}
          <p>Une fois connecté, ouvrez Adventools → Outils → MyProjector. Utilisez le code de session ci-dessous pour demander l’accès.</p>
        </>
      ) : (
        supported && (
          <p>
            Un réseau temporaire protégé sera créé avec la carte Wi-Fi du PC.
            Cela peut interrompre le Wi-Fi actuel. Sous Linux, NetworkManager
            peut aussi partager la connexion Internet disponible. Sous Windows,
            la carte doit prendre en charge Wi-Fi Direct.
          </p>
        )
      )}
      {wifiError && (
        <p role="alert" className="break-words text-amber-300">
          {wifiError}
        </p>
      )}
      <p className="text-gray-400">
        Autre possibilité si le téléphone le permet, activez son point d’accès
        et connectez-y le PC. Activez ensuite la télécommande.
      </p>
    </div>
  );
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <span
          className={`flex h-10 w-10 items-center justify-center rounded-lg ${
            status.enabled
              ? "bg-emerald-500/15 text-emerald-400"
              : "bg-white/[0.06] text-gray-500"
          }`}
        >
          <Smartphone size={18} />
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-white">{status.enabled ? "Télécommande active" : "Télécommande désactivée"}</h3>
          <p className="text-[11px] text-gray-500">
            {status.enabled ? "Les demandes d’accès apparaissent ci-dessous." : "Activez-la pour connecter un téléphone."}
          </p>
        </div>
        <button
          onClick={toggle}
          disabled={busy || wifiBusy}
          className={`ml-auto flex items-center gap-2 rounded px-4 py-2 text-xs font-bold transition disabled:opacity-60 ${
            status.enabled
              ? "bg-red-600 text-white hover:bg-red-500"
              : "bg-[#5865f2] text-white hover:bg-[#4752c4]"
          }`}
        >
          {busy && <Loader2 size={13} className="animate-spin" />}
          {status.enabled ? "Désactiver" : "Activer"}
        </button>
      </div>

      <p className="flex items-center gap-2 text-xs leading-relaxed text-amber-200">
        <ShieldCheck size={16} />
        {status.urls[0]?.startsWith("https:")
          ? "HTTPS configuré. Vérifiez le certificat sur le téléphone."
          : "HTTP sans chiffrement. Utilisez uniquement un réseau privé de confiance."}
      </p>
      {network && hotspotPanel}
      {status.enabled ? (
        <>
          <div className="grid gap-3 lg:grid-cols-[3fr_2fr]">
            <div className="rounded-xl border border-white/10 bg-[#1e2131] p-5">
              <p className="mb-2 text-xs font-bold text-gray-200">
                1 · Adresse du PC dans Adventools ou QR pour le navigateur{" "}
                <button
                  onClick={load}
                  title="Actualiser les adresses"
                  className="ml-2 align-middle"
                >
                  <RefreshCw size={13} />
                </button>
              </p>
              {status.urls.length === 0 ? (
                <p className="flex items-center gap-2 rounded border border-amber-500/25 bg-amber-500/[0.07] p-3 text-[11px] text-amber-300">
                  <WifiOff size={13} /> Aucune adresse réseau détectée. Vérifie
                  que l'ordinateur est connecté au même réseau Wi-Fi que le
                  téléphone.
                </p>
              ) : (
                <div className="space-y-2">
                  {status.urls.map((u) => (
                    <div key={u} className="flex flex-wrap items-center gap-3">
                      <QRCodeSVG
                        value={u}
                        size={116}
                        marginSize={3}
                        title="Adresse sans code secret"
                      />
                      <code className="min-w-36 flex-1 break-all font-mono text-xs text-gray-100">
                        {u}
                      </code>
                      <button
                        onClick={() => copy(u)}
                        title="Copier"
                        className="shrink-0 rounded p-1.5 text-gray-500 transition hover:bg-white/10 hover:text-white"
                      >
                        <Copy size={13} />
                      </button>
                      {copied === u && (
                        <span className="shrink-0 text-[10px] text-emerald-400">
                          copié
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.07] p-5">
              <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
                2 · Code de session
              </p>
              <p className="mt-1 font-mono break-words text-xl font-black tracking-wide text-white">
                {status.code}
              </p>
              <p className="mt-1 text-xs text-gray-400">
                Saisissez ces deux mots et les chiffres sur le téléphone. Les espaces et les tirets sont facultatifs.
              </p>
            </div>
          </div>
          <div className="space-y-3 rounded-xl border border-white/10 bg-[#1e2131] p-5 text-sm">
            <strong>3 · Autoriser le téléphone</strong>
            {Object.values(status.devices).includes("pending") && <p className="text-amber-200" role="status">Demande reçue · choisissez un rôle dans la liste.</p>}
            <p>
              Comparez les huit caractères affichés sur le téléphone avant de
              choisir son rôle. Une actualisation demande une nouvelle
              autorisation.
            </p>
            {!Object.keys(status.devices).length && (
              <p className="text-indigo-200">En attente d’une demande…</p>
            )}
            {Object.entries(status.devices).map(([id, role]) => (
              <label
                key={id}
                className="flex items-center justify-between gap-2"
              >
                <code>{id}</code>
                <select
                  className="rounded bg-[#36393f] p-2"
                  value={role}
                  onChange={async (e) => {
                    try {
                      await invoke("remote_role", { id, role: e.target.value });
                      await load();
                    } catch (e) {
                      setError(String(e));
                    }
                  }}
                >
                  <option disabled value="pending">
                    En attente
                  </option>
                  <option value="reader">Lecture seule</option>
                  <option value="speaker">Prédicateur · navigation</option>
                  <option value="operator">Opérateur · accès complet</option>
                  <option value="blocked">Bloquer</option>
                </select>
              </label>
            ))}
          </div>
        </>
      ) : (
        <p className="rounded-xl border border-white/10 bg-[#1e2131] p-5 text-sm leading-relaxed text-gray-300">
          Connectez le téléphone et l’ordinateur au même Wi-Fi. Cliquez sur{" "}
          <strong>Activer</strong> pour afficher le QR et le code. Vous
          choisirez ensuite qui peut piloter la projection.
        </p>
      )}
      {!network && (
        <details open={!!wifiError}>
          <summary className="mb-3 cursor-pointer text-sm font-semibold text-indigo-200">
            Pas de réseau Wi-Fi disponible ?
          </summary>
          {hotspotPanel}
        </details>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-semibold text-indigo-200">
          <Bluetooth size={16} className="mx-1 inline" /> Télécommande Bluetooth
          ou USB
        </summary>
        <p className="mt-2 text-sm leading-relaxed text-gray-300">
          Associez la télécommande de présentation à l’ordinateur. Utilisez les
          flèches ou les touches de page pour naviguer, le point pour passer au
          noir et Échap pour reprendre. Le serveur Wi-Fi peut rester désactivé.
        </p>
      </details>
      <p className="text-xs text-gray-400">
        Port {status.port} · Désactivez la télécommande après le culte pour
        révoquer les autorisations.
      </p>
    </div>
  );
}
