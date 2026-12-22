// La configuration reste sur le PC. Un disque débranché ne doit pas provoquer
// la création d’un dossier vide au point de montage.
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;
const CONFIG: &str = "library-location.json";
const MARKER: &str = ".myprojector-library";

#[derive(serde::Serialize, serde::Deserialize)]
struct Location {
    path: PathBuf,
    token: String,
}
pub struct Storage {
    active: PathBuf,
    missing: bool,
    external: bool,
}
impl Storage {
    pub fn open(local: PathBuf) -> Self {
        let config = local.join(CONFIG);
        if let Ok(src) = fs::read(&config) {
            if let Ok(loc) = serde_json::from_slice::<Location>(&src) {
                if loc.path.is_absolute()
                    && !loc.path.is_symlink()
                    && fs::read_to_string(loc.path.join(MARKER)).ok().as_ref() == Some(&loc.token)
                    && ["media", "data", "backgrounds"].iter().all(|dir| {
                        let p = loc.path.join(dir);
                        p.is_dir() && !p.is_symlink()
                    })
                {
                    return Self {
                        active: loc.path,
                        missing: false,
                        external: true,
                    };
                }
            }
        }
        Self {
            missing: config.exists(),
            active: local,
            external: false,
        }
    }
    pub fn path(&self) -> Result<PathBuf, String> {
        if self.external && !self.active.join(MARKER).is_file() {
            return Err("Reconnectez le support de la bibliothèque.".into());
        }
        Ok(self.active.clone())
    }
}
#[tauri::command]
pub fn storage_location(app: tauri::AppHandle) -> serde_json::Value {
    let root = app.state::<Storage>();
    serde_json::json!({"missing":root.missing,"external":root.external,"path":root.active})
}
fn copy_library(source: &Path, base: &Path, token: String) -> Result<Location, String> {
    let base = base.canonicalize().map_err(|e| e.to_string())?;
    if base.starts_with(source.canonicalize().map_err(|e| e.to_string())?) {
        return Err("Choisissez un autre dossier que la bibliothèque actuelle.".into());
    }
    let dest = base.join(format!("MyProjector-{}", &token[..8]));
    fs::create_dir(&dest).map_err(|e| e.to_string())?;
    let result = (|| -> std::io::Result<()> {
        let mut folders = vec![
            PathBuf::from("data"),
            PathBuf::from("media"),
            PathBuf::from("backgrounds"),
        ];
        while let Some(rel) = folders.pop() {
            let dir = source.join(&rel);
            if dir.is_symlink() {
                return Err(std::io::Error::other("Lien symbolique non pris en charge"));
            }
            fs::create_dir(dest.join(&rel))?;
            for entry in fs::read_dir(dir)? {
                let entry = entry?;
                let kind = entry.file_type()?;
                let name = rel.join(entry.file_name());
                if name == Path::new("data/voices") || name.extension().is_some_and(|s| s == "part")
                {
                    continue;
                }
                if kind.is_dir() {
                    folders.push(name);
                    continue;
                }
                if !kind.is_file() {
                    return Err(std::io::Error::other("Fichier spécial non pris en charge"));
                }
                let before = entry.metadata()?;
                let mut from = fs::File::open(entry.path())?;
                let mut to = fs::File::create_new(dest.join(name))?;
                let n = std::io::copy(&mut from, &mut to)?;
                to.sync_all()?;
                let after = from.metadata()?;
                if n != before.len()
                    || n != after.len()
                    || n != to.metadata()?.len()
                    || after.modified()? != before.modified()?
                {
                    return Err(std::io::Error::other(
                        "Contenu modifié pendant le transfert",
                    ));
                }
            }
        }
        fs::File::create_new(dest.join(".initialized"))?;
        let mut marker = fs::File::create_new(dest.join(MARKER))?;
        marker.write_all(token.as_bytes())?;
        marker.sync_all()
    })();
    if let Err(e) = result {
        let _ = fs::remove_dir_all(&dest);
        return Err(e.to_string());
    }
    Ok(Location { path: dest, token })
}
#[tauri::command]
pub async fn copy_to_drive(app: tauri::AppHandle) -> Result<Option<PathBuf>, String> {
    let current = crate::get_data_root(&app)?;
    let config = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join(CONFIG);
    if config.exists() {
        return Err(
            "Une bibliothèque externe est déjà configurée. Revenez d’abord au stockage local."
                .into(),
        );
    }
    tauri::async_runtime::spawn_blocking(move || {
        let Some(folder) = app.dialog().file().blocking_pick_folder() else {
            return Ok(None);
        };
        let token = format!("{:016x}", getrandom::u64().map_err(|e| e.to_string())?);
        let location = copy_library(
            &current,
            &folder.into_path().map_err(|e| e.to_string())?,
            token,
        )?;
        let mut file = fs::File::create_new(&config).map_err(|e| e.to_string())?;
        serde_json::to_writer(&mut file, &location).map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
        Ok(Some(location.path))
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn use_local_storage(app: tauri::AppHandle) -> Result<(), String> {
    let path = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join(CONFIG);
    if path.exists() {
        fs::remove_file(path).map_err(|e| e.to_string())?
    }
    Ok(())
}

#[test]
fn switch_preserves_originals() {
    let base = std::env::temp_dir().join(format!("mp-drive-{}", getrandom::u64().unwrap()));
    let local = base.join("local");
    for d in ["data/voices", "media", "backgrounds"] {
        fs::create_dir_all(local.join(d)).unwrap()
    }
    fs::write(local.join("media/song.mp3"), b"123").unwrap();
    assert!(copy_library(&local, &local, "01234567".into()).is_err());
    let loc = copy_library(&local, &base, "01234567".into()).unwrap();
    fs::write(local.join(CONFIG), serde_json::to_vec(&loc).unwrap()).unwrap();
    assert!(Storage::open(local.clone()).external);
    assert!(!loc.path.join("data/voices").exists());
    assert_eq!(fs::read(loc.path.join("media/song.mp3")).unwrap(), b"123");
    fs::remove_file(loc.path.join(MARKER)).unwrap();
    assert!(Storage::open(local.clone()).missing);
    assert!(local.join("media/song.mp3").is_file());
    fs::remove_dir_all(base).unwrap()
}
