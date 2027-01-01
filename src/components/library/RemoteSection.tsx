import { Delivery } from "./Delivery";
import { isTunnel } from "../../lib/desk";
import { useCallback, useEffect, useState } from "react";
import { confirm } from "@tauri-apps/plugin-dialog";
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

function PhoneAccess({ url, shared = false }: { url: string; shared?: boolean }) {
  const [phone, setPhone] = useState("");
  const [result, setResult] = useState("");
  const [running, setRunning] = useState(false);
  const pc = new URL(url).hostname;
  async function apply(remove: boolean) {
    const address = shared ? pc.slice(0, pc.lastIndexOf(".")) + ".0/24" : phone.trim();
    if (!shared && !/^([0-9]{1,3}\.){3}[0-9]{1,3}$/.test(address)) {
      setResult("Entrez l’adresse IPv4 du téléphone, par exemple 192.168.1.32.");
      return;
    }
    setRunning(true);
    setResult("");
    try {
      const action = remove ? "Retirer la règle" : shared ? "Autoriser le réseau du partage" : "Autoriser cette adresse";
      if (!await confirm(`${action} dans UFW ?\n${address} → ${pc} · TCP 11224\nLa règle persiste après la séance. Une adresse peut être réattribuée. Linux peut demander le mot de passe administrateur dans une fenêtre séparée.`, {title:"Pare-feu du PC",okLabel:action,cancelLabel:"Annuler"})) return;
      await invoke("phone_firewall", { pc, phone: address, remove, shared });
      setResult(remove ? "Règle retirée. Pour révoquer une connexion active, choisissez Bloquer." : "Règle enregistrée. Relancez la demande sur le téléphone puis choisissez son rôle.");
    } catch (error) { setResult(String(error)); }
    finally { setRunning(false); }
  }
  if (shared) return <div className="rounded-lg bg-slate-900 p-3">
    <strong className="text-amber-200">Le téléphone est connecté mais aucune demande n’arrive ?</strong>
    <p className="my-2">Si UFW bloque la connexion, autorisez le réseau du partage vers {pc} sur le port TCP 11224. La règle reste active pour les prochains partages sur cette interface. Validez ensuite chaque téléphone dans la régie.</p>
    <div className="flex flex-wrap gap-3">
      <button disabled={running} className="rounded bg-indigo-600 px-3 py-2 text-white" onClick={() => void apply(false)}>Autoriser le partage dans UFW</button>
      <button disabled={running} onClick={() => void apply(true)}>Retirer la règle du partage</button>
    </div>
    <p role="status">{running ? "Confirmez sur le PC…" : result}</p>
  </div>;
  return <details className="mt-3 text-xs text-gray-300">
    <summary className="cursor-pointer font-semibold text-amber-200">Aucune demande reçue ? Pare-feu Linux</summary>
    <p className="my-2">Vérifiez le Wi-Fi et l’adresse du PC. Si UFW bloque le téléphone, saisissez son adresse Wi-Fi privée, affichée dans Adventools ou dans les détails du réseau Android.</p>
    <input aria-label="Adresse IP du téléphone" placeholder="IP du téléphone" value={phone} disabled={running}
      onChange={e => {setPhone(e.target.value);setResult("");}} className="bg-black/25 rounded p-2 w-full"/>
    <div className="mt-2 flex flex-wrap gap-3">
      <button disabled={running} className="rounded bg-indigo-600 p-2 text-white" onClick={() => void apply(false)}>Autoriser cette adresse</button>
      <button disabled={running} className="text-amber-200" onClick={() => void apply(true)}>Retirer la règle</button>
    </div>
    <p className="mt-2">Sans fenêtre de confirmation, ouvrez Configuration du pare-feu → Règles → + → Avancé. Choisissez Autoriser, Entrant, TCP, de l’adresse du téléphone vers {pc}, port de destination 11224.</p>
    <p className="mt-2" role="status">{running ? "Confirmez sur le PC…" : result}</p>
  </details>;
}

interface Hotspot {
  ssid: string;
  gateway?: string;
  password: string;
}
interface RemoteStatus {
  vpn: boolean;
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
  const [vpn, allowVpn] = useState(false);
  const [mobile, setMobile] = useState(true);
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

  // Un changement de Wi-Fi depuis le bureau peut arrêter le partage hors de l’application.
  useEffect(() => {
    if (!network?.gateway || busy || wifiBusy || !status ||
        status.urls.some(url => new URL(url).hostname === network.gateway)) return;
    let active = true;
    void invoke<Hotspot | null>("hotspot", { enabled: null }).then(current => {
      if (active && !current) {
        setNetwork(null);
        setShowPassword(false);
        setWifiError("Le réseau temporaire a été arrêté depuis le système.");
      }
    }).catch(e => { if (active) setWifiError(String(e)); });
    return () => { active = false; };
  }, [network, status, busy, wifiBusy]);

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
          await invoke<RemoteStatus>("set_remote_enabled", { enabled: true, vpn }),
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
          enabled: !status.enabled, vpn,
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
            {wifiBusy ? "Modification du Wi-Fi…" : network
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
            Si Android signale « Sans Internet », choisissez de rester connecté puis revenez dans Adventools.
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
          {status.enabled ? <p>Ouvrez Adventools → Outils → MyProjector → Projection. {network.gateway && <>Adresse du PC <strong>{network.gateway}:11224</strong>. </>}Utilisez le code de session ci-dessous, différent du mot de passe Wi-Fi.</p>
            : <p>Activez la télécommande en haut de cette page pour recevoir les demandes.</p>}
          {network.gateway && <PhoneAccess shared url={`http://${network.gateway}:11224`}/>}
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
      <div className="rounded-xl bg-slate-900 p-3 text-xs">
        <label className="flex gap-2 items-center font-bold"><input type="checkbox" checked={status.enabled ? status.vpn : vpn} disabled={status.enabled || busy}
          onChange={e=>allowVpn(e.target.checked)}/>Autoriser aussi le réseau privé Tailscale</label>
        <p className="text-gray-400 mt-1">Avant l’activation, connectez les deux appareils au même réseau Tailscale. À distance, utilisez le QR marqué VPN dans Adventools. Aucun port à ouvrir sur le routeur.</p>
        {status.enabled && status.vpn && !status.urls.some(isTunnel) && <p className="text-amber-200">Adresse VPN absente. Vérifiez Tailscale puis actualisez les adresses.</p>}
      </div>
      {status.enabled ? (
        <>
          <div className="grid gap-3 lg:grid-cols-[3fr_2fr]">
            <div className="rounded-xl border border-white/10 bg-[#1e2131] p-5">
              <p className="mb-2 text-xs font-bold text-gray-200">
                1 · Connecter un téléphone{" "}
                <button
                  onClick={load}
                  title="Actualiser les adresses"
                  className="ml-2 align-middle"
                >
                  <RefreshCw size={13} />
                </button>
              </p>
              <div className="mb-2 flex gap-2">
                {["Adventools", "Navigateur"].map((name, i) =>
                  <button key={name} onClick={() => setMobile(i === 0)} aria-pressed={mobile === (i === 0)}
                    className={`rounded px-3 py-1.5 text-xs ${mobile === (i === 0) ? "bg-indigo-600 text-white" : "bg-white/10 text-gray-300"}`}>{name}</button>)}
              </div>
              <p className="mb-2 text-xs text-gray-300">{mobile
                ? "Scannez avec l’appareil photo ou entrez cette adresse dans Adventools → Outils → MyProjector → Projection."
                : "Scannez pour ouvrir la télécommande dans le navigateur du téléphone."}</p>
              {status.urls.length === 0 ? (
                <p className="flex items-center gap-2 rounded border border-amber-500/25 bg-amber-500/[0.07] p-3 text-[11px] text-amber-300">
                  <WifiOff size={13} /> Aucune adresse réseau détectée. Vérifie
                  que l'ordinateur est connecté au même réseau Wi-Fi que le
                  téléphone.
                </p>
              ) : (
                <div className="space-y-2">
                  {/Win/i.test(navigator.platform) && (
                    <details className="text-xs text-gray-300">
                      <summary className="cursor-pointer font-semibold text-amber-200">Aucune demande reçue ? Pare-feu Windows</summary>
                      <p className="mt-2">Vérifiez que le PC et le téléphone utilisent le même réseau privé de confiance. Dans Sécurité Windows → Pare-feu et protection réseau → Autoriser une application à travers le pare-feu, cliquez sur Modifier les paramètres et autorisez MyProjector uniquement sur les réseaux privés.</p>
                    </details>
                  )}
                  {[...status.urls].sort((a,b) => Number(new URL(b).hostname === network?.gateway) - Number(new URL(a).hostname === network?.gateway)).map((u) => (
                    <div key={u}><p className="text-teal-200 text-xs font-bold">{new URL(u).hostname === network?.gateway ? "Wi-Fi MyProjector" : isTunnel(u) ? "VPN · Tailscale" : "Réseau local"}</p><div className="flex flex-wrap items-center gap-3">
                      <QRCodeSVG
                        value={mobile ? `adventools://utiles/projector?pc=${encodeURIComponent(u)}` : u}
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
                    {!isTunnel(u) && /Linux/i.test(navigator.platform) && <PhoneAccess url={u}/>}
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
              autorisation. Chaque téléphone reçoit son propre rôle.
              Pour importer un programme, choisissez Prédicateur ou Opérateur, puis revenez à la régie et cliquez sur Ajouter à l’agenda.
            </p>
            {!Object.keys(status.devices).length && (
              <p className="text-indigo-200">En attente d’une demande…</p>
            )}
            {Object.entries(status.devices).map(([id, role]) => (
              <div key={id}><label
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
              {(role==="speaker"||role==="operator") && <Delivery id={id}/>}</div>
            ))}
          </div>
        </>
      ) : (
        <p className="rounded-xl border border-white/10 bg-[#1e2131] p-5 text-sm leading-relaxed text-gray-300">
          Si les appareils partagent déjà le même Wi-Fi, aucun point d’accès supplémentaire n’est nécessaire. Cliquez sur{" "}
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
