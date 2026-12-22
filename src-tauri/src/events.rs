use crate::{get_data_root, list_media_files};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs,
    io::{Read, Write},
    time::Duration,
};

fn adventech() -> Result<&'static reqwest::Client, String> {
    static CLIENT: std::sync::OnceLock<Result<reqwest::Client, String>> =
        std::sync::OnceLock::new();
    CLIENT
        .get_or_init(|| {
            let builder = reqwest::Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .connect_timeout(Duration::from_secs(12));
            // Les chemins OpenSSL de l’AppImage ne sont pas toujours ceux de l’hôte.
            #[cfg(target_os = "linux")]
            let builder = if std::env::var_os("APPIMAGE").is_some() {
                let roots = [
                    "/etc/ssl/certs/ca-certificates.crt",
                    "/etc/pki/tls/certs/ca-bundle.crt",
                    "/etc/ssl/cert.pem",
                ]
                .iter()
                .find_map(|path| reqwest::Certificate::from_pem_bundle(&fs::read(path).ok()?).ok());
                builder
                    .tls_backend_native()
                    .tls_certs_merge(roots.into_iter().flatten())
            } else {
                builder
            };
            builder.build().map_err(|e| e.to_string())
        })
        .as_ref()
        .map_err(Clone::clone)
}

fn valid_header(ext: &str, h: &[u8]) -> bool {
    match ext {
        "pdf" => h.starts_with(b"%PDF-"),
        "mp3" => h.starts_with(b"ID3") || h.len() >= 2 && h[0] == 0xff && h[1] & 0xe0 == 0xe0,
        "mp4" => h.get(4..8) == Some(b"ftyp"),
        _ => false,
    }
}
fn media_url(url: &str) -> Result<reqwest::Url, String> {
    let u = reqwest::Url::parse(url).map_err(|e| e.to_string())?;
    if u.scheme() != "https"
        || u.port().is_some()
        || !u.username().is_empty()
        || u.password().is_some()
        || !matches!(
            u.host_str(),
            Some(
                "sabbath-school-pdf.adventech.io"
                    | "sabbath-school-resources-assets.adventech.io"
                    | "sabbath-school-media.adventech.io"
            )
        )
        || ![".mp4", ".mp3", ".pdf"]
            .iter()
            .any(|ext| u.path().ends_with(ext))
    {
        return Err("Fichier Adventech non reconnu".into());
    }
    Ok(u)
}

#[tauri::command]
pub async fn mission_video(app_handle: tauri::AppHandle, url: String) -> Result<String, String> {
    let u = media_url(&url)?;
    let ext = u.path().rsplit('.').next().unwrap().to_owned();
    let folder = get_data_root(&app_handle)?.join("media");
    let out = folder.join(format!(
        "adventech-{:x}.{ext}",
        Sha256::digest(url.as_bytes())
    ));
    if out.is_file() && !out.is_symlink() && crate::file_size(&out) > 0 {
        return Ok(out.to_string_lossy().into_owned());
    }
    let mut response = adventech()?
        .get(u)
        .timeout(Duration::from_secs(900))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    const LIMIT: u64 = 500 * 1024 * 1024;
    // content_length() est la taille restante, qui diminue pendant la lecture.
    let expected = response.content_length();
    if response.status() != reqwest::StatusCode::OK || expected.unwrap_or(0) > LIMIT {
        return Err(format!(
            "Fichier indisponible ou supérieur à 500 Mo ({})",
            response.status()
        ));
    }
    let mut file = tempfile::Builder::new()
        .prefix("mission-")
        .suffix(".part")
        .tempfile_in(&folder)
        .map_err(|e| format!("Création du fichier impossible : {e}"))?;
    let mut report = std::time::Instant::now();
    use tauri::Emitter;
    let mut n = 0;
    let mut header = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        n += chunk.len() as u64;
        if n > LIMIT {
            return Err("Fichier supérieur à 500 Mo".into());
        }
        header.extend(chunk.iter().take(8 - header.len()).copied());
        if header.len() == 8 && !valid_header(&ext, &header) {
            return Err("Le fichier ne correspond pas au format attendu".into());
        }
        file.write_all(&chunk).map_err(|e| e.to_string())?;
        if report.elapsed() >= Duration::from_millis(450) {
            let _ = app_handle.emit_to("main", "mission_progress", (&url, n, expected));
            report = std::time::Instant::now();
        }
    }
    if n < 16 || expected.is_some_and(|len| len != n) {
        return Err("Fichier incomplet".into());
    }
    file.persist(&out).map_err(|e| e.error.to_string())?;
    Ok(out.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn duplicate_media(app_handle: tauri::AppHandle) -> Result<Vec<Vec<String>>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let files = list_media_files(app_handle)?;
        let mut sizes = HashMap::new();
        for f in &files {
            *sizes.entry(f.size).or_insert(0) += 1;
        }
        let mut groups = HashMap::<_, Vec<String>>::new();
        let mut buffer = vec![0; 65536];
        for f in files {
            if f.size == 0 || sizes[&f.size] < 2 || f.filename.ends_with(".part") {
                continue;
            }
            let mut hash = Sha256::new();
            let mut file = fs::File::open(&f.path).map_err(|e| e.to_string())?;
            loop {
                let n = file.read(&mut buffer).map_err(|e| e.to_string())?;
                if n == 0 {
                    break;
                }
                hash.update(&buffer[..n]);
            }
            groups.entry(hash.finalize()).or_default().push(f.path);
        }
        Ok(groups.into_values().filter(|g| g.len() > 1).collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn save_poster(
    app_handle: tauri::AppHandle,
    bytes: Vec<u8>,
    path: Option<String>,
) -> Result<String, String> {
    if bytes.len() > 12 * 1024 * 1024 || !bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err("Image PNG invalide".into());
    }
    let local = path.is_none();
    let out = match path {
        Some(p) if p.to_lowercase().ends_with(".png") => std::path::PathBuf::from(p),
        Some(_) => return Err("Extension PNG attendue".into()),
        None => get_data_root(&app_handle)?
            .join("media")
            .join(format!("annonce-{:x}.png", Sha256::digest(&bytes))),
    };
    if !(local && out.is_file() && !out.is_symlink()) {
        let mut file = fs::File::create_new(&out)
            .map_err(|e| format!("Choisissez un nouveau fichier. {e}"))?;
        if let Err(e) = file.write_all(&bytes) {
            drop(file);
            let _ = fs::remove_file(&out);
            return Err(e.to_string());
        }
    }
    Ok(out.to_string_lossy().into_owned())
}

#[test]
fn video_hosts() {
    assert!(media_url("https://sabbath-school-media.adventech.io/video/test.mp4").is_ok());
    assert!(media_url("https://example.org/video/test.mp4").is_err());
}

/// Certaines publications refusent les requêtes depuis l'origine locale de la WebView.
#[tauri::command]
pub async fn adventech_catalog(path: String) -> Result<String, String> {
    if path.len() > 500
        || !path.ends_with(".json")
        || !path
            .trim_end_matches(".json")
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"/-_".contains(&b))
        || !matches!(path.split('/').nth(1), Some("explore" | "ss"))
    {
        return Err("Catalogue inconnu".into());
    }
    let mut response = adventech()?
        .get(format!("https://sabbath-school.adventech.io/api/v3/{path}"))
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?;
    let mut buf = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        if buf.len() + chunk.len() > 8 * 1024 * 1024 {
            return Err("Catalogue trop volumineux".into());
        }
        buf.extend_from_slice(&chunk);
    }
    String::from_utf8(buf).map_err(|e| e.to_string())
}

fn archive(
    root: &std::path::Path,
    destination: &std::path::Path,
    profile: &str,
) -> Result<(), Box<dyn std::error::Error>> {
    use zip::{write::SimpleFileOptions, ZipWriter};
    if destination.extension().and_then(|v| v.to_str()) != Some("zip")
        || destination
            .parent()
            .ok_or("Destination invalide")?
            .canonicalize()?
            .starts_with(root.canonicalize()?)
    {
        return Err("Choisissez un nouveau fichier ZIP en dehors du dossier de données".into());
    }
    let file = fs::File::create_new(destination)?;
    let result = (|| -> Result<(), Box<dyn std::error::Error>> {
        let mut zip = ZipWriter::new(file);
        let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
        zip.start_file("profil.json", opts)?;
        zip.write_all(profile.as_bytes())?;
        let mut folders = vec![
            root.join("data"),
            root.join("media"),
            root.join("backgrounds"),
        ];
        while let Some(folder) = folders.pop() {
            if folder.is_symlink() || !folder.exists() {
                continue;
            }
            for entry in fs::read_dir(folder)? {
                let entry = entry?;
                let path = entry.path();
                let kind = entry.file_type()?;
                if kind.is_dir() {
                    folders.push(path);
                    continue;
                }
                if !kind.is_file() || path.extension().is_some_and(|ext| ext == "part") {
                    continue;
                }
                let key = path
                    .strip_prefix(root)?
                    .to_str()
                    .ok_or("Nom de fichier illisible")?
                    .replace('\\', "/");
                if key
                    .split('/')
                    .any(|s| s.is_empty() || s == ".." || s.contains(':'))
                {
                    return Err("Chemin invalide".into());
                }
                zip.start_file(key, opts.large_file(true))?;
                std::io::copy(&mut fs::File::open(path)?, &mut zip)?;
            }
        }
        zip.finish()?.sync_all()?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(destination);
    }
    result
}

#[tauri::command]
pub async fn backup_library(
    app_handle: tauri::AppHandle,
    path: String,
    profile: String,
) -> Result<(), String> {
    let root = get_data_root(&app_handle)?;
    tauri::async_runtime::spawn_blocking(move || {
        archive(&root, std::path::Path::new(&path), &profile).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[test]
fn archive_ignores_partial_downloads() {
    let root = std::env::temp_dir().join(format!("mp-copy-{}", getrandom::u64().unwrap()));
    let dest = root.with_extension("zip");
    fs::create_dir_all(root.join("media")).unwrap();
    fs::write(root.join("media/test.mp4"), "ok").unwrap();
    fs::write(root.join("media/test.part"), "part").unwrap();
    archive(&root, &dest, "{}").unwrap();
    let zip = zip::ZipArchive::new(fs::File::open(&dest).unwrap()).unwrap();
    assert_eq!(zip.len(), 2);
    assert!(zip.file_names().flatten().any(|s| s == "media/test.mp4"));
    drop(zip);
    fs::remove_file(dest).unwrap();
    fs::remove_dir_all(root).unwrap();
}

#[tauri::command]
pub async fn daily_verse(
    app_handle: tauri::AppHandle,
    db_name: String,
    day: u32,
) -> Result<(String, String), String> {
    crate::safe_component(&db_name)?;
    let path = get_data_root(&app_handle)?.join("data/bible").join(db_name);
    tauri::async_runtime::spawn_blocking(move||{
  let db=rusqlite::Connection::open_with_flags(path,rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|e|e.to_string())?;
  let total:u32=db.query_row("SELECT COUNT(*) FROM verses",[],|row|row.get(0)).map_err(|e|e.to_string())?;
  if total==0{return Err("Bible vide".into())}
  let offset=day.wrapping_mul(137)%total;
  db.query_row("SELECT b.long_name || ' ' || v.chapter || ':' || v.verse, v.text FROM verses v JOIN books b ON v.book_number=b.book_number ORDER BY v.book_number,v.chapter,v.verse LIMIT 1 OFFSET ?1",[offset],|row|Ok((row.get(0)?,row.get(1)?))).map_err(|e|e.to_string())
 }).await.map_err(|e|e.to_string())?
}
