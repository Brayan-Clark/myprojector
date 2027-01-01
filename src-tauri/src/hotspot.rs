//! Réseau local temporaire. Seule la session créée par ce processus peut être arrêtée.
use serde::Serialize;
use std::sync::Mutex;

#[derive(Clone, Serialize)]
pub struct Info {
    ssid: String,
    password: String,
    gateway: Option<std::net::Ipv4Addr>,
}

struct Session {
    info: Info,
    network: platform::Network,
}

static ACTIVE: Mutex<Option<Session>> = Mutex::new(None);

// 64 mots sans accents, saisissables sur les claviers du téléphone.
const WORDS: [&str; 64] = [
    "abel", "adam", "amos", "anne", "arche", "asa", "boaz", "cana", "dan", "david", "eden", "elie",
    "enoc", "esra", "ester", "eva", "gad", "grace", "isaac", "jacob", "jean", "job", "joel",
    "jonas", "jude", "lea", "levi", "lot", "luc", "lydie", "marc", "marie", "marthe", "mika",
    "moise", "noe", "orpa", "paix", "paul", "pierre", "rahab", "ruth", "sara", "saul", "silas",
    "sion", "simon", "tite", "zara", "zion", "aaron", "asaf", "bible", "caleb", "daniel", "espoir",
    "foi", "gloire", "joie", "manne", "naomi", "rose", "sel", "vie",
];

pub fn pairing_code() -> Result<String, String> {
    let n = getrandom::u64().map_err(|e| e.to_string())?;
    Ok(format!(
        "{}-{}-{:03}",
        WORDS[(n & 63) as usize],
        WORDS[((n >> 6) & 63) as usize],
        (n >> 12) % 1000
    ))
}

fn credentials() -> Result<Info, String> {
    let n = getrandom::u64().map_err(|e| e.to_string())?;
    let words: Vec<_> = (0..6)
        .map(|i| WORDS[((n >> (6 * i)) & 63) as usize])
        .collect();
    Ok(Info {
        gateway: None,
        ssid: format!(
            "MyProjector-{:04X}",
            getrandom::u64().map_err(|e| e.to_string())? & 65535
        ),
        password: format!("{}-{:04}", words.join("-"), (n >> 36) % 10000),
    })
}

fn update(enabled: Option<bool>) -> Result<Option<Info>, String> {
    let mut slot = ACTIVE.lock().map_err(|e| e.to_string())?;
    if let Some(session) = slot.as_ref() {
        if enabled == Some(false) || !session.network.running()? {
            session.network.stop()?;
            *slot = None;
        }
    }
    if enabled == Some(true) && slot.is_none() {
        let info = credentials()?;
        let network = platform::start(&info)?;
        #[cfg(target_os = "linux")]
        let info = Info {
            gateway: network.gateway(),
            ..info
        };
        *slot = Some(Session { info, network });
    }
    Ok(slot.as_ref().map(|s| s.info.clone()))
}

#[cfg(target_os = "linux")]
pub fn shared_interface(pc: std::net::Ipv4Addr) -> Option<String> {
    let slot = ACTIVE.lock().ok()?;
    let session = slot.as_ref()?;
    if session.info.gateway != Some(pc)
        || !session.network.running().ok()?
        || session.network.gateway() != Some(pc)
    {
        return None;
    }
    Some(session.network.device.clone())
}

pub fn cleanup() {
    let _ = update(Some(false));
}

#[tauri::command]
pub async fn hotspot(enabled: Option<bool>) -> Result<Option<Info>, String> {
    tauri::async_runtime::spawn_blocking(move || update(enabled))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(target_os = "linux")]
mod platform {
    use super::Info;
    use std::io::Write;
    use std::process::{Command, Stdio};

    pub struct Network {
        profile: String,
        pub(super) device: String,
        previous: String,
    }

    fn nm(args: &[&str], secret: Option<&str>) -> Result<String, String> {
        let mut process = Command::new("nmcli")
            .env("LC_ALL", "C")
            .args(["--wait", "15", "--terse", "--escape", "no"])
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|_| "NetworkManager et nmcli sont nécessaires.")?;
        if let Some(password) = secret {
            // Le secret ne figure ni dans les arguments du processus ni dans un fichier.
            if let Some(mut stdin) = process.stdin.take() {
                let _ = writeln!(stdin, "802-11-wireless-security.psk:{password}");
            }
        }
        let output = process.wait_with_output().map_err(|e| e.to_string())?;
        if !output.status.success() {
            return Err(String::from_utf8_lossy(&output.stderr).trim().to_owned());
        }
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_owned())
    }

    fn field(device: &str, name: &str) -> Result<String, String> {
        nm(&["-g", name, "device", "show", device], None)
    }

    pub fn start(info: &Info) -> Result<Network, String> {
        let devices = nm(&["-f", "DEVICE,TYPE,STATE", "device", "status"], None)?;
        let mut choices: Vec<_> = devices
            .lines()
            .filter_map(|line| {
                let mut parts = line.split(':');
                let dev = parts.next()?;
                if parts.next()? != "wifi" {
                    return None;
                }
                let state = parts.next()?;
                if !matches!(state, "disconnected" | "connected") {
                    return None;
                }
                Some((state == "connected", dev))
            })
            .collect();
        choices.sort();
        let (_,device) = choices.into_iter().find(|(_,dev)| {
            field(dev,"WIFI-PROPERTIES.AP").as_deref()==Ok("yes")
        }).ok_or("Activez le Wi-Fi. Une carte compatible point d’accès (AP) gérée par NetworkManager est nécessaire.")?;
        let previous = field(device, "GENERAL.CON-UUID")?;
        let mut id = [0u8; 16];
        getrandom::fill(&mut id).map_err(|e| e.to_string())?;
        id[6] = (id[6] & 0x0f) | 0x40;
        id[8] = (id[8] & 0x3f) | 0x80;
        let hex = format!("{:032x}", u128::from_be_bytes(id));
        let network = Network {
            profile: format!(
                "{}-{}-{}-{}-{}",
                &hex[..8],
                &hex[8..12],
                &hex[12..16],
                &hex[16..20],
                &hex[20..]
            ),
            device: device.into(),
            previous,
        };
        nm(
            &[
                "connection",
                "add",
                "save",
                "no",
                "type",
                "wifi",
                "ifname",
                device,
                "con-name",
                &info.ssid,
                "connection.uuid",
                &network.profile,
                "autoconnect",
                "no",
                "ssid",
                &info.ssid,
                "802-11-wireless.mode",
                "ap",
                "802-11-wireless.band",
                "bg",
                "wifi-sec.key-mgmt",
                "wpa-psk",
                "wifi-sec.proto",
                "rsn",
                // En mode AP, NetworkManager annonce aussi SAE par défaut.
                // WPA2-Personal / AES seul évite les échecs d’association Android.
                "wifi-sec.pmf",
                "1",
                "wifi-sec.pairwise",
                "ccmp",
                "wifi-sec.group",
                "ccmp",
                "wifi-sec.psk-flags",
                "2",
                "ipv4.method",
                "shared",
                "ipv6.method",
                "disabled",
            ],
            None,
        )?;
        if let Err(e) = nm(
            &[
                "connection",
                "up",
                "uuid",
                &network.profile,
                "ifname",
                device,
                "passwd-file",
                "/dev/stdin",
            ],
            Some(&info.password),
        ) {
            let _ = network.stop();
            return Err(format!(
                "Échec de l’activation. Vérifiez les droits NetworkManager et dnsmasq. {e}"
            ));
        }
        Ok(network)
    }

    impl Network {
        pub fn gateway(&self) -> Option<std::net::Ipv4Addr> {
            if_addrs::get_if_addrs()
                .ok()?
                .into_iter()
                .find_map(|iface| match iface.addr {
                    if_addrs::IfAddr::V4(addr)
                        if iface.name == self.device
                            && matches!(addr.ip.octets(), [10, 42, _, 1])
                            && addr.netmask.octets() == [255, 255, 255, 0] =>
                    {
                        Some(addr.ip)
                    }
                    _ => None,
                })
        }

        pub fn running(&self) -> Result<bool, String> {
            Ok(field(&self.device, "GENERAL.CON-UUID")? == self.profile)
        }
        pub fn stop(&self) -> Result<(), String> {
            let active = self.running().unwrap_or(false);
            if nm(&["-g", "UUID", "connection", "show"], None)?
                .lines()
                .any(|name| name == self.profile)
            {
                nm(&["connection", "delete", "uuid", &self.profile], None)?;
            }
            if active && !self.previous.is_empty() && self.previous != "--" {
                let _ = nm(
                    &[
                        "connection",
                        "up",
                        "uuid",
                        &self.previous,
                        "ifname",
                        &self.device,
                    ],
                    None,
                );
            }
            Ok(())
        }
    }
}

#[cfg(target_os = "windows")]
mod platform {
    use super::Info;
    use windows::core::HSTRING;
    use windows::Devices::WiFiDirect::{
        WiFiDirectAdvertisementPublisher as Publisher,
        WiFiDirectAdvertisementPublisherStatus as Status,
    };
    use windows::Security::Credentials::PasswordCredential;

    pub struct Network(Publisher);

    fn publish(info: &Info) -> windows::core::Result<Publisher> {
        let publisher = Publisher::new()?;
        let ad = publisher.Advertisement()?;
        ad.SetIsAutonomousGroupOwnerEnabled(true)?;
        let settings = ad.LegacySettings()?;
        settings.SetIsEnabled(true)?;
        settings.SetSsid(&HSTRING::from(info.ssid.as_str()))?;
        let password = PasswordCredential::new()?;
        password.SetPassword(&HSTRING::from(info.password.as_str()))?;
        settings.SetPassphrase(&password)?;
        publisher.Start()?;
        Ok(publisher)
    }

    pub fn start(info: &Info) -> Result<Network, String> {
        let network = Network(publish(info).map_err(|e| {
            format!("Wi-Fi Direct indisponible. Vérifiez la carte et le pilote. {e}")
        })?);
        for _ in 0..50 {
            if network.running()? {
                return Ok(network);
            }
            if network.0.Status().ok() == Some(Status::Aborted) {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(200));
        }
        let _ = network.stop();
        Err("Wi-Fi Direct indisponible. Activez le Wi-Fi et désactivez le point d’accès mobile Windows.".into())
    }

    impl Network {
        pub fn running(&self) -> Result<bool, String> {
            self.0
                .Status()
                .map(|s| s == Status::Started)
                .map_err(|e| e.to_string())
        }
        pub fn stop(&self) -> Result<(), String> {
            if self.running()? {
                self.0.Stop().map_err(|e| e.to_string())?;
            }
            Ok(())
        }
    }
}

#[cfg(not(any(target_os = "linux", target_os = "windows")))]
mod platform {
    pub struct Network;
    pub fn start(_: &super::Info) -> Result<Network, String> {
        Err("Utilisez le partage de connexion du téléphone.".into())
    }
    impl Network {
        pub fn running(&self) -> Result<bool, String> {
            Ok(false)
        }
        pub fn stop(&self) -> Result<(), String> {
            Ok(())
        }
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn unique_wifi_keys() {
        let info = super::credentials().unwrap();
        assert!((8..=63).contains(&info.password.len()));
        assert_eq!(info.password.split('-').count(), 7);
        assert_eq!(super::pairing_code().unwrap().split('-').count(), 3);
        assert_ne!(info.password, super::credentials().unwrap().password);
        assert!(info.ssid.starts_with("MyProjector-"));
    }
}
