use std::{
    collections::BTreeMap,
    sync::{Mutex, OnceLock},
};
use tokio_rustls::{
    rustls::{
        pki_types::{pem::PemObject, CertificateDer, PrivateKeyDer},
        ServerConfig,
    },
    TlsAcceptor,
};

pub fn tls() -> Result<Option<TlsAcceptor>, String> {
    let pair = (
        std::env::var_os("MYPROJECTOR_TLS_CERT"),
        std::env::var_os("MYPROJECTOR_TLS_KEY"),
    );
    let (cert, key) = match pair {
        (None, None) => return Ok(None),
        (Some(cert), Some(key)) => (cert, key),
        _ => return Err("Certificat et clé TLS requis".into()),
    };
    let certs = CertificateDer::pem_file_iter(cert)
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    let key = PrivateKeyDer::from_pem_file(key).map_err(|e| e.to_string())?;
    let config = ServerConfig::builder_with_provider(
        tokio_rustls::rustls::crypto::ring::default_provider().into(),
    )
    .with_safe_default_protocol_versions()
    .map_err(|e| e.to_string())?
    .with_no_client_auth()
    .with_single_cert(certs, key)
    .map_err(|e| e.to_string())?;
    Ok(Some(TlsAcceptor::from(std::sync::Arc::new(config))))
}

fn devices() -> &'static Mutex<BTreeMap<String, String>> {
    static DEVICES: OnceLock<Mutex<BTreeMap<String, String>>> = OnceLock::new();
    DEVICES.get_or_init(Default::default)
}
pub fn clear() {
    super::desk::clear();
    if let Ok(mut d) = devices().lock() {
        d.clear();
    }
}
pub fn list() -> BTreeMap<String, String> {
    devices()
        .lock()
        .map(|d| {
            d.iter()
                .map(|(k, v)| (k[..8].to_string(), v.clone()))
                .collect()
        })
        .unwrap_or_default()
}
pub fn role(token: &str) -> String {
    if token.len() != 32 || !token.bytes().all(|b| b.is_ascii_hexdigit()) {
        return String::new();
    }
    let Ok(mut d) = devices().lock() else {
        return String::new();
    };
    if let Some(role) = d.get(token) {
        return role.clone();
    }
    if d.len() >= 32 || d.keys().any(|k| k[..8] == token[..8]) {
        return String::new();
    }
    d.insert(token.into(), "pending".into());
    "pending".into()
}
#[tauri::command]
pub fn remote_role(id: String, role: String) -> Result<(), String> {
    if !matches!(role.as_str(), "operator" | "speaker" | "reader" | "blocked") {
        return Err("Rôle inconnu".into());
    }
    let mut d = devices().lock().map_err(|e| e.to_string())?;
    let (_, value) = d
        .iter_mut()
        .find(|(k, _)| k[..8] == id)
        .ok_or("Appareil absent")?;
    if *value != role {
        super::desk::forget(&id);
    }
    *value = role;
    Ok(())
}
pub fn allowed(role: &str, action: &str) -> bool {
    match action {
        "next" | "prev" => matches!(role, "speaker" | "operator"),
        "black" | "white" | "normal" | "hide" | "live" | "base" | "start" | "clock" | "ticker" => {
            role == "operator"
        }
        _ => {
            role == "operator"
                && action
                    .strip_prefix("item-")
                    .is_some_and(|s| s.parse::<u16>().is_ok())
        }
    }
}

#[test]
fn permissions() {
    assert!(!allowed("reader", "next"));
    assert!(allowed("speaker", "next"));
    assert!(!allowed("speaker", "live"));
    assert!(allowed("operator", "item-0"));
    assert!(!allowed("operator", "item-x"));
    assert!(!allowed("blocked", "start"));
}

#[test]
fn approval_and_revocation() {
    clear();
    let device = "a1234567a1234567a1234567a1234567";
    assert_eq!(role(device), "pending");
    assert_eq!(list().len(), 1);
    assert!(!allowed(&role(device), "next"));
    remote_role("a1234567".into(), "speaker".into()).unwrap();
    assert!(allowed(&role(device), "next"));
    remote_role("a1234567".into(), "blocked".into()).unwrap();
    assert!(!allowed(&role(device), "next"));
    clear();
    assert!(list().is_empty());
}
