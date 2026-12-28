//! Windows update package kept on disk between two sessions.
//!
//! Windows ends the session before an installer started at that moment can run, so a PC that
//! is always shut down with MemeOver in the tray never installs at exit. The next automatic
//! start installs the kept package instead. Every failure here falls back to installing at exit.

use std::fs;
use std::io::ErrorKind;
use std::path::PathBuf;
use std::time::Duration;

/// Past this age, an update would interrupt a session instead of starting one.
const APPLY_WINDOW: Duration = Duration::from_secs(30);

/// Time between a failed check for updates and the next one, while the network comes up.
pub const RETRY_PAUSE: Duration = Duration::from_millis(2500);

/// The updater waits without a limit, so a network that drops packets would take the whole
/// window with one check.
const CHECK_TIME: Duration = Duration::from_secs(10);

/// An installer needs about two seconds. This leaves time for a slow disk.
const INSTALL_TIME: Duration = Duration::from_secs(60);

#[derive(Debug, PartialEq)]
pub enum Decision {
    /// Install it now, which restarts MemeOver.
    ApplyNow,
    /// Install it at exit, as if it had just been downloaded.
    Keep,
    /// Delete it and download the announced release.
    Forget,
}

pub struct Launch {
    pub age: Duration,
    /// Started by Windows at sign-in, in the background.
    pub automatic: bool,
    pub settings_open: bool,
    /// The self-hosted bot stops with MemeOver and does not start again by itself.
    pub bot_busy: bool,
    /// The installer writes over the program: a full disk would leave it cut short.
    pub disk_room: bool,
}

/// `valid` means the feed still announces this exact package. `tried` means a launch already
/// tried to install it, which must never happen twice.
pub fn decide(valid: bool, tried: bool, launch: &Launch) -> Decision {
    if !valid {
        return Decision::Forget;
    }
    let interrupts =
        !launch.automatic || launch.settings_open || launch.bot_busy || launch.age >= APPLY_WINDOW;
    if tried || interrupts || !launch.disk_room {
        Decision::Keep
    } else {
        Decision::ApplyNow
    }
}

pub struct Exit {
    /// MemeOver was asked to quit. Windows does not ask at the end of a session, and neither does
    /// the installer of another version when it closes the program it replaces.
    pub asked: bool,
    pub session_ending: bool,
    /// The next launch will find the package on disk.
    pub kept: bool,
    pub installing: bool,
}

/// Whether the staged update installs while MemeOver closes. Not when another installer closed it:
/// two installers would work on the same program, and the other one reports that it cannot
/// uninstall MemeOver.
pub fn installs_at_exit(exit: &Exit) -> bool {
    if exit.installing {
        return false;
    }
    if exit.session_ending {
        return !exit.kept;
    }
    exit.asked
}

/// How long a check for updates may take when it starts at `age` and can still lead to an
/// install at launch. `None` means one last check without a limit, as at any other time.
pub fn check_limit(age: Duration, automatic: bool, has_package: bool) -> Option<Duration> {
    let left = APPLY_WINDOW.saturating_sub(age);
    (automatic && has_package && !left.is_zero()).then(|| left.min(CHECK_TIME))
}

pub struct KeptUpdate {
    dir: PathBuf,
}

impl KeptUpdate {
    pub fn new(dir: PathBuf) -> Self {
        Self { dir }
    }

    fn package(&self) -> PathBuf {
        self.dir.join("package")
    }

    fn tried(&self) -> PathBuf {
        self.dir.join("tried")
    }

    fn installing(&self) -> PathBuf {
        self.dir.join("installing")
    }

    pub fn has_package(&self) -> bool {
        self.package().is_file()
    }

    /// The bytes are not trusted: check their signature before use.
    pub fn read(&self) -> Option<Vec<u8>> {
        fs::read(self.package()).ok()
    }

    /// Returns whether the next launch will find the package.
    pub fn save(&self, bytes: &[u8]) -> bool {
        let partial = self.dir.join("package.part");
        let saved = fs::create_dir_all(&self.dir)
            .and_then(|()| fs::write(&partial, bytes))
            .and_then(|()| fs::rename(&partial, self.package()));
        if saved.is_err() {
            let _ = fs::remove_file(&partial);
        }
        saved.is_ok()
    }

    /// A marker that cannot be read counts as tried.
    pub fn was_tried(&self, version: &str) -> bool {
        match fs::read_to_string(self.tried()) {
            Ok(tried) => tried == version,
            Err(err) => err.kind() != ErrorKind::NotFound,
        }
    }

    /// Returns whether the marker is really there, since only it prevents a second try.
    pub fn mark_tried(&self, version: &str) -> bool {
        fs::write(self.tried(), version).is_ok()
            && fs::read_to_string(self.tried()).is_ok_and(|tried| tried == version)
    }

    /// Set before an installer starts, and unset if it could not.
    pub fn set_installing(&self, installing: bool) {
        let _ = if installing {
            fs::write(self.installing(), "")
        } else {
            fs::remove_file(self.installing())
        };
    }

    /// The installer closes a MemeOver opened while it works, and that exit must not start a
    /// second installer.
    pub fn is_installing(&self) -> bool {
        fs::metadata(self.installing())
            .and_then(|marker| marker.modified())
            .is_ok_and(|at| at.elapsed().is_ok_and(|age| age < INSTALL_TIME))
    }

    /// Deletes the package but remembers which version was tried.
    pub fn forget(&self) {
        let _ = fs::remove_file(self.package());
    }

    pub fn clear(&self) {
        let _ = fs::remove_dir_all(&self.dir);
    }
}

#[cfg(test)]
mod tests {
    use std::time::SystemTime;

    use super::*;

    const SIGN_IN: Launch = Launch {
        age: Duration::from_millis(600),
        automatic: true,
        settings_open: false,
        bot_busy: false,
        disk_room: true,
    };

    fn kept() -> (tempfile::TempDir, KeptUpdate) {
        let root = tempfile::tempdir().unwrap();
        let kept = KeptUpdate::new(root.path().join("updates"));
        (root, kept)
    }

    #[test]
    fn a_valid_package_is_applied_once_at_an_automatic_start() {
        assert_eq!(decide(true, false, &SIGN_IN), Decision::ApplyNow);
        assert_eq!(decide(true, true, &SIGN_IN), Decision::Keep);
    }

    #[test]
    fn a_launch_that_would_interrupt_someone_or_lacks_room_waits_for_the_exit() {
        for launch in [
            Launch {
                automatic: false,
                ..SIGN_IN
            },
            Launch {
                settings_open: true,
                ..SIGN_IN
            },
            Launch {
                disk_room: false,
                ..SIGN_IN
            },
            Launch {
                bot_busy: true,
                ..SIGN_IN
            },
            Launch {
                age: APPLY_WINDOW,
                ..SIGN_IN
            },
        ] {
            assert_eq!(decide(true, false, &launch), Decision::Keep);
        }
    }

    #[test]
    fn a_package_that_is_not_the_announced_release_is_never_applied() {
        assert_eq!(decide(false, false, &SIGN_IN), Decision::Forget);
        assert_eq!(decide(false, true, &SIGN_IN), Decision::Forget);
    }

    #[test]
    fn a_check_is_limited_only_while_it_can_lead_to_an_install_at_launch() {
        let start = Duration::from_millis(600);
        assert_eq!(check_limit(start, true, true), Some(CHECK_TIME));
        assert_eq!(check_limit(start, false, true), None);
        assert_eq!(check_limit(start, true, false), None);
        assert_eq!(check_limit(APPLY_WINDOW, true, true), None);
        assert_eq!(check_limit(APPLY_WINDOW * 2, true, true), None);
    }

    #[test]
    fn checks_on_a_silent_network_end_with_the_window_and_leave_several_tries() {
        let mut age = Duration::from_millis(600);
        let mut checks = 0;
        while let Some(limit) = check_limit(age, true, true) {
            checks += 1;
            age += limit;
            assert!(age <= APPLY_WINDOW);
            age += RETRY_PAUSE;
        }
        assert_eq!(checks, 3);
    }

    const QUIT: Exit = Exit {
        asked: true,
        session_ending: false,
        kept: true,
        installing: false,
    };

    #[test]
    fn quitting_installs_the_staged_update_once() {
        assert!(installs_at_exit(&QUIT));
        assert!(installs_at_exit(&Exit {
            kept: false,
            ..QUIT
        }));
        assert!(!installs_at_exit(&Exit {
            installing: true,
            ..QUIT
        }));
    }

    #[test]
    fn an_installer_that_closes_the_app_is_left_alone() {
        for kept in [true, false] {
            assert!(!installs_at_exit(&Exit {
                asked: false,
                kept,
                ..QUIT
            }));
        }
    }

    #[test]
    fn the_end_of_a_session_installs_only_what_the_next_launch_cannot() {
        for asked in [true, false] {
            let end = Exit {
                asked,
                session_ending: true,
                ..QUIT
            };
            assert!(!installs_at_exit(&end));
            assert!(installs_at_exit(&Exit { kept: false, ..end }));
        }
    }

    #[test]
    fn a_saved_package_replaces_the_previous_one() {
        let (_root, kept) = kept();
        assert!(!kept.has_package());
        assert_eq!(kept.read(), None);
        assert!(kept.save(b"1.0.1"));
        assert!(kept.has_package());
        assert!(kept.save(b"1.0.2"));
        assert_eq!(kept.read().as_deref(), Some(b"1.0.2".as_slice()));
        assert_eq!(fs::read_dir(&kept.dir).unwrap().count(), 1);
        kept.clear();
        assert!(!kept.dir.exists());
        kept.clear();
    }

    #[test]
    fn a_tried_version_stays_tried_when_its_package_is_downloaded_again() {
        let (_root, kept) = kept();
        assert!(kept.save(b"damaged"));
        assert!(!kept.was_tried("1.0.1"));
        assert!(kept.mark_tried("1.0.1"));
        kept.forget();
        assert_eq!(kept.read(), None);
        assert!(kept.save(b"1.0.1"));
        assert!(kept.was_tried("1.0.1"));
        assert!(!kept.was_tried("1.0.2"));
    }

    #[test]
    fn a_folder_that_cannot_be_written_keeps_nothing_and_allows_no_try() {
        let (root, kept) = kept();
        fs::write(root.path().join("updates"), "a file, not a folder").unwrap();
        assert!(!kept.save(b"1.0.1"));
        assert_eq!(kept.read(), None);
        assert!(!kept.mark_tried("1.0.1"));
    }

    #[test]
    fn an_installer_counts_as_running_for_a_minute() {
        let (_root, kept) = kept();
        assert!(kept.save(b"1.0.1"));
        assert!(!kept.is_installing());
        kept.set_installing(true);
        assert!(kept.is_installing());
        kept.set_installing(false);
        assert!(!kept.is_installing());

        kept.set_installing(true);
        let marker = fs::File::options()
            .write(true)
            .open(kept.installing())
            .unwrap();
        for at in [
            SystemTime::now() - INSTALL_TIME,
            SystemTime::now() + INSTALL_TIME,
        ] {
            marker.set_modified(at).unwrap();
            assert!(!kept.is_installing());
        }
    }

    #[test]
    fn an_unreadable_marker_counts_as_tried() {
        let (_root, kept) = kept();
        assert!(kept.save(b"1.0.1"));
        fs::create_dir(kept.tried()).unwrap();
        assert!(kept.was_tried("1.0.1"));
        assert!(!kept.mark_tried("1.0.1"));
    }

    #[test]
    fn a_failed_save_leaves_no_partial_file() {
        let (_root, kept) = kept();
        fs::create_dir_all(kept.package().join("in the way")).unwrap();
        assert!(!kept.save(b"1.0.1"));
        assert!(!kept.dir.join("package.part").exists());
    }
}
