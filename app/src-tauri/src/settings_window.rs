//! Settings window visibility and close-confirmation behavior.

use serde_json::Value;
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{Emitter, Listener, LogicalSize, Manager, UserAttentionType, WebviewWindow};

/// How long the settings page has to acknowledge a close request before Rust destroys
/// the window itself (page still loading, crashed or frozen).
const SETTINGS_CLOSE_ACK_TIMEOUT: Duration = Duration::from_millis(1500);

pub fn focus(win: &WebviewWindow) {
    #[cfg(target_os = "macos")]
    let _ = win
        .app_handle()
        .set_activation_policy(tauri::ActivationPolicy::Regular);

    let _ = win.unminimize();
    let _ = win.show();
    let _ = win.set_focus();
    if !win.is_focused().unwrap_or(false) {
        let _ = win.request_user_attention(Some(UserAttentionType::Informational));
    }
}

#[derive(Default)]
struct CloseRequests(AtomicU64);

type Snapshot = BTreeMap<&'static str, Value>;

/// Size of the window when it last closed, for this app run only.
#[derive(Clone, Copy, Default)]
struct LastSize {
    normal: Option<LogicalSize<f64>>,
    maximized: bool,
}

impl LastSize {
    /// A maximized window keeps the size it restores to.
    fn record(&mut self, size: LogicalSize<f64>, maximized: bool) {
        self.maximized = maximized;
        if !maximized {
            self.normal = Some(size);
        }
    }
}

// Retain only public status events. In particular, never cache settings or media payloads.
pub fn setup(app: &tauri::App) {
    app.manage(CloseRequests::default());
    app.manage(Mutex::new(Snapshot::new()));
    app.manage(Mutex::new(LastSize::default()));
    let handle = app.handle().clone();
    app.listen_any("settings-close-ack", move |event| {
        if let Ok(id) = event.payload().parse::<u64>() {
            let _ = handle.state::<CloseRequests>().0.compare_exchange(
                id,
                id + 1,
                Ordering::SeqCst,
                Ordering::SeqCst,
            );
        }
    });
    for name in [
        "ws-status-changed",
        "ws-join-error",
        "ws-features-changed",
        "guild-pause-changed",
        "ws-session-revoked",
        "overlay-health-changed",
        "queue-size-changed",
        "local-pause-changed",
        "member-count-changed",
        "overlay-displaying-changed",
        "update-available",
        "update-staged",
        "browser-source-status-changed",
        "whats-new-dismissed",
        "settings-recovered",
    ] {
        let handle = app.handle().clone();
        app.listen_any(name, move |event| {
            if let Ok(value) = serde_json::from_str::<Value>(event.payload()) {
                let state = handle.state::<Mutex<Snapshot>>();
                let mut snapshot = state.lock().unwrap();
                if name == "ws-status-changed" && value == "connected" {
                    snapshot.remove("ws-session-revoked");
                }
                snapshot.insert(name, value);
            }
        });
    }
}

/// Keeps a value that Rust itself reports for the next settings page.
pub fn remember(app: &tauri::App, name: &'static str, value: Value) {
    let state = app.state::<Mutex<Snapshot>>();
    state.lock().unwrap().insert(name, value);
}

#[tauri::command]
pub fn settings_snapshot(state: tauri::State<'_, Mutex<Snapshot>>) -> Snapshot {
    state.lock().unwrap().clone()
}

pub fn show(app: &tauri::AppHandle) {
    let handle = app.clone();
    // WebView2 can deadlock when built directly inside a tray event handler.
    #[cfg(windows)]
    std::thread::spawn(move || {
        static OPENING: Mutex<()> = Mutex::new(());
        let _guard = OPENING.lock().unwrap();
        open(&handle);
    });
    #[cfg(not(windows))]
    let _ = app.run_on_main_thread(move || open(&handle));
}

fn open(handle: &tauri::AppHandle) {
    if let Some(win) = handle.get_webview_window("settings") {
        focus(&win);
        return;
    }
    let config = handle
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == "settings")
        .expect("settings config");
    let last = *handle.state::<Mutex<LastSize>>().lock().unwrap();
    match tauri::WebviewWindowBuilder::from_config(handle, config)
        .map(|builder| match last.normal {
            // The monitor it was sized for may be gone.
            Some(size) => builder
                .inner_size(size.width, size.height)
                .center()
                .prevent_overflow(),
            None => builder,
        })
        .and_then(|builder| builder.maximized(last.maximized).build())
    {
        Ok(win) => {
            attach_close_behavior(&win);
            focus(&win);
        }
        Err(error) => eprintln!("Could not open settings: {error}"),
    }
}

fn remember_size(win: &WebviewWindow) -> tauri::Result<()> {
    // Neither state reports a size worth reopening with.
    if win.is_minimized()? || win.is_fullscreen()? {
        return Ok(());
    }
    let size = win.inner_size()?.to_logical(win.scale_factor()?);
    let maximized = win.is_maximized()?;
    let state = win.state::<Mutex<LastSize>>();
    state.lock().unwrap().record(size, maximized);
    Ok(())
}

fn attach_close_behavior(win: &WebviewWindow) {
    let app = win.app_handle().clone();
    win.on_window_event(move |event| match event {
        tauri::WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            if let Some(win) = app.get_webview_window("settings") {
                let _ = remember_size(&win);
            }
            let id = app
                .state::<CloseRequests>()
                .0
                .fetch_add(1, Ordering::SeqCst)
                + 1;
            let _ = app.emit_to("settings", "settings-close-requested", id);
            schedule_fallback(app.clone(), id);
        }
        tauri::WindowEvent::Destroyed => {
            app.state::<CloseRequests>()
                .0
                .fetch_add(1, Ordering::SeqCst);
            let _ = app.emit("shortcuts-force-resume", ());
            let _ = app.emit_to("overlay", "overlay-screen-test-stop", ());
            #[cfg(target_os = "macos")]
            let _ = app.set_activation_policy(tauri::ActivationPolicy::Accessory);
        }
        _ => {}
    });
}

fn schedule_fallback(app: tauri::AppHandle, id: u64) {
    std::thread::spawn(move || {
        std::thread::sleep(SETTINGS_CLOSE_ACK_TIMEOUT);
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            // Destroyed and ack both invalidate the request, including after a fast reopen.
            if handle.state::<CloseRequests>().0.load(Ordering::SeqCst) == id {
                if let Some(win) = handle.get_webview_window("settings") {
                    let _ = win.destroy();
                }
            }
        });
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_maximized_window_keeps_its_previous_size() {
        let mut last = LastSize::default();
        last.record(LogicalSize::new(1100.0, 800.0), false);
        last.record(LogicalSize::new(2560.0, 1440.0), true);
        assert!(last.maximized);
        assert_eq!(last.normal, Some(LogicalSize::new(1100.0, 800.0)));
        last.record(LogicalSize::new(900.0, 600.0), false);
        assert!(!last.maximized);
        assert_eq!(last.normal, Some(LogicalSize::new(900.0, 600.0)));
    }
}
