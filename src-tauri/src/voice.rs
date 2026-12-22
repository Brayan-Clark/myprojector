//! Voix de lecture locales MG-Voca, Piper et MMS.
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
//!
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
    use tauri::Manager;
    let dir = app.path().app_data_dir().map_err(|e|e.to_string())?.join("data").join("voices");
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
                crate::DownloadProgress {
                    id: PROGRESS_ID.into(),
                    received,
                    total: asset.size,
                },
            );
        }
    }
    drop(file);
    let digest = hasher
        .finalize()
        .iter()
        .map(|b| format!("{:02x}", b))
        .collect::<String>();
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
            let mut zip =
                zip::ZipArchive::new(fs::File::open(archive).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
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
static SESSION: Mutex<Option<LoadedVoice>> = Mutex::new(None);

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

fn environment(lib: &Path) -> Result<&'static ort::environment::Environment, String> {
    if let Some(env) = ENV.get() {
        return Ok(env);
    }
    let env = ort::init_from(lib)
        .map_err(err)?
        .with_name("myprojector")
        .build()
        .map_err(err)?;
    Ok(ENV.get_or_init(|| env))
}

fn synthesize(
    model: PathBuf,
    lib: PathBuf,
    tokens: Vec<i64>,
    stress: Vec<i64>,
    speaker: i64,
    speed: f32,
    sha256: Option<String>,
) -> Result<Vec<u8>, String> {
    use ort::value::Tensor;
    if tokens.is_empty() || tokens.len() != stress.len() || tokens.len() > 1024 {
        return Err("Jetons invalides.".into());
    }
    let mut guard = SESSION.lock().map_err(err)?;
    let session = load_voice(&mut guard, &model, &lib, sha256.as_deref())?;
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
    let (_shape, audio) = outputs
        .get("audio")
        .ok_or("Sortie audio absente")?
        .try_extract_tensor::<f32>()
        .map_err(err)?;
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
    id: Option<String>,
    sha256: Option<String>,
) -> Result<tauri::ipc::Response, String> {
    let lib = runtime_lib_path(&app_handle)?.ok_or("Voix non disponible sur ce système.")?;
    if !lib.is_file() {
        return Err("Moteur de la voix absent : téléchargez la voix (Bibliothèque → Voix).".into());
    }
    let model = match id {
        Some(id) => {
            crate::safe_slug(&id)?;
            voices_dir(&app_handle)?.join(format!("catalog-{id}.onnx"))
        }
        None => voices_dir(&app_handle)?.join("mgvoca.onnx"),
    };
    if !model.is_file() {
        return Err("Voix absente : téléchargez-la (Bibliothèque → Voix).".into());
    }
    let bytes =
        tauri::async_runtime::spawn_blocking(move || synthesize(model, lib, tokens, stress, speaker, speed, sha256))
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

/// Requête de métadonnées uniquement, sans transmettre le texte à lire.
#[tauri::command]
pub async fn voice_hub(query: String, order: Option<String>) -> Result<serde_json::Value, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(25))
        .user_agent("MyProjector/1.0")
        .build()
        .map_err(err)?;
    let base = "https://huggingface.co/api/models";
    let request = if let Some(sort) = order {
        if !matches!(sort.as_str(), "downloads" | "lastModified") || query.len() > 100 {
            return Err("Recherche invalide".into());
        }
        let mut url = reqwest::Url::parse(base).map_err(err)?;
        url.query_pairs_mut().extend_pairs([
            ("search", query.as_str()),
            ("sort", &sort),
            ("limit", "80"),
            ("full", "true"),
        ]);
        client.get(url)
    } else {
        if query.split('/').count() != 2
            || query.split('/').any(|s| {
                s.is_empty()
                    || s.len() > 96
                    || s.starts_with('.')
                    || !s.bytes().all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
            })
        {
            return Err("Dépôt invalide".into());
        }
        client.get(format!("{base}/{query}?blobs=true"))
    };
    let mut response = request.send().await.map_err(err)?.error_for_status().map_err(err)?;
    let mut data = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(err)? {
        if data.len() + chunk.len() > 16 * 1024 * 1024 {
            return Err("Catalogue trop volumineux".into());
        }
        data.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&data).map_err(err)
}

type LoadedVoice = (PathBuf, ort::session::Session);
fn load_voice<'a>(
    slot: &'a mut Option<LoadedVoice>,
    model: &Path,
    lib: &Path,
    digest: Option<&str>,
) -> Result<&'a mut ort::session::Session, String> {
    if slot.as_ref().map(|v| v.0.as_path()) != Some(model) {
        *slot = None;
        if fs::metadata(model).map_err(err)?.len() > 512 * 1024 * 1024 {
            return Err("Modèle trop volumineux".into());
        }
        // Aucun chargement de fichiers externes référencés par le graphe.
        let data = fs::read(model).map_err(err)?;
        if let Some(expected) = digest {
            if format!("{:x}", Sha256::digest(&data)) != expected {
                return Err("Empreinte du modèle incorrecte".into());
            }
        }
        let session = ort::session::Session::builder(environment(lib)?)
            .map_err(err)?
            .with_intra_threads(2)
            .map_err(err)?
            .commit_from_memory(&data)
            .map_err(err)?;
        *slot = Some((model.to_owned(), session));
    }
    Ok(&mut slot.as_mut().ok_or("session absente")?.1)
}

#[derive(serde::Deserialize)]
pub struct CatalogRequest {
    id: String,
    sha256: Option<String>,
    engine: String,
    tokens: Vec<i64>,
    scales: [f32; 3],
    speaker: i64,
}

fn render_voice(model: PathBuf, lib: PathBuf, request: CatalogRequest) -> Result<Vec<u8>, String> {
    use ort::value::Tensor;
    let CatalogRequest {
        tokens,
        scales,
        speaker,
        engine,
        sha256,
        ..
    } = request;
    let n = tokens.len();
    if n > 2048
        || n == 0
        || !(0..4096).contains(&speaker)
        || scales.iter().any(|x| !x.is_finite() || !(0.0..=4.0).contains(x))
    {
        return Err("Paramètres de voix invalides".into());
    }
    let mut slot = SESSION.lock().map_err(err)?;
    let session = load_voice(&mut slot, &model, &lib, sha256.as_deref())?;
    let has = |name: &str| session.inputs().iter().any(|i| i.name() == name);
    let ids = Tensor::from_array(([1usize, n], tokens)).map_err(err)?;
    let inputs = match engine.as_str() {
        "mms" => {
            let mut args = ort::inputs! {"input_ids"=>ids};
            if has("attention_mask") {
                args.push((
                    "attention_mask".into(),
                    Tensor::from_array(([1usize, n], vec![1i64; n])).map_err(err)?.into(),
                ));
            }
            args
        }
        "piper" => {
            let mut args = ort::inputs! {
                "input"=>ids,
                "input_lengths"=>Tensor::from_array(([1usize],vec![n as i64])).map_err(err)?,
                "scales"=>Tensor::from_array(([3usize],scales.to_vec())).map_err(err)?,
            };
            if has("sid") {
                args.push((
                    "sid".into(),
                    Tensor::from_array(([1usize], vec![speaker])).map_err(err)?.into(),
                ));
            }
            args
        }
        _ => return Err("Moteur inconnu".into()),
    };
    if session.inputs().len() != inputs.len() || session.outputs().is_empty() {
        return Err("Modèle incompatible".into());
    }
    let out = session.run(inputs).map_err(err)?;
    let (_, samples) = out[0].try_extract_tensor::<f32>().map_err(err)?;
    if samples.is_empty() || samples.iter().any(|x| !x.is_finite()) {
        return Err("Audio invalide".into());
    }
    Ok(samples.iter().flat_map(|x| x.to_le_bytes()).collect())
}

#[tauri::command]
pub async fn catalog_synthesize(
    app_handle: tauri::AppHandle,
    request: CatalogRequest,
) -> Result<tauri::ipc::Response, String> {
    crate::safe_slug(&request.id)?;
    let model = voices_dir(&app_handle)?.join(format!("catalog-{}.onnx", request.id));
    let lib = runtime_lib_path(&app_handle)?.ok_or("Moteur indisponible")?;
    let bytes = tauri::async_runtime::spawn_blocking(move || render_voice(model, lib, request))
        .await
        .map_err(err)??;
    Ok(tauri::ipc::Response::new(bytes))
}

#[cfg(test)]
mod tests {
    use super::is_runtime_member;
    #[test]
    fn refuse_les_jetons_vides_avant_de_charger_un_modele() {
        use super::*;
        let request = CatalogRequest {
            engine: "piper".into(),
            id: "test".into(),
            tokens: vec![],
            sha256: None,
            scales: [1.0; 3],
            speaker: 0,
        };
        assert_eq!(
            render_voice(PathBuf::new(), PathBuf::new(), request).unwrap_err(),
            "Paramètres de voix invalides"
        );
    }

    #[tokio::test]
    #[ignore = "contacte Hugging Face"]
    async fn catalogue_public() {
        let repo = super::voice_hub("rhasspy/piper-voices".into(), None).await.unwrap();
        assert!(repo["siblings"].as_array().unwrap().len() > 100);
        let data = super::voice_hub("mms-tts-mlg".into(), Some("downloads".into()))
            .await
            .unwrap();
        assert!(data
            .as_array()
            .unwrap()
            .iter()
            .any(|v| v["sha"].is_string() && v["siblings"].is_array()));
    }

    #[test]
    #[ignore = "nécessite ONNX Runtime et deux modèles locaux"]
    fn synthese_locale() {
        use super::*;
        let folder = PathBuf::from(std::env::var_os("TTS_FIXTURES").unwrap());
        let lib = PathBuf::from(std::env::var_os("TTS_RUNTIME").unwrap());
        // « Hola a todos » et « Manao ahoana daholo » avec leurs vocabulaires respectifs.
        for (engine, filename, tokens, sha256) in [
            (
                "piper",
                "es_ES-carlfm-x_low.onnx",
                vec![
                    1, 0, 120, 0, 27, 0, 24, 0, 14, 0, 3, 0, 14, 0, 3, 0, 32, 0, 120, 0, 27, 0, 41, 0, 27, 0, 31, 0,
                    10, 0, 2,
                ],
                Some("d69677323a907cd4963f42b29c20a98b5d6bfa7f3e64df339915e4650c00d125".into()),
            ),
            (
                "mms",
                "model_quantized.onnx",
                vec![
                    0, 8, 0, 0, 0, 2, 0, 0, 0, 5, 0, 29, 0, 0, 0, 10, 0, 5, 0, 0, 0, 2, 0, 0, 0, 29, 0, 15, 0, 0, 0,
                    10, 0, 5, 0, 16, 0, 5, 0,
                ],
                None,
            ),
        ] {
            let request = CatalogRequest {
                engine: engine.into(),
                id: "test".into(),
                tokens,
                sha256,
                scales: [0.667, 1.0, 0.8],
                speaker: 0,
            };
            let pcm = render_voice(folder.join(filename), lib.clone(), request).unwrap();
            assert!(pcm.len() > 16000);
            assert!(pcm
                .chunks_exact(4)
                .any(|b| f32::from_le_bytes(b.try_into().unwrap()).abs() > 0.01));
            println!("{engine} : {} échantillons", pcm.len() / 4);
        }
    }

    #[test]
    fn reconnait_la_bibliotheque_et_pas_les_liens() {
        if cfg!(target_os = "linux") {
            assert!(is_runtime_member(
                "onnxruntime-linux-x64-1.32.0/lib/libonnxruntime.so.1.32.0"
            ));
            assert!(!is_runtime_member(
                "onnxruntime-linux-x64-1.32.0/lib/libonnxruntime.so.1"
            ));
            assert!(!is_runtime_member(
                "onnxruntime-linux-x64-1.32.0/lib/libonnxruntime_providers_shared.so"
            ));
            assert!(!is_runtime_member(
                "onnxruntime-linux-x64-1.32.0/include/libonnxruntime.so.1.32.0"
            ));
        }
    }
}
