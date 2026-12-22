use crate::get_data_root;
use serde_json::Value;
use std::{
    collections::HashMap,
    fs::{self, File},
    io::{self, Read, Write},
    path::{Path, PathBuf},
};
use zip::{write::SimpleFileOptions, ZipArchive, ZipWriter};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
const MAX_JSON: u64 = 16 << 20;
const MAX_MEDIA: u64 = 8 << 30;

fn extension(path: &Path) -> Result<String> {
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    match ext.as_str() {
        "jpg" | "jpeg" | "png" | "webp" | "gif" | "bmp" | "avif" | "mp4" | "webm" | "mkv"
        | "mov" | "avi" | "m4v" | "mp3" | "wav" | "ogg" | "m4a" | "flac" | "aac" | "pdf" => Ok(ext),
        _ => Err(format!("Format de média non pris en charge : {ext}").into()),
    }
}

// Les seuls chemins transportés sont des références aux médias du culte.
fn rewrite(doc: &mut Value, mut map: impl FnMut(&str) -> Result<String>) -> Result<()> {
    if doc["kind"] != "myprojector.service" || doc["version"] != 1 {
        return Err("Format de culte inconnu".into());
    }
    let mut replace = |field: &mut Value| -> Result<()> {
        *field = Value::String(map(field.as_str().ok_or("Chemin manquant")?)?);
        Ok(())
    };
    for item in doc["items"].as_array_mut().ok_or("Agenda manquant")? {
        if matches!(
            item["type"].as_str(),
            Some("image" | "audio" | "video" | "document")
        ) {
            replace(&mut item["lyrics"])?;
        }
        if let Some(audio) = item.get_mut("portableAudio") {
            replace(audio)?;
        }
        if let Some(bg) = item
            .get_mut("portableTheme")
            .and_then(|t| t.get_mut("bgImage"))
        {
            // Ces références existent dans le paquet de l’application sur
            // les deux postes et ne désignent pas des fichiers personnels.
            if !matches!(bg.as_str(), None | Some("" | "/backgrounds/tree.png" |
                "/backgrounds/sunset.jpg" | "/backgrounds/sunset.png")) {
                replace(bg)?;
            }
        }
        if let Some(videos) = item.get_mut("slideVideos").and_then(Value::as_array_mut) {
            for video in videos {
                replace(&mut video["path"])?;
            }
        }
    }
    Ok(())
}

fn pack(root: &Path, target: &Path, content: &str) -> Result<()> {
    let mut doc: Value = serde_json::from_str(content)?;
    let mut files = HashMap::new();
    let mut size = 0;
    let media = root.join("media").canonicalize()?;
    let data = root.join("data").canonicalize()?;
    let backgrounds = root.join("backgrounds").canonicalize()?;
    rewrite(&mut doc, |name| {
        let path = if name.starts_with("/media/")
            || name.starts_with("media/")
            || name.starts_with("/backgrounds/")
        {
            root.join(name.trim_start_matches('/'))
        } else {
            PathBuf::from(name)
        }
        .canonicalize()?;
        if !(path.starts_with(&media) || path.starts_with(&data) || path.starts_with(&backgrounds))
            || !path.is_file()
        {
            return Err("Média en dehors de la bibliothèque".into());
        }
        let key = format!("media/{}.{}", files.len(), extension(&path)?);
        if !files.contains_key(&path) {
            let bytes = path.metadata()?.len();
            if bytes == 0 || bytes > MAX_MEDIA - size || files.len() >= 2000 {
                return Err("Média vide ou culte trop volumineux".into());
            }
            size += bytes;
        }
        Ok(files.entry(path).or_insert(key).clone())
    })?;
    let json = serde_json::to_vec(&doc)?;
    if json.len() as u64 > MAX_JSON {
        return Err("Agenda trop volumineux".into());
    }
    let temp = target.with_extension(format!(
        "{}.part",
        getrandom::u64().map_err(|e| e.to_string())?
    ));
    let file = File::create_new(&temp)?;
    let result = (|| -> Result<()> {
        let mut zip = ZipWriter::new(file);
        let options =
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
        zip.start_file("culte.json", options)?;
        zip.write_all(&json)?;
        for (path, name) in files {
            zip.start_file(name, options.large_file(true))?;
            io::copy(&mut File::open(path)?, &mut zip)?;
        }
        zip.finish()?.sync_all()?;
        fs::rename(&temp, target)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(temp);
    }
    result
}

fn unpack(root: &Path, source: &Path) -> Result<String> {
    let mut zip = ZipArchive::new(File::open(source)?)?;
    if zip.len() > 2001 {
        return Err("Trop de fichiers".into());
    }
    let mut json = String::new();
    zip.by_name("culte.json")?
        .take(MAX_JSON + 1)
        .read_to_string(&mut json)?;
    if json.len() as u64 > MAX_JSON {
        return Err("Agenda trop volumineux".into());
    }
    let mut doc: Value = serde_json::from_str(&json)?;
    let dir = root.join("media").join(format!(
        "culte-{:016x}",
        getrandom::u64().map_err(|e| e.to_string())?
    ));
    let mut paths = HashMap::<String, String>::new();
    let mut remaining = MAX_MEDIA;
    fs::create_dir(&dir)?;
    let result = rewrite(&mut doc, |name| {
        if let Some(path) = paths.get(name) {
            return Ok(path.clone());
        }
        let ext = extension(Path::new(name))?;
        let id: usize = name
            .strip_prefix("media/")
            .and_then(|s| s.split_once('.'))
            .ok_or("Média invalide")?
            .0
            .parse()?;
        if id >= 2000 || name != format!("media/{id}.{ext}") {
            return Err("Média invalide".into());
        }
        let entry = zip.by_name(name)?;
        let size = entry.size();
        if size == 0 || size > remaining {
            return Err("Taille de média invalide".into());
        }
        // Aucun nom provenant du ZIP ne sert de chemin de destination.
        let path = dir.join(format!("{id}.{ext}"));
        if io::copy(&mut entry.take(size + 1), &mut File::create_new(&path)?)? != size {
            return Err("Média incomplet".into());
        }
        remaining -= size;
        let path = path.to_string_lossy().to_string();
        paths.insert(name.into(), path.clone());
        Ok(path)
    });
    if result.is_err() || paths.is_empty() {
        let _ = fs::remove_dir_all(&dir);
    }
    result?;
    Ok(serde_json::to_string(&doc)?)
}

fn check(path: &str) -> std::result::Result<(), String> {
    if !path.to_ascii_lowercase().ends_with(".myprojector") {
        return Err("Extension .myprojector requise".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn export_service(
    app_handle: tauri::AppHandle,
    path: String,
    content: String,
) -> std::result::Result<(), String> {
    check(&path)?;
    let root = get_data_root(&app_handle)?;
    tauri::async_runtime::spawn_blocking(move || {
        pack(&root, Path::new(&path), &content).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn import_service(
    app_handle: tauri::AppHandle,
    path: String,
) -> std::result::Result<String, String> {
    check(&path)?;
    let root = get_data_root(&app_handle)?;
    tauri::async_runtime::spawn_blocking(move || {
        unpack(&root, Path::new(&path)).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[test]
fn portable_roundtrip() {
    let root = std::env::temp_dir().join(format!("mp-{}", getrandom::u64().unwrap()));
    fs::create_dir_all(root.join("media")).unwrap();
    fs::create_dir(root.join("data")).unwrap();
    fs::create_dir(root.join("backgrounds")).unwrap();
    let song = root.join("media/music.mp3");
    fs::write(&song, b"audio").unwrap();
    let target = root.join("test.myprojector");
    let doc = serde_json::json!({"kind":"myprojector.service","version":1,"items":[{"type":"audio","lyrics":song},{"type":"text","lyrics":"abc","portableTheme":{"bgImage":"/backgrounds/tree.png"}}]});
    pack(&root, &target, &doc.to_string()).unwrap();
    fs::remove_file(song).unwrap();
    let result: Value = serde_json::from_str(&unpack(&root, &target).unwrap()).unwrap();
    assert_eq!(
        fs::read(result["items"][0]["lyrics"].as_str().unwrap()).unwrap(),
        b"audio"
    );
    assert_eq!(result["items"][1]["lyrics"], "abc");
    assert_eq!(result["items"][1]["portableTheme"]["bgImage"], "/backgrounds/tree.png");
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn portable_rejects_invalid_references() {
    let root = std::env::temp_dir().join(format!("mp-{}", getrandom::u64().unwrap()));
    fs::create_dir_all(root.join("media")).unwrap();
    let target = root.join("test.myprojector");
    let mut zip = ZipWriter::new(File::create_new(&target).unwrap());
    zip.start_file("culte.json", SimpleFileOptions::default())
        .unwrap();
    let doc = serde_json::json!({"kind":"myprojector.service","version":1,"items":[{"type":"image","lyrics":"../photo.png"}]});
    zip.write_all(doc.to_string().as_bytes()).unwrap();
    zip.finish().unwrap();
    assert!(unpack(&root, &target).is_err());
    assert_eq!(fs::read_dir(root.join("media")).unwrap().count(), 0);
    fs::remove_dir_all(root).unwrap();
}
