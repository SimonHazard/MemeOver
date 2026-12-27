//! Keeps a readable copy of `settings.json` and restores it when the file is damaged.
//!
//! The store plugin overwrites the file in place, so a crash or a full disk can leave it cut
//! short or empty. It then starts empty without an error, and the page saves the defaults over it.

use serde_json::{json, Value};
use std::io::{self, Write};
use std::path::Path;
use std::sync::Mutex;
use tauri::Listener;

const SETTINGS_FILE: &str = "settings.json";
const BACKUP_EXTENSION: &str = "json.bak";
const DAMAGED_EXTENSION: &str = "json.damaged";

#[derive(Debug, PartialEq)]
enum Recovery {
    Backup,
    /// No usable copy: the page starts from the defaults.
    Defaults,
}

fn is_readable(bytes: &[u8]) -> bool {
    serde_json::from_slice::<Value>(bytes)
        .is_ok_and(|store| store.get("settings").is_some_and(Value::is_object))
}

/// Writes next to the target, then renames: a crash leaves the old file or the new one.
fn replace(target: &Path, bytes: &[u8]) -> io::Result<()> {
    let folder = target.parent().ok_or(io::ErrorKind::InvalidInput)?;
    let mut file = tempfile::NamedTempFile::new_in(folder)?;
    file.write_all(bytes)?;
    file.as_file().sync_all()?;
    file.persist(target)?;
    Ok(())
}

fn back_up(settings: &Path) -> io::Result<()> {
    let bytes = std::fs::read(settings)?;
    if is_readable(&bytes) {
        replace(&settings.with_extension(BACKUP_EXTENSION), &bytes)?;
    }
    Ok(())
}

fn recover(settings: &Path) -> io::Result<Option<Recovery>> {
    let bytes = match std::fs::read(settings) {
        Ok(bytes) => bytes,
        // First launch, or a file deleted on purpose to start over.
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error),
    };
    let backup = settings.with_extension(BACKUP_EXTENSION);
    if is_readable(&bytes) {
        replace(&backup, &bytes)?;
        return Ok(None);
    }
    // Only useful for a repair by hand: failing to keep it must not prevent the recovery.
    let _ = std::fs::copy(settings, settings.with_extension(DAMAGED_EXTENSION));
    let restored = std::fs::read(&backup)
        .ok()
        .filter(|bytes| is_readable(bytes))
        .is_some_and(|bytes| replace(settings, &bytes).is_ok());
    Ok(Some(if restored {
        Recovery::Backup
    } else {
        Recovery::Defaults
    }))
}

/// Must run before any window opens: the first page to load the store overwrites a damaged file.
pub fn setup(app: &tauri::App) {
    let Ok(settings) = tauri_plugin_store::resolve_store_path(app.handle(), SETTINGS_FILE) else {
        return;
    };
    match recover(&settings) {
        Ok(None) => {}
        Ok(Some(recovery)) => crate::settings_window::remember(
            app,
            "settings-recovered",
            json!(match recovery {
                Recovery::Backup => "backup",
                Recovery::Defaults => "defaults",
            }),
        ),
        Err(error) => eprintln!("Could not check settings: {error}"),
    }
    // Sent after each save.
    app.listen_any("settings-changed", move |_| {
        static WRITING: Mutex<()> = Mutex::new(());
        let settings = settings.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let _guard = WRITING.lock().unwrap();
            if let Err(error) = back_up(&settings) {
                eprintln!("Could not back up settings: {error}");
            }
        });
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tauri_plugin_store::StoreBuilder;

    const SAVED: &str = r#"{"settings":{"guildId":"123456789012345678","volume":12}}"#;

    /// What the page reads through the real store plugin.
    fn loaded_volume(settings: &Path) -> Option<i64> {
        let app = tauri::test::mock_builder()
            .plugin(tauri_plugin_store::Builder::default().build())
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .expect("mock app");
        let store = StoreBuilder::new(&app, settings)
            .disable_auto_save()
            .build()
            .expect("store");
        store.get("settings")?.get("volume")?.as_i64()
    }

    #[test]
    fn a_damaged_file_is_replaced_by_the_last_saved_settings() {
        // Cut short, emptied by a full disk, or zero-filled after a power cut.
        for damage in [&SAVED.as_bytes()[..30], b"", &[0; 64], b"{}"] {
            let folder = tempfile::tempdir().unwrap();
            let settings = folder.path().join(SETTINGS_FILE);
            fs::write(&settings, SAVED).unwrap();
            assert_eq!(recover(&settings).unwrap(), None);
            fs::write(&settings, SAVED.replace("12}", "34}")).unwrap();
            back_up(&settings).unwrap();

            fs::write(&settings, damage).unwrap();
            assert_eq!(loaded_volume(&settings), None);
            // A save in progress must not replace the good copy.
            back_up(&settings).unwrap();

            assert_eq!(recover(&settings).unwrap(), Some(Recovery::Backup));
            assert_eq!(loaded_volume(&settings), Some(34));
            let kept = fs::read(settings.with_extension(DAMAGED_EXTENSION)).unwrap();
            assert_eq!(kept, damage);
            assert_eq!(recover(&settings).unwrap(), None);
        }
    }

    #[test]
    fn a_damaged_file_without_a_usable_copy_is_reported_and_kept() {
        for backup in [None, Some("{ truncated")] {
            let folder = tempfile::tempdir().unwrap();
            let settings = folder.path().join(SETTINGS_FILE);
            fs::write(&settings, &SAVED[..30]).unwrap();
            if let Some(backup) = backup {
                fs::write(settings.with_extension(BACKUP_EXTENSION), backup).unwrap();
            }
            assert_eq!(recover(&settings).unwrap(), Some(Recovery::Defaults));
            let kept = fs::read_to_string(settings.with_extension(DAMAGED_EXTENSION)).unwrap();
            assert_eq!(kept, SAVED[..30]);
        }
    }

    #[test]
    fn a_deleted_file_starts_over_even_with_a_copy() {
        let folder = tempfile::tempdir().unwrap();
        let settings = folder.path().join(SETTINGS_FILE);
        fs::write(settings.with_extension(BACKUP_EXTENSION), SAVED).unwrap();
        assert_eq!(recover(&settings).unwrap(), None);
        assert!(!settings.exists());
    }
}
