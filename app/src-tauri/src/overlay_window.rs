//! Overlay window lifecycle, monitor fitting, native window level, and Tauri commands.

use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};

use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

// ─── Native overlay level (macOS) ─────────────────────────────────────────────

/// Sets the NSWindow level to NSStatusWindowLevel (25) so the overlay floats
/// above fullscreen applications and Mission Control transitions. Also sets
/// the collection behavior so macOS migrates the window to any Space,
/// including fullscreen Spaces (FullScreenAuxiliary).
///
/// Constants used:
///   NSStatusWindowLevel                        = 25
///   NSWindowCollectionBehaviorCanJoinAllSpaces  = 1 << 0  (1)
///   NSWindowCollectionBehaviorFullScreenAuxiliary = 1 << 8 (256)
#[cfg(all(target_os = "macos", not(debug_assertions)))]
fn apply_macos_overlay_level(win: &tauri::WebviewWindow) {
    use objc2::msg_send;
    use objc2::runtime::AnyObject;
    use raw_window_handle::{HasWindowHandle, RawWindowHandle};

    let Ok(handle) = win.window_handle() else {
        return;
    };
    let RawWindowHandle::AppKit(appkit) = handle.as_raw() else {
        return;
    };

    unsafe {
        // ns_view is a NonNull<c_void> pointing to the NSView backing the webview.
        let ns_view = appkit.ns_view.as_ptr() as *mut AnyObject;

        // Retrieve the NSWindow that owns this view.
        let ns_win: *mut AnyObject = msg_send![ns_view, window];
        if ns_win.is_null() {
            return;
        }

        // Float above fullscreen apps (NSStatusWindowLevel = 25).
        let level: i64 = msg_send![ns_win, level];
        if level != 25 {
            let _: () = msg_send![ns_win, setLevel: 25i64];
        }

        // Allow the window to follow the user across all Spaces, including
        // fullscreen Spaces (bit 0 = CanJoinAllSpaces, bit 8 = FullScreenAuxiliary).
        let behavior: u64 = msg_send![ns_win, collectionBehavior];
        if behavior != 257 {
            let _: () = msg_send![ns_win, setCollectionBehavior: 257u64];
        }
    }
}

// ─── Native overlay level (Windows) ───────────────────────────────────────────

/// Re-injects HWND_TOPMOST via SetWindowPos, forcing the overlay above any
/// fullscreen DirectX / exclusive-mode application on Windows.
#[cfg(all(target_os = "windows", not(debug_assertions)))]
fn apply_windows_topmost(win: &tauri::WebviewWindow) {
    use raw_window_handle::{HasWindowHandle, RawWindowHandle};
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
    };

    let Ok(handle) = win.window_handle() else {
        return;
    };
    let RawWindowHandle::Win32(w32) = handle.as_raw() else {
        return;
    };

    // Construct the typed HWND from the raw isize value.
    let hwnd = HWND(w32.hwnd.get() as *mut core::ffi::c_void);
    unsafe {
        let _ = SetWindowPos(
            hwnd,
            Some(HWND_TOPMOST),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
        );
    }
}

// ─── Empty overlay (Windows) ──────────────────────────────────────────────────

/// How long a report that the page is empty holds. The page repeats it every 30 s, so one that
/// crashed, froze or can no longer reach us gets its web view shown again.
const EMPTY_REPORT_LIFETIME: Duration = Duration::from_secs(90);

/// Last time the page reported that it has nothing to draw, unless it has something since.
static LAST_EMPTY_REPORT: Mutex<Option<Instant>> = Mutex::new(None);

#[cfg_attr(
    not(all(target_os = "windows", not(debug_assertions))),
    allow(dead_code)
)]
fn is_page_empty(last_report: Option<Instant>, now: Instant) -> bool {
    last_report.is_some_and(|at| now.saturating_duration_since(at) < EMPTY_REPORT_LIFETIME)
}

/// Hides the web view inside the overlay window while its page is empty. Windows otherwise
/// composes this full-screen transparent surface with every frame of the game below it.
/// The window itself stays visible, topmost and in place, so it can still be captured.
/// Must run on the main thread.
#[cfg(all(target_os = "windows", not(debug_assertions)))]
fn apply_web_view_visibility(win: &tauri::WebviewWindow) -> tauri::Result<()> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongW, ShowWindow, GWL_STYLE, SW_HIDE, SW_SHOWNA, WS_CHILD, WS_VISIBLE,
    };

    win.with_webview(|webview| unsafe {
        let mut container = HWND::default();
        if webview.controller().ParentWindow(&mut container).is_err() {
            return;
        }
        let style = GetWindowLongW(container, GWL_STYLE) as u32;
        // Never the overlay window, should wry stop giving the web view a container of its own.
        if style & WS_CHILD.0 == 0 {
            return;
        }
        let last_report = *LAST_EMPTY_REPORT
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        let hide = is_page_empty(last_report, Instant::now());
        if hide == (style & WS_VISIBLE.0 != 0) {
            // Unlike the controller's IsVisible, this leaves the page itself running.
            let _ = ShowWindow(container, if hide { SW_HIDE } else { SW_SHOWNA });
        }
    })
}

// ─── Unified overlay level helper ─────────────────────────────────────────────

/// Applies always-on-top + the platform-native window level to the overlay.
#[cfg(not(debug_assertions))]
fn apply_native_overlay_level(win: &tauri::WebviewWindow) {
    let _ = win.set_always_on_top(true);

    #[cfg(target_os = "macos")]
    apply_macos_overlay_level(win);

    #[cfg(target_os = "windows")]
    apply_windows_topmost(win);
}

/// No-op in debug builds — overlay window stays in normal mode for development.
#[cfg(debug_assertions)]
fn apply_native_overlay_level(_win: &tauri::WebviewWindow) {}

// ─── Overlay watcher ──────────────────────────────────────────────────────────

/// Physical bounds `(x, y, width, height)`.
#[cfg_attr(debug_assertions, allow(dead_code))]
type Bounds = (i32, i32, u32, u32);

/// Whether the watcher should fit the overlay to its monitor again. A maximized
/// window followed resolution, scaling and monitor changes on its own; explicit
/// bounds do not, and no window event reports a resolution change. Each monitor
/// layout gets a single attempt so bounds the OS refuses are not retried forever.
#[cfg_attr(debug_assertions, allow(dead_code))]
fn should_refit(window: Bounds, monitor: Bounds, last_attempt: Option<Bounds>) -> bool {
    window != monitor && last_attempt != Some(monitor)
}

/// Spawns a long-lived background thread (production only) that reasserts the
/// overlay's native window level every 2 seconds and keeps it covering its monitor.
///
/// - Checks `is_visible()` to skip hidden overlays (e.g. after quit_overlay).
/// - Shows the web view again when the page stops reporting that it is empty (Windows).
/// - Dispatches the actual platform calls to the main thread via
///   `run_on_main_thread`, which is mandatory for Objective-C / Win32 UI APIs.
#[cfg(not(debug_assertions))]
pub fn start_watcher(app: tauri::AppHandle) {
    std::thread::Builder::new()
        .name("overlay-watcher".into())
        .spawn(move || {
            let mut last_refit: Option<Bounds> = None;
            loop {
                std::thread::sleep(std::time::Duration::from_secs(2));

                let Some(win) = app.get_webview_window("overlay") else {
                    continue;
                };

                if !win.is_visible().unwrap_or(false) {
                    continue;
                }

                let refit_to = match (
                    win.current_monitor(),
                    win.outer_position(),
                    win.inner_size(),
                ) {
                    (Ok(Some(monitor)), Ok(pos), Ok(size)) => {
                        let target = (
                            monitor.position().x,
                            monitor.position().y,
                            monitor.size().width,
                            monitor.size().height,
                        );
                        let window = (pos.x, pos.y, size.width, size.height);
                        if window == target {
                            last_refit = None;
                            None
                        } else if should_refit(window, target, last_refit) {
                            last_refit = Some(target);
                            Some(monitor)
                        } else {
                            None
                        }
                    }
                    _ => None,
                };

                let win_clone = win.clone();
                let _ = win.run_on_main_thread(move || {
                    if let Some(monitor) = refit_to {
                        let _ = fit_overlay_to_monitor(&win_clone, &monitor);
                    }
                    // On macOS set_always_on_top would lower the level to floating
                    // before we restore NSStatusWindowLevel, even on an idle desktop.
                    #[cfg(target_os = "macos")]
                    apply_macos_overlay_level(&win_clone);
                    #[cfg(not(target_os = "macos"))]
                    apply_native_overlay_level(&win_clone);
                    #[cfg(target_os = "windows")]
                    let _ = apply_web_view_visibility(&win_clone);
                });
            }
        })
        .expect("overlay-watcher thread failed to start");
}

// ─── Monitor fitting ──────────────────────────────────────────────────────────

/// Cover the whole monitor with the overlay, including the taskbar / menu bar area.
///
/// Explicit bounds instead of `maximize()`: maximizing stops at the work area, and
/// since tao 0.37 (Tauri 2.12) a window built hidden + maximized is only maximized
/// when first shown on Windows. The overlay is transparent and click-through, so it
/// can safely span the full physical bounds of the screen.
fn fit_overlay_to_monitor(
    win: &tauri::WebviewWindow,
    monitor: &tauri::Monitor,
) -> tauri::Result<()> {
    let pos = *monitor.position();
    let size = *monitor.size();
    // Position first: moving to a monitor with another scale factor may resize
    // the window, so the final size must be applied afterwards.
    win.set_position(tauri::PhysicalPosition::new(pos.x, pos.y))?;
    win.set_size(tauri::PhysicalSize::new(size.width, size.height))?;
    Ok(())
}

/// Fit the overlay to the monitor it currently sits on (primary as a fallback).
fn fit_overlay_to_current_monitor(win: &tauri::WebviewWindow) -> tauri::Result<()> {
    let monitor = match win.current_monitor()? {
        Some(monitor) => Some(monitor),
        None => win.primary_monitor()?,
    };
    match monitor {
        Some(monitor) => fit_overlay_to_monitor(win, &monitor),
        None => Ok(()),
    }
}

// ─── Window creation & close notification ─────────────────────────────────────

/// Create the overlay window with the correct URL depending on the build mode.
/// In dev, Tauri does NOT resolve relative paths against `devUrl`, so we must
/// supply the full `http://localhost:1420/overlay.html` URL explicitly.
/// In production, `WebviewUrl::App` resolves against `frontendDist` as usual.
fn create_overlay_window(app: &tauri::AppHandle) -> tauri::Result<()> {
    // Native smoke builds embed the production frontend without a Vite server.
    #[cfg(all(debug_assertions, not(feature = "native-e2e")))]
    let url = WebviewUrl::External(
        "http://localhost:1420/overlay.html"
            .parse()
            .expect("overlay dev URL is valid"),
    );
    #[cfg(any(not(debug_assertions), feature = "native-e2e"))]
    let url = WebviewUrl::App("overlay.html".into());

    let builder = WebviewWindowBuilder::new(app, "overlay", url)
        .title("MemeOver Overlay")
        // Distinct from the settings window's default class, so a window capture matching by
        // type cannot fall back to the settings window. Sources saved with the old class
        // and that match by type must reselect the window; title and executable matching
        // still find it through the unchanged title.
        .window_classname("MemeOverOverlay")
        .visible(false)
        .skip_taskbar(true)
        .accept_first_mouse(true);

    // Dev: normal 800×600 window — no fullscreen or always_on_top
    // to avoid blocking clicks on the settings window during development.
    #[cfg(debug_assertions)]
    let builder = builder
        .inner_size(800.0, 600.0)
        .decorations(true)
        .transparent(false)
        .always_on_top(false)
        .resizable(true);

    // Prod: transparent always-on-top overlay covering the whole monitor.
    // Not `maximized`: that stops at the work area (taskbar / menu bar excluded).
    #[cfg(not(debug_assertions))]
    let builder = builder
        .transparent(true)
        .decorations(false)
        .always_on_top(true)
        .resizable(false);

    // Windows draws a 1px border (and rounded corners on Windows 11) around
    // undecorated windows that keep the default shadow, unless they are maximized.
    // Tauri 2.13 clears the surface behind a transparent window only when the window comes
    // from tauri.conf.json, so set the same transparent color here.
    // Not focusable: Windows would give the overlay the keyboard when it is created, then
    // when it is shown. `focused(false)` only covers the first.
    #[cfg(all(not(debug_assertions), windows))]
    let builder = builder
        .shadow(false)
        .background_color(tauri::window::Color(0, 0, 0, 0))
        .focusable(false);

    #[cfg_attr(debug_assertions, allow(unused_variables))]
    let win = builder.build()?;

    #[cfg(not(debug_assertions))]
    fit_overlay_to_current_monitor(&win)?;

    Ok(())
}

/// `Focused(true)` also comes while another application is in front and has the keyboard:
/// giving the focus to the settings then would pull them over a game.
#[cfg(all(not(debug_assertions), windows))]
fn is_foreground(win: &tauri::WebviewWindow) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;

    let front = unsafe { GetForegroundWindow() };
    win.hwnd().is_ok_and(|hwnd| hwnd == front)
}

/// Attach event listeners to the overlay window.
///
/// - `CloseRequested` (e.g. Alt+F4 on Windows): prevented, window is hidden instead.
/// - `Destroyed` (safety net, should not trigger in normal operation): emits closed signals.
/// - `Focused` (Windows): the keyboard goes back to the settings window.
fn attach_overlay_close_handler(win: &tauri::WebviewWindow) {
    let handle = win.app_handle().clone();
    let win_clone = win.clone();
    win.on_window_event(move |event| match event {
        tauri::WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            let _ = win_clone.hide();
            let _ = handle.emit("overlay-health-changed", "closed");
        }
        tauri::WindowEvent::Destroyed => {
            let _ = handle.emit("overlay-health-changed", "closed");
            let _ = handle.emit("ws-status-changed", "disconnected");
        }
        // While MemeOver is in front, Windows activates even a window that is not focusable
        // when it is shown: started by hand, or reopened or moved from the settings.
        #[cfg(all(not(debug_assertions), windows))]
        tauri::WindowEvent::Focused(true) if is_foreground(&win_clone) => {
            if let Some(settings) = handle.get_webview_window("settings") {
                let _ = settings.set_focus();
            }
        }
        _ => {}
    });
}

fn setup_overlay_close_notification(app: &tauri::App) {
    if let Some(win) = app.get_webview_window("overlay") {
        attach_overlay_close_handler(&win);
    }
}

/// Create the overlay window, apply its production native level, and attach close handlers.
pub fn setup(app: &tauri::App) -> tauri::Result<()> {
    create_overlay_window(app.handle())?;

    // Apply the native window level immediately after creation (prod only).
    // The builder sets always_on_top(true) but only at NSFloatingWindowLevel;
    // apply_native_overlay_level elevates to NSStatusWindowLevel on macOS.
    #[cfg(not(debug_assertions))]
    if let Some(overlay) = app.get_webview_window("overlay") {
        apply_native_overlay_level(&overlay);
    }

    setup_overlay_close_notification(app);
    Ok(())
}

// The two synchronous Tauri commands calling this function run on the UI thread.
#[cfg(target_os = "linux")]
fn apply_overlay_click_through(win: &tauri::WebviewWindow, ignore: bool) -> tauri::Result<()> {
    use gtk::{cairo, prelude::WidgetExt};

    let widget = win.gtk_window()?;
    // GTK retains the input region until the hidden overlay has a GDK window.
    // Use the same region as tao to keep the overlay's hit testing consistent.
    let region =
        ignore.then(|| cairo::Region::create_rectangle(&cairo::RectangleInt::new(0, 0, 1, 1)));
    widget.input_shape_combine_region(region.as_ref());
    Ok(())
}

#[cfg(not(target_os = "linux"))]
fn apply_overlay_click_through(win: &tauri::WebviewWindow, ignore: bool) -> tauri::Result<()> {
    win.set_ignore_cursor_events(ignore)
}

// ─── Tauri commands ───────────────────────────────────────────────────────────

/// Enable or disable click-through on the overlay window.
#[tauri::command]
pub fn set_overlay_click_through(app: tauri::AppHandle, ignore: bool) -> Result<(), String> {
    let win = app
        .get_webview_window("overlay")
        .ok_or_else(|| "Overlay window not found".to_string())?;
    apply_overlay_click_through(&win, ignore).map_err(|e| e.to_string())
}

/// Record whether the overlay page has anything to draw. Only Windows release builds act on it.
#[tauri::command]
pub fn set_overlay_blank(app: tauri::AppHandle, blank: bool) -> Result<(), String> {
    let win = app
        .get_webview_window("overlay")
        .ok_or_else(|| "Overlay window not found".to_string())?;
    *LAST_EMPTY_REPORT
        .lock()
        .unwrap_or_else(PoisonError::into_inner) = blank.then(Instant::now);
    #[cfg(all(target_os = "windows", not(debug_assertions)))]
    apply_web_view_visibility(&win).map_err(|e| e.to_string())?;
    #[cfg(not(all(target_os = "windows", not(debug_assertions))))]
    let _ = win;
    Ok(())
}

/// Force a JavaScript reload of the overlay window without destroying it.
#[tauri::command]
pub fn reload_overlay(app: tauri::AppHandle) -> Result<(), String> {
    app.get_webview_window("overlay")
        .ok_or_else(|| "Overlay window not found".to_string())?
        .eval("window.location.reload()")
        .map_err(|e| e.to_string())
}

/// Hide the overlay window without destroying it.
/// Emits "overlay-health-changed: closed" manually since Destroyed won't fire.
#[tauri::command]
pub fn quit_overlay(app: tauri::AppHandle) -> Result<(), String> {
    app.get_webview_window("overlay")
        .ok_or_else(|| "Overlay window not found".to_string())?
        .hide()
        .map_err(|e| e.to_string())?;
    app.emit("overlay-health-changed", "closed")
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Show the overlay window (or recreate it if somehow destroyed).
/// Always reloads the page so the overlay picks up any config changes
/// (WebSocket URL, guild ID, token, etc.) that occurred while it was hidden.
/// Emits "overlay-health-changed" with "alive" after success.
#[tauri::command]
pub fn ensure_overlay_visible(app: tauri::AppHandle) -> Result<(), String> {
    match app.get_webview_window("overlay") {
        Some(win) => {
            win.unminimize().map_err(|e| e.to_string())?;
            // Re-apply the native window level before reloading so it is set
            // when the page finishes loading (main-overlay.tsx then calls show()).
            apply_native_overlay_level(&win);
            win.eval("window.location.reload()")
                .map_err(|e| e.to_string())?;
        }
        None => {
            // Safety fallback: window was unexpectedly destroyed — recreate it.
            create_overlay_window(&app).map_err(|e| e.to_string())?;
            if let Some(win) = app.get_webview_window("overlay") {
                attach_overlay_close_handler(&win);
                apply_native_overlay_level(&win);
                // main-overlay.tsx calls show() after the page loads; no show() here.
            }
        }
    }
    app.emit("overlay-health-changed", "alive")
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Move the overlay window to the monitor at the given index (from `available_monitors()`).
///
/// If the overlay is currently visible (e.g. a media item is playing), it is hidden
/// before the move and restored afterwards. This prevents the intermediate states
/// (repositioned → resized) from being visible to the user.
/// `win.hide()` does not trigger the CloseRequested handler, so no
/// `overlay-health-changed` event is emitted and the webview keeps running.
///
/// Sequence: hide (if visible) → set_position → set_size (full monitor bounds) →
/// re-apply native level → show (if was visible).
#[tauri::command]
pub fn move_overlay_to_monitor(app: tauri::AppHandle, monitor_index: usize) -> Result<(), String> {
    let win = app
        .get_webview_window("overlay")
        .ok_or_else(|| "Overlay window not found".to_string())?;

    let monitors = app.available_monitors().map_err(|e| e.to_string())?;
    let monitor = monitors.get(monitor_index).ok_or_else(|| {
        format!(
            "Monitor index {} out of range (found {})",
            monitor_index,
            monitors.len()
        )
    })?;

    let was_visible = win.is_visible().unwrap_or(false);
    if was_visible {
        win.hide().map_err(|e| e.to_string())?;
    }

    // Run the repositioning steps in a closure so we can guarantee show() is
    // called even if any intermediate step fails — the overlay must never stay
    // permanently hidden due to a positioning error.
    let move_result = (|| -> Result<(), String> {
        fit_overlay_to_monitor(&win, monitor).map_err(|e| e.to_string())?;
        apply_native_overlay_level(&win);
        Ok(())
    })();

    // Best-effort restore — ignore any show() error to keep propagating the
    // original move_result if it failed.
    if was_visible {
        let _ = win.show();
    }

    move_result
}

/// Toggle the overlay between dev mode (decorated, windowed, opaque) and a
/// prod-like preview (no decorations, always-on-top, full monitor, transparent).
/// Only meaningful in debug builds; the frontend gate (`import.meta.env.DEV`)
/// ensures it is never called from a production bundle.
#[tauri::command]
pub fn toggle_overlay_preview_mode(app: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    let win = app
        .get_webview_window("overlay")
        .ok_or_else(|| "Overlay window not found".to_string())?;

    if enabled {
        win.set_decorations(false).map_err(|e| e.to_string())?;
        win.set_always_on_top(true).map_err(|e| e.to_string())?;
        fit_overlay_to_current_monitor(&win).map_err(|e| e.to_string())?;
        win.set_background_color(Some(tauri::utils::config::Color(0, 0, 0, 0)))
            .map_err(|e| e.to_string())?;
        apply_overlay_click_through(&win, true).map_err(|e| e.to_string())?;
    } else {
        apply_overlay_click_through(&win, false).map_err(|e| e.to_string())?;
        win.set_background_color(None).map_err(|e| e.to_string())?;
        win.set_size(tauri::LogicalSize::new(800.0, 600.0))
            .map_err(|e| e.to_string())?;
        win.center().map_err(|e| e.to_string())?;
        win.set_always_on_top(false).map_err(|e| e.to_string())?;
        win.set_decorations(true).map_err(|e| e.to_string())?;
    }

    app.emit("overlay-dev-preview", enabled)
        .map_err(|e| e.to_string())?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const FULL_HD: Bounds = (0, 0, 1920, 1080);

    #[test]
    fn page_that_never_reported_or_drew_since_is_not_empty() {
        assert!(!is_page_empty(None, Instant::now()));
    }

    #[test]
    fn empty_report_holds_until_the_page_misses_its_repeats() {
        let at = Instant::now();
        assert!(is_page_empty(Some(at), at));
        assert!(is_page_empty(Some(at), at + Duration::from_secs(31)));
        assert!(!is_page_empty(Some(at), at + EMPTY_REPORT_LIFETIME));
    }

    #[test]
    fn report_made_after_the_clock_was_read_still_holds() {
        let now = Instant::now();
        assert!(is_page_empty(Some(now + Duration::from_millis(1)), now));
    }

    #[test]
    fn overlay_covering_its_monitor_is_left_alone() {
        assert!(!should_refit(FULL_HD, FULL_HD, None));
    }

    #[test]
    fn resolution_change_refits_the_overlay() {
        assert!(should_refit(FULL_HD, (0, 0, 2560, 1440), None));
    }

    #[test]
    fn overlay_moved_to_another_monitor_refits_there() {
        // Windows relocates windows from an unplugged monitor without resizing them.
        let stale = (1920, 0, 2560, 1440);
        assert!(should_refit(stale, (1920, 0, 1920, 1080), None));
    }

    #[test]
    fn refused_bounds_are_not_retried_for_the_same_layout() {
        let constrained = (0, 25, 1920, 1055);
        assert!(!should_refit(constrained, FULL_HD, Some(FULL_HD)));
    }

    #[test]
    fn a_new_layout_gets_a_new_attempt() {
        let constrained = (0, 25, 1920, 1055);
        assert!(should_refit(constrained, (0, 0, 2560, 1440), Some(FULL_HD)));
    }
}
