//! Settings window visibility and close-confirmation behavior.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::{Emitter, Listener, Manager, UserAttentionType, WebviewWindow};

/// How long the settings page has to acknowledge a close request before Rust hides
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

pub fn show(app: &tauri::AppHandle) {
    #[cfg(target_os = "macos")]
    let _ = app.set_activation_policy(tauri::ActivationPolicy::Regular);

    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

pub fn setup_close_behavior(app: &tauri::App) {
    if let Some(win) = app.get_webview_window("settings") {
        let requested = Arc::new(AtomicU64::new(0));
        let acknowledged = Arc::new(AtomicU64::new(0));
        {
            let requested = requested.clone();
            let acknowledged = acknowledged.clone();
            app.listen_any("settings-close-ack", move |_| {
                acknowledged.store(requested.load(Ordering::SeqCst), Ordering::SeqCst);
            });
        }
        let win2 = win.clone();
        win.on_window_event(move |event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let request = requested.fetch_add(1, Ordering::SeqCst) + 1;
                let _ = win2.emit("settings-close-requested", ());
                let win3 = win2.clone();
                let acknowledged = acknowledged.clone();
                let _ = std::thread::Builder::new()
                    .name("settings-close-fallback".into())
                    .spawn(move || {
                        std::thread::sleep(SETTINGS_CLOSE_ACK_TIMEOUT);
                        if acknowledged.load(Ordering::SeqCst) < request {
                            let _ = win3.hide();
                        }
                    });
            }
        });
    }
}
