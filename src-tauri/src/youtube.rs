use std::{
    fs,
    path::{Path, PathBuf},
    time::Duration,
};
use tauri_plugin_dialog::DialogExt;
use tokio::process::Command;

fn valid_id(id: &str) -> bool {
    id.len() == 11
        && id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_'))
}

// La page locale fournit au lecteur un référent HTTP même dans une WebView tauri://.
pub fn player(id: String) -> String {
    if !valid_id(&id) {
        return "Identifiant YouTube invalide".into();
    }
    include_str!("youtube.html").replace("VIDEO_ID", &id)
}

async fn tool(app: &tauri::AppHandle) -> Result<Command, String> {
    let mut cmd = Command::new(super::video_tool::executable(app).await?);
    cmd.kill_on_drop(true).args([
        "--ignore-config",
        "--no-plugin-dirs",
        "--no-cache-dir",
        "--no-playlist",
        "--no-progress",
        "--socket-timeout",
        "12",
        "--retries",
        "2",
        "--extractor-retries",
        "1",
    ]);
    #[cfg(windows)]
    cmd.creation_flags(0x08000000);
    Ok(cmd)
}

async fn run(mut cmd: Command, seconds: u64) -> Result<Vec<u8>, String> {
    let out = tokio::time::timeout(Duration::from_secs(seconds), cmd.output())
        .await
        .map_err(|_| "Délai dépassé. Vérifiez la connexion.")?
        .map_err(|_| {
            "Impossible de lancer yt-dlp. Réinstallez la version portable dans MyProjector."
        })?;
    if !out.status.success() {
        let detail = String::from_utf8_lossy(&out.stderr);
        return Err(format!(
            "Vérifiez la connexion, les droits d’accès et la version de yt-dlp. {}",
            detail
                .lines()
                .last()
                .unwrap_or("")
                .chars()
                .take(250)
                .collect::<String>()
        ));
    }
    Ok(out.stdout)
}

#[tauri::command]
pub async fn search_youtube(
    app: tauri::AppHandle,
    query: String,
) -> Result<Vec<serde_json::Value>, String> {
    let query = query.trim();
    if query.is_empty() || query.len() > 300 {
        return Err("Saisissez quelques mots-clés.".into());
    }
    let mut cmd = tool(&app).await?;
    cmd.args([
        "--flat-playlist",
        "--dump-json",
        "--",
        &format!("ytsearch8:{query}"),
    ]);
    let bytes = run(cmd, 40).await?;
    Ok(bytes
        .split(|b| *b == b'\n')
        .filter_map(|line| {
            let row: serde_json::Value = serde_json::from_slice(line).ok()?;
            let id = row["id"].as_str()?;
            valid_id(id).then(|| {
                serde_json::json!({"id":id, "title":row["title"].as_str().unwrap_or(id),
            "channel":row["channel"].as_str().unwrap_or("")})
            })
        })
        .collect())
}

static CANCEL: tokio::sync::Notify = tokio::sync::Notify::const_new();

#[tauri::command]
pub fn cancel_youtube() {
    CANCEL.notify_waiters();
}

#[tauri::command]
pub async fn download_youtube(app: tauri::AppHandle, id: String) -> Result<String, String> {
    static SLOT: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
    let _lock = SLOT
        .try_lock()
        .map_err(|_| "Un téléchargement est déjà en cours.")?;
    if !valid_id(&id) {
        return Err("Identifiant YouTube invalide.".into());
    }
    let cancel = CANCEL.notified();
    let root = super::get_data_root(&app)?;
    let temp = tempfile::tempdir_in(&root).map_err(|e| e.to_string())?;
    let mut cmd = tool(&app).await?;
    cmd.args(["--js-runtimes", "node"]);
    cmd.current_dir(temp.path()).args(["--max-filesize", "500M",
        "-f", "best[ext=mp4][vcodec^=avc][acodec^=mp4a][height<=720]/bestvideo[ext=mp4][vcodec^=avc][height<=720]+bestaudio[ext=m4a]",
        "--merge-output-format", "mp4", "-o", "video.%(ext)s", "--",
        &format!("https://www.youtube.com/watch?v={id}")]);
    tokio::select! {
        result = run(cmd, 900) => { result?; }
        _ = cancel => return Err("Téléchargement annulé.".into()),
    }
    let file = temp.path().join("video.mp4");
    let size = file.metadata().map(|m| m.len()).unwrap_or_default();
    if size == 0 || size > 500 * 1024 * 1024 {
        return Err("Vidéo indisponible ou supérieure à 500 Mo.".into());
    }
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
    let path = root
        .join("media")
        .join(format!("agenda-{:032x}.mp4", u128::from_le_bytes(bytes)));
    fs::rename(file, &path).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

// Les agendas importés sont des données externes. Ne jamais supprimer un
// chemin fourni arbitrairement, même s'il pointe dans la bibliothèque.
fn managed(root: &Path, path: &Path) -> bool {
    path.parent() == Some(root.join("media").as_path())
        && path
            .file_name()
            .and_then(|s| s.to_str())
            .and_then(|s| s.strip_prefix("agenda-"))
            .and_then(|s| s.strip_suffix(".mp4"))
            .is_some_and(|s| s.len() == 32 && s.bytes().all(|c| c.is_ascii_hexdigit()))
}

#[tauri::command]
pub async fn agenda_video(app: tauri::AppHandle, path: String, keep: bool) -> Result<bool, String> {
    let root = super::get_data_root(&app)?;
    let src = PathBuf::from(path);
    if !managed(&root, &src) || src.is_symlink() {
        return Err("Ce fichier n’est pas une vidéo temporaire.".into());
    }
    if keep {
        let Some(dest) = app
            .dialog()
            .file()
            .add_filter("Vidéo MP4", &["mp4"])
            .set_file_name("video.mp4")
            .blocking_save_file()
        else {
            return Ok(false);
        };
        let target = dest.into_path().map_err(|e| e.to_string())?;
        if target.extension().and_then(|e| e.to_str()) != Some("mp4") {
            return Err("Choisissez un fichier .mp4.".into());
        }
        let mut input = fs::File::open(&src).map_err(|e| e.to_string())?;
        let mut output = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&target)
            .map_err(|e| format!("Choisissez un nouveau fichier. {e}"))?;
        if let Err(e) = std::io::copy(&mut input, &mut output).and_then(|_| output.sync_all()) {
            drop(output);
            let _ = fs::remove_file(target);
            return Err(e.to_string());
        }
    } else if let Err(e) = fs::remove_file(src) {
        if e.kind() != std::io::ErrorKind::NotFound {
            return Err(e.to_string());
        }
    }
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn boundaries() {
        let root = Path::new("app");
        let file = "agenda-0123456789abcdef0123456789abcdef.mp4";
        assert!(managed(root, &root.join("media").join(file)));
        assert!(!managed(root, &root.join("media/normal.mp4")));
        assert!(!managed(root, &root.join("media/../").join(file)));
        assert!(valid_id("abc_12-3456"));
        assert!(!valid_id("abc<12-3456"));
    }
}
