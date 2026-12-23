// Contenus adressés à un seul téléphone. Jamais dans l'état commun ou sur la sortie vidéo.
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    net::Ipv4Addr,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex, OnceLock,
    },
    time::{Duration, Instant},
};
pub static VPN: AtomicBool = AtomicBool::new(false);
pub fn vpn_interface(name: &str) -> bool {
    name.to_ascii_lowercase().starts_with("tailscale")
        || (cfg!(target_os = "macos") && name.starts_with("utun"))
}
pub fn vpn_ip(ip: Ipv4Addr) -> bool {
    let [a, b, _, _] = ip.octets();
    a == 100 && (64..=127).contains(&b)
}
pub fn allowed(peer: Ipv4Addr, local: Ipv4Addr, vpn: bool) -> bool {
    (peer.is_loopback() && local.is_loopback())
        || (peer.is_private() && local.is_private())
        || (vpn && vpn_ip(peer) && vpn_ip(local))
}
#[derive(Default)]
struct Delivery {
    cue: Option<(Instant, String)>,
    program: Option<(Instant, String)>,
    last_upload: Option<Instant>,
}
fn boxes() -> &'static Mutex<BTreeMap<String, Delivery>> {
    static STORE: OnceLock<Mutex<BTreeMap<String, Delivery>>> = OnceLock::new();
    STORE.get_or_init(Default::default)
}
pub fn clear() {
    VPN.store(false, Ordering::Release);
    if let Ok(mut map) = boxes().lock() {
        map.clear();
    }
}
pub fn forget(id: &str) {
    if let Ok(mut map) = boxes().lock() {
        map.remove(id);
    }
}
pub fn admit(id: &str) -> bool {
    let Ok(mut map) = boxes().lock() else {
        return false;
    };
    let slot = map.entry(id.into()).or_default();
    if slot
        .last_upload
        .is_some_and(|t| t.elapsed() < Duration::from_secs(2))
    {
        return false;
    }
    slot.last_upload = Some(Instant::now());
    true
}
pub fn enrich(id: &str, data: &mut Value) {
    let Ok(mut map) = boxes().lock() else { return };
    if let Some(slot) = map.get_mut(id) {
        if let Some((time, text)) = &slot.cue {
            if time.elapsed() < Duration::from_secs(90) {
                data["cue"] = json!(text)
            } else {
                slot.cue = None
            }
        }
        if let Some((time, _)) = &slot.program {
            if time.elapsed() < Duration::from_secs(600) {
                data["shared"] = json!(true)
            } else {
                slot.program = None
            }
        }
    }
}
pub fn program(id: &str) -> Option<String> {
    let map = boxes().lock().ok()?;
    let (time, text) = map.get(id)?.program.as_ref()?;
    (time.elapsed() < Duration::from_secs(600)).then(|| text.clone())
}
#[tauri::command]
pub fn deliver(
    window: tauri::Window,
    id: String,
    kind: String,
    text: String,
) -> Result<(), String> {
    if window.label() != "main"
        || !matches!(
            super::remote::list().get(&id).map(String::as_str),
            Some("operator" | "speaker")
        )
    {
        return Err("Destinataire non autorisé".into());
    }
    let mut map = boxes().lock().map_err(|_| "Indisponible")?;
    let slot = map.entry(id).or_default();
    match kind.as_str() {
        "cue" if text.chars().count() <= 160 => {
            slot.cue = (!text.is_empty()).then(|| (Instant::now(), text))
        }
        "program" if text.len() <= 240000 => {
            slot.program = (!text.is_empty()).then(|| (Instant::now(), text))
        }
        _ => return Err("Contenu trop volumineux".into()),
    }
    Ok(())
}

#[tauri::command]
pub async fn machine_load() -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(|| {
        use sysinfo::System;
        static SYSTEM:OnceLock<Mutex<System>>=OnceLock::new();
        let mut sys=SYSTEM.get_or_init(||Mutex::new(System::new())).lock().map_err(|_|"Indisponible".to_string())?;
        sys.refresh_cpu_usage();
        sys.refresh_memory();
        Ok(json!({"cpu":sys.global_cpu_usage(),"used":sys.used_memory(),"total":sys.total_memory(),"encoding":super::media_worker::running()}))
    }).await.map_err(|e|e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_private_networks() {
        let ip = |s: &str| s.parse().unwrap();
        assert!(vpn_interface("tailscale0"));
        assert!(!vpn_interface("eth0"));
        let lan = ip("192.168.1.2");
        assert!(allowed(lan, lan, false));
        for address in ["100.64.0.1", "100.127.255.254"] {
            let vpn = ip(address);
            assert!(!allowed(vpn, vpn, false));
            assert!(allowed(vpn, vpn, true));
            assert!(!allowed(vpn, lan, true));
        }
        for address in ["8.8.8.8", "100.128.0.1", "100.63.255.255"] {
            assert!(!allowed(ip(address), lan, true));
        }
    }
}
