// Exception UFW à la demande pour un seul poste client sur le réseau local.
#[cfg(any(target_os = "linux", test))]
use std::net::Ipv4Addr;

#[cfg(any(target_os = "linux", test))]
fn rule(
    pc: Ipv4Addr,
    mask: Ipv4Addr,
    interface: &str,
    phone: Ipv4Addr,
    remove: bool,
) -> Option<Vec<String>> {
    let network = u32::from(pc) & u32::from(mask);
    let client = u32::from(phone);
    if !pc.is_private()
        || !phone.is_private()
        || phone == pc
        || network == client
        || network | !u32::from(mask) == client
        || client & u32::from(mask) != network
        || interface.is_empty()
        || !interface
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
        || interface.starts_with('-')
    {
        return None;
    }
    let mut args = Vec::new();
    if remove {
        args.push("delete".to_owned());
    }
    let src = phone.to_string();
    let dst = pc.to_string();
    let port = super::REMOTE_PORT.to_string();
    args.extend(
        [
            "allow", "in", "on", interface, "proto", "tcp", "from", &src, "to", &dst, "port", &port,
        ]
        .into_iter()
        .map(String::from),
    );
    if !remove {
        args.extend(["comment".to_owned(), "MyProjector WiFi".to_owned()]);
    }
    Some(args)
}

#[cfg(any(target_os = "linux", test))]
fn shared_rule(pc: Ipv4Addr, interface: &str, remove: bool) -> Option<Vec<String>> {
    let [10, 42, subnet, 1] = pc.octets() else {
        return None;
    };
    if interface.is_empty()
        || interface.starts_with('-')
        || !interface
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
    {
        return None;
    }
    let mut args = vec![];
    if remove {
        args.push("delete".to_string());
    }
    let src = format!("10.42.{subnet}.0/24");
    let dst = pc.to_string();
    let port = super::REMOTE_PORT.to_string();
    args.extend(
        [
            "allow", "in", "on", interface, "proto", "tcp", "from", &src, "to", &dst, "port", &port,
        ]
        .into_iter()
        .map(String::from),
    );
    if !remove {
        args.extend(["comment".to_string(), "MyProjector Hotspot".to_string()]);
    }
    Some(args)
}

#[cfg(target_os = "linux")]
fn configure(pc: String, phone: String, remove: bool, shared: bool) -> Result<(), String> {
    use std::{path::Path, process::Command};
    let pc = pc
        .parse::<Ipv4Addr>()
        .map_err(|_| "Adresse du PC invalide")?;
    let args = if shared {
        let device =
            super::hotspot::shared_interface(pc).ok_or("Partage MyProjector absent ou modifié.")?;
        shared_rule(pc, &device, remove).ok_or("Réseau de partage invalide.")?
    } else {
        let phone = phone
            .trim()
            .parse::<Ipv4Addr>()
            .map_err(|_| "Adresse du téléphone invalide")?;
        if_addrs::get_if_addrs().map_err(|e| e.to_string())?.into_iter().find_map(|iface| {
        match iface.addr {
            if_addrs::IfAddr::V4(addr) if addr.ip == pc => rule(pc, addr.netmask, &iface.name, phone, remove),
            _ => None,
        }
    }).ok_or("Vérifiez les deux adresses. Le téléphone doit être sur le même réseau privé que le PC.")?
    };
    let ufw = "/usr/sbin/ufw";
    if !Path::new(ufw).is_file() {
        return Err("UFW absent. Consultez les réglages du pare-feu de ce PC.".into());
    }
    // Aucun shell, aucun mot de passe lu par MyProjector.
    let result = Command::new("/usr/bin/pkexec")
        .arg("--disable-internal-agent")
        .env_remove("LD_LIBRARY_PATH")
        .env_remove("LD_PRELOAD")
        .arg(ufw)
        .args(args)
        .status()
        .map_err(|_| "Impossible d’ouvrir la confirmation graphique de Linux. Utilisez la configuration du pare-feu.")?;
    if !result.success() {
        return Err(
            "Autorisation annulée ou refusée par Linux. Vérifiez UFW et les droits administrateur."
                .into(),
        );
    }
    Ok(())
}

#[tauri::command]
pub async fn phone_firewall(
    window: tauri::Window,
    pc: String,
    phone: String,
    remove: bool,
    shared: Option<bool>,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Action réservée à la régie".into());
    }
    #[cfg(target_os = "linux")]
    {
        tauri::async_runtime::spawn_blocking(move || {
            configure(pc, phone, remove, shared.unwrap_or(false))
        })
        .await
        .map_err(|e| e.to_string())?
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (pc, phone, remove);
        Err("Réservé à Linux".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn temporary_access_point_only() {
        let make = |ip: &str, dev, remove| shared_rule(ip.parse().unwrap(), dev, remove);
        assert!(make("192.168.0.1", "wifi0", false).is_none());
        assert!(make("10.42.0.2", "wifi0", false).is_none());
        assert!(make("10.42.0.1", "--help", false).is_none());
        assert_eq!(make("10.42.3.1","wifi0",false).unwrap().join(" "),"allow in on wifi0 proto tcp from 10.42.3.0/24 to 10.42.3.1 port 11224 comment MyProjector Hotspot");
        assert_eq!(
            make("10.42.3.1", "wifi0", true).unwrap().join(" "),
            "delete allow in on wifi0 proto tcp from 10.42.3.0/24 to 10.42.3.1 port 11224"
        );
    }
    #[test]
    fn single_local_client() {
        let make = |ip: &str, remove| {
            rule(
                Ipv4Addr::new(192, 168, 0, 104),
                Ipv4Addr::new(255, 255, 255, 0),
                "wlp1s0",
                ip.parse().unwrap(),
                remove,
            )
        };
        for ip in [
            "192.168.1.5",
            "192.168.0.104",
            "192.168.0.0",
            "192.168.0.255",
            "8.8.8.8",
        ] {
            assert!(make(ip, false).is_none());
        }
        let add = make("192.168.0.101", false).unwrap();
        assert_eq!(
            add[..12].join(" "),
            "allow in on wlp1s0 proto tcp from 192.168.0.101 to 192.168.0.104 port 11224"
        );
        let del = make("192.168.0.101", true).unwrap();
        assert_eq!(del[0], "delete");
        assert_eq!(del[1..], add[..12]);
    }
}
