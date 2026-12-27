//! Keeps a readable copy of the files that hold what the user made, and restores a damaged one.
//!
//! The store plugin overwrites a file in place, so a crash or a full disk can leave it cut short
//! or empty. It then starts empty without an error, and the next save makes the loss final.

use serde_json::{json, Map, Value};
use std::io::{self, Write};
use std::path::Path;
use std::sync::Mutex;
use tauri::Listener;

const BACKUP_EXTENSION: &str = "json.bak";
const DAMAGED_EXTENSION: &str = "json.damaged";

struct Protected {
    /// Names the file in the notice shown by the settings page.
    name: &'static str,
    file: &'static str,
    /// Sent by the pages after each save.
    saved_event: &'static str,
    /// The user can erase the content (clear history, disconnect Twitch): no copy may outlive it.
    erasable: bool,
}

const PROTECTED: [Protected; 4] = [
    Protected {
        name: "settings",
        file: "settings.json",
        saved_event: "settings-changed",
        erasable: false,
    },
    Protected {
        name: "profiles",
        file: "overlay-profiles.json",
        saved_event: "overlay-profiles-saved",
        erasable: false,
    },
    Protected {
        name: "history",
        file: "history.json",
        saved_event: "history-updated",
        erasable: true,
    },
    Protected {
        name: "twitch",
        file: "twitch.json",
        saved_event: "twitch-auth-changed",
        erasable: true,
    },
];

#[derive(Debug, PartialEq)]
enum Recovery {
    Backup,
    /// No usable copy: the page starts from the defaults.
    Defaults,
}

fn is_readable(bytes: &[u8]) -> bool {
    // A store never saves an empty object here: every file gets its key before its first save.
    serde_json::from_slice::<Map<String, Value>>(bytes).is_ok_and(|store| !store.is_empty())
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

impl Protected {
    fn back_up(&self, path: &Path) -> io::Result<()> {
        let bytes = std::fs::read(path)?;
        if !is_readable(&bytes) {
            return Ok(());
        }
        let backup = path.with_extension(BACKUP_EXTENSION);
        replace(&backup, &bytes).inspect_err(|_| {
            if self.erasable {
                let _ = std::fs::remove_file(&backup);
            }
        })
    }

    fn recover(&self, path: &Path) -> io::Result<Option<Recovery>> {
        let backup = path.with_extension(BACKUP_EXTENSION);
        let bytes = match std::fs::read(path) {
            Ok(bytes) => bytes,
            // First launch, or a file deleted on purpose to start over.
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                if self.erasable {
                    let _ = std::fs::remove_file(&backup);
                }
                return Ok(None);
            }
            Err(error) => return Err(error),
        };
        if is_readable(&bytes) {
            self.back_up(path)?;
            return Ok(None);
        }
        // Only useful for a repair by hand: failing to keep it must not prevent the recovery.
        if !self.erasable {
            let _ = std::fs::copy(path, path.with_extension(DAMAGED_EXTENSION));
        }
        let restored = std::fs::read(&backup)
            .ok()
            .filter(|bytes| is_readable(bytes))
            .is_some_and(|bytes| replace(path, &bytes).is_ok());
        Ok(Some(if restored {
            Recovery::Backup
        } else {
            Recovery::Defaults
        }))
    }
}

/// Must run before any window opens: the first page to save a damaged file overwrites it.
pub fn setup(app: &tauri::App) {
    let mut recovered = Map::new();
    for protected in &PROTECTED {
        let Ok(path) = tauri_plugin_store::resolve_store_path(app.handle(), protected.file) else {
            continue;
        };
        match protected.recover(&path) {
            Ok(None) => {}
            Ok(Some(recovery)) => {
                recovered.insert(
                    protected.name.into(),
                    json!(match recovery {
                        Recovery::Backup => "backup",
                        Recovery::Defaults => "defaults",
                    }),
                );
            }
            Err(error) => eprintln!("Could not check {}: {error}", protected.file),
        }
        app.listen_any(protected.saved_event, move |_| {
            static WRITING: Mutex<()> = Mutex::new(());
            let path = path.clone();
            tauri::async_runtime::spawn_blocking(move || {
                let _guard = WRITING.lock().unwrap();
                if let Err(error) = protected.back_up(&path) {
                    eprintln!("Could not back up {}: {error}", protected.file);
                }
            });
        });
    }
    if !recovered.is_empty() {
        crate::settings_window::remember(app, "files-recovered", recovered.into());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tauri_plugin_store::StoreBuilder;

    const SETTINGS: &Protected = &PROTECTED[0];
    const SETTINGS_FILE: &str = SETTINGS.file;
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
            assert_eq!(SETTINGS.recover(&settings).unwrap(), None);
            fs::write(&settings, SAVED.replace("12}", "34}")).unwrap();
            SETTINGS.back_up(&settings).unwrap();

            fs::write(&settings, damage).unwrap();
            assert_eq!(loaded_volume(&settings), None);
            // A save in progress must not replace the good copy.
            SETTINGS.back_up(&settings).unwrap();

            assert_eq!(SETTINGS.recover(&settings).unwrap(), Some(Recovery::Backup));
            assert_eq!(loaded_volume(&settings), Some(34));
            let kept = fs::read(settings.with_extension(DAMAGED_EXTENSION)).unwrap();
            assert_eq!(kept, damage);
            assert_eq!(SETTINGS.recover(&settings).unwrap(), None);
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
            assert_eq!(
                SETTINGS.recover(&settings).unwrap(),
                Some(Recovery::Defaults)
            );
            let kept = fs::read_to_string(settings.with_extension(DAMAGED_EXTENSION)).unwrap();
            assert_eq!(kept, SAVED[..30]);
        }
    }

    #[test]
    fn a_deleted_file_starts_over_even_with_a_copy() {
        let folder = tempfile::tempdir().unwrap();
        let settings = folder.path().join(SETTINGS_FILE);
        fs::write(settings.with_extension(BACKUP_EXTENSION), SAVED).unwrap();
        assert_eq!(SETTINGS.recover(&settings).unwrap(), None);
        assert!(!settings.exists());
    }

    #[test]
    fn profiles_history_and_twitch_come_back_too() {
        for protected in &PROTECTED[1..] {
            let folder = tempfile::tempdir().unwrap();
            let path = folder.path().join(protected.file);
            fs::write(&path, r#"{"key":"saved"}"#).unwrap();
            protected.back_up(&path).unwrap();
            fs::write(&path, b"").unwrap();
            assert_eq!(protected.recover(&path).unwrap(), Some(Recovery::Backup));
            assert_eq!(fs::read_to_string(&path).unwrap(), r#"{"key":"saved"}"#);
        }
    }

    #[test]
    fn nothing_the_user_erased_stays_in_a_copy() {
        for protected in PROTECTED.iter().filter(|protected| protected.erasable) {
            let folder = tempfile::tempdir().unwrap();
            let path = folder.path().join(protected.file);
            let copies = || {
                fs::read_dir(folder.path())
                    .unwrap()
                    .map(|entry| fs::read_to_string(entry.unwrap().path()).unwrap())
                    .collect::<String>()
            };
            fs::write(&path, r#"{"key":"private"}"#).unwrap();
            protected.back_up(&path).unwrap();
            fs::write(&path, r#"{"key":[]}"#).unwrap();
            protected.back_up(&path).unwrap();
            assert!(!copies().contains("private"));

            // Damaged, then restored: the damaged version is not kept.
            fs::write(&path, r#"{"key":"private"#).unwrap();
            protected.recover(&path).unwrap();
            assert!(!copies().contains("private"));

            // Deleted by hand.
            fs::write(&path, r#"{"key":"private"}"#).unwrap();
            protected.back_up(&path).unwrap();
            fs::remove_file(&path).unwrap();
            assert_eq!(protected.recover(&path).unwrap(), None);
            assert_eq!(copies(), "");
        }
    }
}
