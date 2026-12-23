// Une seule conversion active, y compris lors d'une optimisation manuelle.
use std::{
    io::{Read, Seek},
    path::Path,
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    time::Duration,
};
use tempfile::TempPath;

pub static SERIAL: Mutex<()> = Mutex::new(());
static STOPPING: AtomicBool = AtomicBool::new(false);
static ACTIVE: Mutex<Option<(Child, TempPath)>> = Mutex::new(None);

pub fn stopping() -> bool {
    STOPPING.load(Ordering::Acquire)
}

pub fn shutdown() {
    STOPPING.store(true, Ordering::Release);
    if let Some((mut child, _partial)) = ACTIVE.lock().unwrap().take() {
        let _ = child.kill();
        let _ = child.wait();
    }
}

// Sous Linux, couvrir aussi un plantage, sans toucher aux autres FFmpeg.
#[cfg(target_os = "linux")]
pub fn bind_to_parent(cmd: &mut Command) {
    use std::os::unix::process::CommandExt;
    let parent = std::process::id();
    // SAFETY: uniquement des appels système sans allocation entre fork et exec.
    unsafe {
        cmd.pre_exec(move || {
            if libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL, 0, 0, 0) != 0 {
                return Err(std::io::Error::last_os_error());
            }
            if libc::getppid() as u32 != parent {
                return Err(std::io::Error::from_raw_os_error(libc::ESRCH));
            }
            Ok(())
        });
    }
}

pub fn encode(cmd: &mut Command, path: &Path, ext: &str) -> Result<(), String> {
    let io_error = |e: std::io::Error| format!("ffmpeg : {e}");
    // Un autre import peut réutiliser le même nom pendant une longue conversion.
    let fingerprint = || {
        let file = path.metadata().map_err(io_error)?;
        Ok::<_, String>((file.len(), file.modified().map_err(io_error)?))
    };
    let original = fingerprint()?;
    let mut errors = tempfile::tempfile().map_err(io_error)?;
    {
        let mut active = ACTIVE.lock().unwrap();
        if stopping() || active.is_some() {
            return Err("Conversion indisponible".into());
        }
        let partial = tempfile::Builder::new()
            .prefix(".myprojector.opt.")
            .suffix(&format!(".{ext}"))
            .tempfile_in(path.parent().ok_or("Dossier introuvable")?)
            .map_err(io_error)?
            .into_temp_path();
        let child = cmd
            .arg(&partial)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(errors.try_clone().map_err(io_error)?)
            .spawn()
            .map_err(io_error)?;
        *active = Some((child, partial));
    }
    loop {
        {
            let mut active = ACTIVE.lock().unwrap();
            let (child, _) = active.as_mut().ok_or("Conversion interrompue")?;
            match child.try_wait() {
                Ok(None) => (),
                Err(e) => {
                    let _ = child.kill();
                    let _ = child.wait();
                    active.take();
                    return Err(io_error(e));
                }
                Ok(Some(status)) => {
                    let (_, partial) = active.take().unwrap();
                    if !status.success() {
                        errors.rewind().map_err(io_error)?;
                        let mut msg = Vec::new();
                        errors.take(4096).read_to_end(&mut msg).map_err(io_error)?;
                        return Err(format!("échec ffmpeg : {}", String::from_utf8_lossy(&msg)));
                    }
                    if stopping()
                        || fingerprint()? != original
                        || partial.metadata().map_err(io_error)?.len() == 0
                    {
                        return Err("Conversion annulée".into());
                    }
                    return partial.persist(path).map_err(|e| e.to_string());
                }
            }
        }
        std::thread::sleep(Duration::from_millis(100));
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::{fs, thread};

    #[test]
    fn shutdown_stops_encoder_and_preserves_original() {
        let _serial = SERIAL.lock().unwrap();
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("original.mp4");
        fs::write(&path, b"original").unwrap();
        let input = path.clone();
        let worker = thread::spawn(move || {
            let mut cmd = Command::new("sh");
            cmd.args(["-c", "echo partial > \"$0\"; exec sleep 10"]);
            encode(&mut cmd, &input, "mp4")
        });
        let mut started = false;
        for _ in 0..200 {
            if ACTIVE
                .lock()
                .unwrap()
                .as_ref()
                .is_some_and(|(_, tmp)| fs::metadata(tmp).is_ok_and(|f| f.len() > 0))
            {
                started = true;
                break;
            }
            thread::sleep(Duration::from_millis(10));
        }
        shutdown();
        let result = worker.join().unwrap();
        STOPPING.store(false, Ordering::Release);
        assert!(started);
        assert!(result.is_err());
        assert!(ACTIVE.lock().unwrap().is_none());
        assert_eq!(fs::read(&path).unwrap(), b"original");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }
}

pub fn running() -> bool {
    ACTIVE.lock().is_ok_and(|active| active.is_some())
}
