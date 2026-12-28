//! Background auto-update: download silently, apply on the next launch.
//!
//! The overlay calls [`auto_update_stage`] at startup when the user keeps
//! automatic updates enabled. The package is downloaded and its signature
//! verified without interrupting the overlay, then:
//!
//! - **macOS / Linux:** installed on disk immediately. The running process keeps
//!   its loaded binary, so the new version starts on the next launch.
//! - **Windows:** `install()` launches the installer and exits the process, so
//!   the verified bytes stay in memory and are installed when the app quits
//!   (see [`apply_on_exit`]), without relaunching it afterwards. A copy is also kept
//!   on disk for sessions that end without a quit, and installed at the next automatic
//!   start (see [`crate::kept_update`]). `install()` verifies the signature again, so a
//!   copy that changed on disk is refused.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
#[cfg(windows)]
use std::time::Instant;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_updater::{Update, UpdaterBuilder, UpdaterExt};

#[cfg(windows)]
use crate::kept_update::{
    check_limit, decide, installs_at_exit, Decision, Exit, KeptUpdate, Launch, RETRY_PAUSE,
};
use crate::{server_creator, tray};

pub struct AutoUpdateState {
    staged: Mutex<Option<StagedPackage>>,
    in_flight: AtomicBool,
    exit_asked: AtomicBool,
    #[cfg(windows)]
    launched_at: Instant,
}

impl Default for AutoUpdateState {
    fn default() -> Self {
        Self {
            staged: Mutex::default(),
            in_flight: AtomicBool::default(),
            exit_asked: AtomicBool::default(),
            #[cfg(windows)]
            launched_at: Instant::now(),
        }
    }
}

struct StagedPackage {
    update: Update,
    /// Verified installer bytes, kept until exit (Windows) because installing
    /// terminates the process.
    #[cfg(windows)]
    bytes: Vec<u8>,
    /// The next launch will find these bytes on disk.
    #[cfg(windows)]
    kept: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StagedUpdate {
    version: String,
    current_version: String,
    body: Option<String>,
}

impl StagedPackage {
    fn meta(&self) -> StagedUpdate {
        StagedUpdate {
            version: self.update.version.clone(),
            current_version: self.update.current_version.clone(),
            body: self.update.body.clone(),
        }
    }
}

fn staged_meta(state: &AutoUpdateState) -> Option<StagedUpdate> {
    state
        .staged
        .lock()
        .ok()
        .and_then(|staged| staged.as_ref().map(StagedPackage::meta))
}

struct InFlightGuard<'a>(&'a AtomicBool);

impl Drop for InFlightGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

/// Where this install keeps its package. MSI installs keep none: they may ask for admin rights,
/// which must not happen at sign-in.
#[cfg(windows)]
fn open_kept_update(app: &AppHandle) -> Option<KeptUpdate> {
    use tauri::utils::{config::BundleType, platform::bundle_type};
    if bundle_type() != Some(BundleType::Nsis) {
        return None;
    }
    let data = app.path().app_local_data_dir().ok()?;
    Some(KeptUpdate::new(data.join("updates")))
}

/// Whether the disks the installer writes to have room, for the program and for its own files.
#[cfg(windows)]
fn disk_room() -> bool {
    use windows::{core::HSTRING, Win32::Storage::FileSystem::GetDiskFreeSpaceExW};
    const ROOM: u64 = 200 * 1024 * 1024;
    let has_room = |dir: &std::path::Path| {
        let mut free = 0;
        let read = unsafe { GetDiskFreeSpaceExW(&HSTRING::from(dir), Some(&mut free), None, None) };
        read.is_ok() && free >= ROOM
    };
    let program = std::env::current_exe().unwrap_or_default();
    has_room(&std::env::temp_dir()) && program.parent().is_some_and(has_room)
}

/// Starts the installer, which exits the process. Returns only when it could not start.
#[cfg(windows)]
fn install(app: &AppHandle, update: &Update, bytes: &[u8]) -> tauri_plugin_updater::Result<()> {
    let kept_update = open_kept_update(app);
    if let Some(kept_update) = &kept_update {
        kept_update.set_installing(true);
    }
    let result = update.install(bytes);
    tray::set_visible(app, true);
    if let Some(kept_update) = &kept_update {
        kept_update.set_installing(false);
    }
    result
}

/// When another process reads the program, the installer asks what to do, behind the other
/// windows, and MemeOver stays closed. A silent installer skips the file or gives up instead.
/// Both open the version still in place (see `windows/hooks.nsh`), which installs the update
/// at exit.
#[cfg(windows)]
fn install_silently(
    app: &AppHandle,
    update: &Update,
    bytes: &[u8],
) -> tauri_plugin_updater::Result<()> {
    let updater = updater_builder(app).installer_arg("/S").build()?;
    match updater.restore_update(update.raw_json.clone())? {
        Some(update) => install(app, &update, bytes),
        None => Ok(()),
    }
}

/// Installs the package an earlier session kept if this launch allows it, which exits the
/// process. Otherwise returns it, so that it is not downloaded again.
#[cfg(windows)]
fn apply_or_reuse(
    app: &AppHandle,
    state: &AutoUpdateState,
    update: &Update,
    kept: &KeptUpdate,
) -> Option<Vec<u8>> {
    let bytes = kept.read()?;
    let launch = Launch {
        age: state.launched_at.elapsed(),
        automatic: crate::launched_from_autostart(),
        settings_open: app.get_webview_window("settings").is_some(),
        bot_busy: server_creator::is_busy(&app.state::<server_creator::ServerCreatorState>()),
        disk_room: disk_room(),
    };
    let valid = update.verify(&bytes).is_ok();
    match decide(valid, kept.was_tried(&update.version), &launch) {
        Decision::Forget => {
            kept.forget();
            return None;
        }
        Decision::ApplyNow if kept.mark_tried(&update.version) => {
            if let Err(err) = install_silently(app, update, &bytes) {
                eprintln!("[auto-update] install at launch failed: {err}");
            }
        }
        Decision::ApplyNow | Decision::Keep => {}
    }
    Some(bytes)
}

/// Installing on Windows exits through `std::process::exit`, which skips `RunEvent::Exit`:
/// stop the managed bot and remove the tray icon here instead. Not `cleanup_before_exit`, which
/// also closes what MemeOver needs to carry on when the installer cannot start.
fn updater_builder(app: &AppHandle) -> UpdaterBuilder {
    let exit_app = app.clone();
    app.updater_builder().on_before_exit(move || {
        server_creator::shutdown(&exit_app.state::<server_creator::ServerCreatorState>());
        tray::set_visible(&exit_app, false);
    })
}

/// Looks for a release newer than this version, for at most `limit`.
async fn check(
    app: &AppHandle,
    limit: Option<Duration>,
) -> tauri_plugin_updater::Result<Option<Update>> {
    let mut builder = updater_builder(app);
    if let Some(limit) = limit {
        builder = builder.timeout(limit);
    }
    builder.build()?.check().await
}

/// Checks again after a failure for as long as a kept package could be installed at this
/// launch: at sign-in, the network often comes up after MemeOver. The last check has no limit,
/// so that a slow server still leads to an install at exit.
#[cfg(windows)]
async fn check_at_launch(
    app: &AppHandle,
    state: &AutoUpdateState,
    kept: Option<&KeptUpdate>,
) -> tauri_plugin_updater::Result<Option<Update>> {
    let limit_after = |pause| {
        let age = state.launched_at.elapsed() + pause;
        let has_package = kept.is_some_and(KeptUpdate::has_package);
        check_limit(age, crate::launched_from_autostart(), has_package)
    };
    let mut pause = Duration::ZERO;
    while let Some(limit) = limit_after(pause) {
        let wait = move || std::thread::sleep(pause);
        let _ = tauri::async_runtime::spawn_blocking(wait).await;
        if let Ok(found) = check(app, Some(limit)).await {
            return Ok(found);
        }
        pause = RETRY_PAUSE;
    }
    check(app, None).await
}

/// Checks, downloads and stages the latest release. Returns the staged update,
/// or `None` when already up to date. Idempotent: a staged update is returned
/// without hitting the network again.
#[tauri::command]
pub async fn auto_update_stage(
    app: AppHandle,
    state: State<'_, AutoUpdateState>,
) -> Result<Option<StagedUpdate>, String> {
    // Dev builds would replace the debug binary in `target/`.
    if cfg!(debug_assertions) {
        return Ok(None);
    }
    if let Some(meta) = staged_meta(&state) {
        return Ok(Some(meta));
    }
    if state.in_flight.swap(true, Ordering::SeqCst) {
        return Ok(None);
    }
    let _guard = InFlightGuard(&state.in_flight);

    #[cfg(windows)]
    let kept_update = open_kept_update(&app);
    #[cfg(windows)]
    let found = check_at_launch(&app, &state, kept_update.as_ref()).await;
    #[cfg(not(windows))]
    let found = check(&app, None).await;
    let Some(update) = found.map_err(|e| e.to_string())? else {
        #[cfg(windows)]
        if let Some(kept_update) = &kept_update {
            kept_update.clear();
        }
        return Ok(None);
    };
    #[cfg(windows)]
    if let Some(bytes) = kept_update
        .as_ref()
        .and_then(|kept_update| apply_or_reuse(&app, &state, &update, kept_update))
    {
        return stage(
            &app,
            &state,
            StagedPackage {
                update,
                bytes,
                kept: true,
            },
        );
    }
    let bytes = update
        .download(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())?;

    #[cfg(not(windows))]
    let package = {
        // May prompt for admin rights through the main thread, so stay off it.
        let to_install = update.clone();
        tauri::async_runtime::spawn_blocking(move || to_install.install(bytes))
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| e.to_string())?;
        StagedPackage { update }
    };
    #[cfg(windows)]
    let package = {
        let kept = kept_update.is_some_and(|kept_update| kept_update.save(&bytes));
        StagedPackage {
            update,
            bytes,
            kept,
        }
    };
    stage(&app, &state, package)
}

fn stage(
    app: &AppHandle,
    state: &AutoUpdateState,
    package: StagedPackage,
) -> Result<Option<StagedUpdate>, String> {
    let meta = package.meta();
    *state.staged.lock().map_err(|e| e.to_string())? = Some(package);
    let _ = app.emit("update-staged", &meta);
    Ok(Some(meta))
}

/// Applies the staged update right away and relaunches MemeOver.
#[tauri::command]
pub async fn auto_update_restart_now(
    app: AppHandle,
    state: State<'_, AutoUpdateState>,
) -> Result<(), String> {
    let staged = state
        .staged
        .lock()
        .map_err(|e| e.to_string())?
        .take()
        .ok_or_else(|| "no staged update".to_string())?;

    #[cfg(windows)]
    {
        // Exits the process and lets the installer relaunch the new version.
        if let Err(err) = install(&app, &staged.update, &staged.bytes) {
            let message = err.to_string();
            if let Ok(mut slot) = state.staged.lock() {
                *slot = Some(staged);
            }
            return Err(message);
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        // Already installed on disk: restarting runs the new bundle.
        drop(staged);
        server_creator::shutdown(&app.state::<server_creator::ServerCreatorState>());
        app.restart()
    }
}

/// An installer started while Windows ends the session is stopped within milliseconds.
#[cfg(windows)]
fn session_is_ending() -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_SHUTTINGDOWN};
    unsafe { GetSystemMetrics(SM_SHUTTINGDOWN) != 0 }
}

/// Remembers that MemeOver was asked to quit: [`apply_on_exit`] installs nothing for an exit that
/// comes without this.
pub fn exit_asked(app: &AppHandle) {
    app.state::<AutoUpdateState>()
        .exit_asked
        .store(true, Ordering::SeqCst);
}

/// Installs a staged Windows update while the app quits, without relaunching it.
pub fn apply_on_exit(app: &AppHandle) {
    #[cfg(windows)]
    {
        let state = app.state::<AutoUpdateState>();
        let staged = state.staged.lock().ok().and_then(|mut slot| slot.take());
        if let Some(staged) = staged {
            let exit = Exit {
                asked: state.exit_asked.load(Ordering::SeqCst),
                session_ending: session_is_ending(),
                kept: staged.kept,
                installing: open_kept_update(app).is_some_and(|kept| kept.is_installing()),
            };
            if !installs_at_exit(&exit) {
                return;
            }
            let update = staged.update.restart_after_install(false);
            if let Err(err) = install(app, &update, &staged.bytes) {
                eprintln!("[auto-update] install on exit failed: {err}");
            }
        }
    }
    #[cfg(not(windows))]
    let _ = app;
}
