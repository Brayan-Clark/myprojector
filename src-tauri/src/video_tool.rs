// Installation privée. Aucune URL ni aucun chemin exécutable ne vient de la WebView.
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{fs, io::Write, path::PathBuf, time::Duration};
use tauri::Manager;

const LIMIT: u64 = 100 * 1024 * 1024;
const API: &str = "https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest";
static INSTALL: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

fn asset_name() -> Result<&'static str, String> {
    match (std::env::consts::OS, std::env::consts::ARCH) {
        ("linux", "x86_64") => Ok("yt-dlp_linux"),
        ("linux", "aarch64") => Ok("yt-dlp_linux_aarch64"),
        ("windows", "x86_64") => Ok("yt-dlp.exe"),
        ("windows", "aarch64") => Ok("yt-dlp_arm64.exe"),
        ("macos", "x86_64" | "aarch64") => Ok("yt-dlp_macos"),
        _ => Err("Aucun binaire yt-dlp compatible avec ce poste.".into()),
    }
}

fn dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("tools")
        .join("youtube"))
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Version {
    version: String,
    size: u64,
    hash: String,
}

impl Version {
    fn validate(&self) -> Result<(), String> {
        let date = self.version.split('.').map(str::len).collect::<Vec<_>>();
        if date != [4, 2, 2]
            || !self
                .version
                .bytes()
                .all(|c| c == b'.' || c.is_ascii_digit())
            || !(1..=LIMIT).contains(&self.size)
            || self.hash.len() != 64
            || !self.hash.bytes().all(|c| c.is_ascii_hexdigit())
        {
            return Err("Métadonnées yt-dlp invalides.".into());
        }
        Ok(())
    }

    fn path(&self, app: &tauri::AppHandle) -> Result<PathBuf, String> {
        self.validate()?;
        Ok(dir(app)?.join(format!(
            "yt-dlp-{}{}",
            self.version,
            std::env::consts::EXE_SUFFIX
        )))
    }
}

fn installed(app: &tauri::AppHandle) -> Option<Version> {
    let meta = fs::read(dir(app).ok()?.join("installed.meta")).ok()?;
    let v: Version = serde_json::from_slice(&meta).ok()?;
    let info = v.path(app).ok()?.symlink_metadata().ok()?;
    (info.is_file() && info.len() == v.size).then_some(v)
}

pub async fn executable(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let v = installed(app).ok_or("Installez yt-dlp depuis le panneau YouTube.")?;
    let path = v.path(app)?;
    // Vérifier aussi les fichiers déjà sur disque avant leur exécution.
    tokio::task::spawn_blocking(move || {
        let mut file = fs::File::open(&path).map_err(|e| e.to_string())?;
        let mut hash = Sha256::new();
        std::io::copy(&mut file, &mut hash).map_err(|e| e.to_string())?;
        if format!("{:x}", hash.finalize()) != v.hash {
            return Err(
                "Fichier yt-dlp modifié. Réinstallez-le depuis le panneau YouTube.".to_string(),
            );
        }
        Ok(path)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    assets: Vec<Asset>,
}
#[derive(Deserialize)]
struct Asset {
    name: String,
    size: u64,
    digest: Option<String>,
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("MyProjector")
        .https_only(true)
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(300))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() < 4
                && attempt.url().scheme() == "https"
                && matches!(
                    attempt.url().host_str(),
                    Some(
                        "github.com"
                            | "release-assets.githubusercontent.com"
                            | "objects.githubusercontent.com"
                    )
                )
            {
                attempt.follow()
            } else {
                attempt.error("Redirection refusée")
            }
        }))
        .build()
        .map_err(|e| e.to_string())
}

async fn latest(client: &reqwest::Client) -> Result<Version, String> {
    let release: Release = client
        .get(API)
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .and_then(|res| res.error_for_status())
        .map_err(|e| format!("Catalogue GitHub indisponible. {e}"))?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    let name = asset_name()?;
    let asset = release
        .assets
        .into_iter()
        .find(|a| a.name == name)
        .ok_or("Version indisponible sur ce système.")?;
    let hash = asset
        .digest
        .as_deref()
        .and_then(|d| d.strip_prefix("sha256:"))
        .ok_or("Empreinte SHA-256 absente.")?;
    let v = Version {
        version: release.tag_name,
        hash: hash.into(),
        size: asset.size,
    };
    v.validate()?;
    Ok(v)
}

#[tauri::command]
pub async fn video_tool_status(
    app: tauri::AppHandle,
    online: bool,
) -> Result<Option<Version>, String> {
    if online {
        Ok(Some(latest(&client()?).await?))
    } else {
        Ok(installed(&app))
    }
}

#[tauri::command]
pub async fn install_video_tool(
    app: tauri::AppHandle,
    progress: tauri::ipc::Channel<u32>,
) -> Result<Version, String> {
    let _guard = INSTALL
        .try_lock()
        .map_err(|_| "Installation déjà en cours.")?;
    let client = client()?;
    let v = latest(&client).await?;
    let previous = installed(&app);
    if previous.as_ref().is_some_and(|p| p.version > v.version) {
        return Err("Retour à une ancienne version refusé.".into());
    }
    let folder = dir(&app)?;
    fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    let dest = v.path(&app)?;
    let url = format!(
        "https://github.com/yt-dlp/yt-dlp/releases/download/{}/{}",
        v.version,
        asset_name()?
    );
    let mut response = client
        .get(url)
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| format!("Téléchargement impossible. {}", e.without_url()))?;
    let mut file = tempfile::NamedTempFile::new_in(&folder).map_err(|e| e.to_string())?;
    let mut count = 0u64;
    let mut percent = 0;
    let mut hash = Sha256::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "Transfert interrompu.")?
    {
        count += chunk.len() as u64;
        if count > v.size {
            return Err("Fichier plus grand que prévu.".into());
        }
        hash.update(&chunk);
        file.write_all(&chunk).map_err(|e| e.to_string())?;
        let next = (count * 100 / v.size) as u32;
        if next != percent {
            percent = next;
            let _ = progress.send(percent);
        }
    }
    if count != v.size || format!("{:x}", hash.finalize()) != v.hash {
        return Err("Taille ou empreinte SHA-256 incorrecte. Installation annulée.".into());
    }
    file.as_file().sync_all().map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        file.as_file()
            .set_permissions(fs::Permissions::from_mode(0o700))
            .map_err(|e| e.to_string())?;
    }
    let mut meta = tempfile::NamedTempFile::new_in(&folder).map_err(|e| e.to_string())?;
    serde_json::to_writer(&mut meta, &v).map_err(|e| e.to_string())?;
    meta.as_file().sync_all().map_err(|e| e.to_string())?;
    file.persist(&dest).map_err(|e| e.to_string())?;
    meta.persist(folder.join("installed.meta"))
        .map_err(|e| e.to_string())?;
    if let Some(old) = previous {
        if old.version != v.version {
            let _ = fs::remove_file(old.path(&app)?);
        }
    }
    Ok(v)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn metadata_bounds() {
        let mut v = Version {
            version: "2026.12.12".into(),
            hash: "a".repeat(64),
            size: 42,
        };
        assert!(v.validate().is_ok());
        v.size = LIMIT + 1;
        assert!(v.validate().is_err());
        v.size = 42;
        v.version = "../tool".into();
        assert!(v.validate().is_err());
    }
}
