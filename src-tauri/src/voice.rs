//! Voix de lecture : MG-Voca (malgache, femme / homme), calculée sur CE poste.
//!
//! Le texte est préparé côté interface (`src/lib/tts/mgText.ts`, identique au
//! `mg_text.py` d'origine) ; ici, on ne fait que passer les jetons au modèle
//! ONNX et rendre les échantillons.
//!
//! ⚠ Pourquoi ONNX Runtime est chargé DYNAMIQUEMENT, depuis la version
//! officielle de Microsoft, téléchargée avec la voix :
//! - en WebAssembly dans la webview, ça ne marche pas sur les petits Celeron
//!   sans AVX (WebKitGTK n'y offre pas le SIMD, et sans SIMD la création de la
//!   session ne finit jamais) ;
//! - les bibliothèques précompilées fournies par la crate `ort` utilisent AVX :
//!   « instruction illégale » sur ces mêmes machines ;
//! - la version officielle choisit ses instructions à l'exécution : mesuré sur
//!   un Celeron N4020, 2,1 s de calcul pour 8,4 s de voix.
//! Et rien de tout ça n'alourdit l'installateur : seuls ceux qui installent la
//! voix téléchargent le moteur (une fois).

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use tauri::Emitter;

/// Identifiant de progression, sur l'évènement `library_download_progress`.
const PROGRESS_ID: &str = "voice-runtime";

// Zip ne sert que sous Windows.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
enum ArchiveKind {
    Tgz,
    Zip,
}

/// Archive officielle d'ONNX Runtime pour ce système (version et empreinte
/// figées : jamais une URL venue de l'interface).
struct RuntimeAsset {
    url: &'static str,
    sha256: &'static str,
    size: u64,
    kind: ArchiveKind,
    /// Nom du fichier installé dans `data/voices/runtime/`.
    lib: &'static str,
}

fn runtime_asset() -> Option<RuntimeAsset> {
    #[cfg(all(target_os = "linux", target_arch = "x86_64"))]
    return Some(RuntimeAsset {
        url: "https://github.com/microsoft/onnxruntime/releases/download/v1.32.0/onnxruntime-linux-x64-1.32.0.tgz",
        sha256: "bb169b7e374731730d2ae406fb39de7be4b315f413a9132efe896261c31bb503",
        size: 13_425_244,
        kind: ArchiveKind::Tgz,
        lib: "libonnxruntime.so",
    });
    #[cfg(all(target_os = "windows", target_arch = "x86_64"))]
    return Some(RuntimeAsset {
        url: "https://github.com/microsoft/onnxruntime/releases/download/v1.32.0/onnxruntime-win-x64-1.32.0.zip",
        sha256: "aaa1d04fcf86bd31e84b90bc0cbde80e632bd0720dcc5d8ba05c4fe45c09d127",
        size: 96_945_131,
        kind: ArchiveKind::Zip,
        lib: "onnxruntime.dll",
    });
    #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
    return Some(RuntimeAsset {
        url: "https://github.com/microsoft/onnxruntime/releases/download/v1.32.0/onnxruntime-osx-arm64-1.32.0.tgz",
        sha256: "8ddca23f532b9d4fbb279ba9b08dab6c0ac94fdc9aec2eb44a1db7049216c043",
        size: 38_721_388,
        kind: ArchiveKind::Tgz,
        lib: "libonnxruntime.dylib",
    });
    #[allow(unreachable_code)]
    None
}

/// Le fichier de l'archive qui est la bibliothèque elle-même (pas un lien).
fn is_runtime_member(name: &str) -> bool {
    let file = name.rsplit('/').next().unwrap_or("");
    if !name.contains("/lib/") {
        return false;
    }
    if cfg!(target_os = "windows") {
        file == "onnxruntime.dll"
    } else if cfg!(target_os = "macos") {
        file.starts_with("libonnxruntime.") && file.ends_with(".dylib") && file.matches('.').count() >= 3
    } else {
        file.starts_with("libonnxruntime.so.") && file.matches('.').count() >= 4
    }
}

fn voices_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = crate::get_data_root(app)?.join("data").join("voices");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn runtime_lib_path(app: &tauri::AppHandle) -> Result<Option<PathBuf>, String> {
    let Some(asset) = runtime_asset() else { return Ok(None) };
    Ok(Some(voices_dir(app)?.join("runtime").join(asset.lib)))
}

#[derive(Serialize)]
pub struct VoiceRuntimeStatus {
    /// Ce système a un moteur officiel (Linux x64, Windows x64, macOS Apple).
    supported: bool,
    installed: bool,
    /// Taille du téléchargement du moteur, en octets.
    download_bytes: u64,
}

#[tauri::command]
pub fn voice_runtime_status(app_handle: tauri::AppHandle) -> Result<VoiceRuntimeStatus, String> {
    let asset = runtime_asset();
    let installed = match runtime_lib_path(&app_handle)? {
        Some(p) => p.is_file() && fs::metadata(&p).map(|m| m.len() > 1_000_000).unwrap_or(false),
        None => false,
    };
    Ok(VoiceRuntimeStatus {
        supported: asset.is_some(),
        installed,
        download_bytes: asset.map(|a| a.size).unwrap_or(0),
    })
}

/// Télécharge l'archive officielle, vérifie son empreinte, n'en garde que la
/// bibliothèque. Un échec ne laisse jamais de fichier d'apparence valide.
#[tauri::command]
pub async fn voice_runtime_install(app_handle: tauri::AppHandle) -> Result<(), String> {
    let asset = runtime_asset().ok_or("Voix non disponible sur ce système.")?;
    let dir = voices_dir(&app_handle)?.join("runtime");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let archive = dir.join("onnxruntime.download.part");

    let client = reqwest::Client::builder()
        .user_agent("MyProjector/1.0")
        .build()
        .map_err(|e| e.to_string())?;
    let mut response = client.get(asset.url).send().await.map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("Téléchargement du moteur échoué ({})", response.status()));
    }
    let mut file = fs::File::create(&archive).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    let mut received: u64 = 0;
    let mut last_emit: u64 = 0;
    while let Some(chunk) = response.chunk().await.map_err(|e| e.to_string())? {
        received += chunk.len() as u64;
        if received > asset.size {
            drop(file);
            let _ = fs::remove_file(&archive);
            return Err("Taille du moteur inattendue.".into());
        }
        hasher.update(&chunk);
        file.write_all(&chunk).map_err(|e| e.to_string())?;
        if received - last_emit > 512 * 1024 || received == asset.size {
            last_emit = received;
            let _ = app_handle.emit(
                "library_download_progress",
                crate::DownloadProgress { id: PROGRESS_ID.into(), received, total: asset.size },
            );
        }
    }
    drop(file);
    let digest = hasher.finalize().iter().map(|b| format!("{:02x}", b)).collect::<String>();
    if received != asset.size || digest != asset.sha256 {
        let _ = fs::remove_file(&archive);
        return Err("Moteur incomplet ou empreinte incorrecte, réessayez.".into());
    }

    let target = dir.join(asset.lib);
    let partial = dir.join(format!("{}.part", asset.lib));
    let extracted = extract_runtime(&archive, &partial, &asset.kind);
    let _ = fs::remove_file(&archive);
    extracted?;
    fs::rename(&partial, &target).map_err(|e| format!("installation du moteur : {}", e))?;
    Ok(())
}

fn extract_runtime(archive: &Path, out: &Path, kind: &ArchiveKind) -> Result<(), String> {
    let mut dest = fs::File::create(out).map_err(|e| e.to_string())?;
    let found = match kind {
        ArchiveKind::Tgz => {
            let gz = flate2::read::GzDecoder::new(fs::File::open(archive).map_err(|e| e.to_string())?);
            let mut tar = tar::Archive::new(gz);
            let mut found = false;
            for entry in tar.entries().map_err(|e| e.to_string())? {
                let mut entry = entry.map_err(|e| e.to_string())?;
                if !entry.header().entry_type().is_file() {
                    continue;
                }
                let name = entry.path().map_err(|e| e.to_string())?.to_string_lossy().to_string();
                if is_runtime_member(&name) {
                    std::io::copy(&mut entry, &mut dest).map_err(|e| e.to_string())?;
                    found = true;
                    break;
                }
            }
            found
        }
        ArchiveKind::Zip => {
            let mut zip = zip::ZipArchive::new(fs::File::open(archive).map_err(|e| e.to_string())?)
                .map_err(|e| e.to_string())?;
            let mut found = false;
            for i in 0..zip.len() {
                let mut member = zip.by_index(i).map_err(|e| e.to_string())?;
                let name = member.name().map(|n| n.to_string()).unwrap_or_default();
                if member.is_file() && is_runtime_member(&name) {
                    let mut buf = Vec::new();
                    member.read_to_end(&mut buf).map_err(|e| e.to_string())?;
                    dest.write_all(&buf).map_err(|e| e.to_string())?;
                    found = true;
                    break;
                }
            }
            found
        }
    };
    drop(dest);
    if !found {
        let _ = fs::remove_file(out);
        return Err("Bibliothèque introuvable dans l'archive du moteur.".into());
    }
    Ok(())
}

// ── Synthèse ─────────────────────────────────────────────────────────────────
// L'environnement ONNX Runtime ne se charge qu'une fois par processus (une
// bibliothèque dynamique ne se décharge pas) ; la session, elle, se libère.
static ENV: OnceLock<ort::environment::Environment> = OnceLock::new();
static SESSION: Mutex<Option<ort::session::Session>> = Mutex::new(None);

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

fn environment(lib: &Path) -> Result<&'static ort::environment::Environment, String> {
    if let Some(env) = ENV.get() {
        return Ok(env);
    }
    let env = ort::init_from(lib).map_err(err)?.with_name("myprojector").build().map_err(err)?;
    Ok(ENV.get_or_init(|| env))
}

fn synthesize(model: PathBuf, lib: PathBuf, tokens: Vec<i64>, stress: Vec<i64>, speaker: i64, speed: f32) -> Result<Vec<u8>, String> {
    use ort::value::Tensor;
    if tokens.is_empty() || tokens.len() != stress.len() || tokens.len() > 1024 {
        return Err("Jetons invalides.".into());
    }
    let mut guard = SESSION.lock().map_err(err)?;
    if guard.is_none() {
        let env = environment(&lib)?;
        let session = ort::session::Session::builder(env)
            .map_err(err)?
            .with_intra_threads(2)
            .map_err(err)?
            .commit_from_file(&model)
            .map_err(err)?;
        *guard = Some(session);
    }
    let session = guard.as_mut().ok_or("session absente")?;
    let n = tokens.len();
    let outputs = session
        .run(ort::inputs! {
            "tokens" => Tensor::from_array(([1usize, n], tokens)).map_err(err)?,
            "stress" => Tensor::from_array(([1usize, n], stress)).map_err(err)?,
            "voice" => Tensor::from_array(([1usize], vec![if speaker == 1 { 1i64 } else { 0 }])).map_err(err)?,
            "speed" => Tensor::from_array(([1usize], vec![speed.clamp(0.5, 2.0)])).map_err(err)?,
            "pitch_shift" => Tensor::from_array(([1usize], vec![0.0f32])).map_err(err)?,
            "pitch_range" => Tensor::from_array(([1usize], vec![1.0f32])).map_err(err)?,
        })
        .map_err(err)?;
    let (_shape, audio) = outputs["audio"].try_extract_tensor::<f32>().map_err(err)?;
    let mut bytes = Vec::with_capacity(audio.len() * 4);
    for s in audio {
        bytes.extend_from_slice(&s.to_le_bytes());
    }
    Ok(bytes)
}

/// Jetons d'une phrase → échantillons Float32 (petit-boutiste), à la fréquence
/// du modèle (24 kHz). Calcul hors du fil principal : l'interface reste fluide.
#[tauri::command]
pub async fn mgvoca_synthesize(
    app_handle: tauri::AppHandle,
    tokens: Vec<i64>,
    stress: Vec<i64>,
    speaker: i64,
    speed: f32,
) -> Result<tauri::ipc::Response, String> {
    let lib = runtime_lib_path(&app_handle)?.ok_or("Voix non disponible sur ce système.")?;
    if !lib.is_file() {
        return Err("Moteur de la voix absent : téléchargez la voix (Bibliothèque → Voix).".into());
    }
    let model = voices_dir(&app_handle)?.join("mgvoca.onnx");
    if !model.is_file() {
        return Err("Voix absente : téléchargez-la (Bibliothèque → Voix).".into());
    }
    let bytes = tauri::async_runtime::spawn_blocking(move || synthesize(model, lib, tokens, stress, speaker, speed))
        .await
        .map_err(err)??;
    Ok(tauri::ipc::Response::new(bytes))
}

/// Libère le modèle (avant de supprimer ses fichiers).
#[tauri::command]
pub fn voice_unload() -> Result<(), String> {
    *SESSION.lock().map_err(err)? = None;
    Ok(())
}

/// Supprime le moteur. La bibliothèque déjà chargée par ce processus reste en
/// mémoire jusqu'à la fermeture ; sous Windows, le fichier n'est effacé
/// qu'ensuite.
#[tauri::command]
pub fn voice_runtime_remove(app_handle: tauri::AppHandle) -> Result<(), String> {
    voice_unload()?;
    let dir = voices_dir(&app_handle)?.join("runtime");
    if dir.exists() {
        fs::remove_dir_all(&dir).map_err(|e| format!("suppression du moteur : {}", e))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::is_runtime_member;

    #[test]
    fn reconnait_la_bibliotheque_et_pas_les_liens() {
        if cfg!(target_os = "linux") {
            assert!(is_runtime_member("onnxruntime-linux-x64-1.32.0/lib/libonnxruntime.so.1.32.0"));
            assert!(!is_runtime_member("onnxruntime-linux-x64-1.32.0/lib/libonnxruntime.so.1"));
            assert!(!is_runtime_member("onnxruntime-linux-x64-1.32.0/lib/libonnxruntime_providers_shared.so"));
            assert!(!is_runtime_member("onnxruntime-linux-x64-1.32.0/include/libonnxruntime.so.1.32.0"));
        }
    }
}
