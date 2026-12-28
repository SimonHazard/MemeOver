//! System tray icon, context menu, and tray state commands.

use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager,
};

use crate::settings_window;

const TRAY_ID: &str = "main";

/// Windows keeps the icon of a process that exits without removing it, until the pointer
/// passes over it.
pub fn set_visible(app: &tauri::AppHandle, visible: bool) {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_visible(visible);
    }
}

/// Holds handles to translatable tray menu items so the frontend can
/// update their labels whenever the user changes the UI language.
pub struct TrayState {
    show_item: MenuItem<tauri::Wry>,
    hide_item: MenuItem<tauri::Wry>,
    skip_item: MenuItem<tauri::Wry>,
    clear_queue_item: MenuItem<tauri::Wry>,
    mute_item: CheckMenuItem<tauri::Wry>,
    quit_item: MenuItem<tauri::Wry>,
}

/// Update the translatable labels of the tray context menu.
/// Called by the overlay at startup and after every language change.
#[tauri::command]
pub fn update_tray_labels(
    state: tauri::State<TrayState>,
    show_label: String,
    hide_label: String,
    skip_label: String,
    clear_queue_label: String,
    mute_label: String,
    quit_label: String,
) -> tauri::Result<()> {
    state.show_item.set_text(show_label)?;
    state.hide_item.set_text(hide_label)?;
    state.skip_item.set_text(skip_label)?;
    state.clear_queue_item.set_text(clear_queue_label)?;
    state.mute_item.set_text(mute_label)?;
    state.quit_item.set_text(quit_label)?;
    Ok(())
}

/// Reassert the tray mute checkmark from the persisted setting. Clicking a check
/// item toggles it natively, so the desktop calls this after every change.
#[tauri::command]
pub fn set_tray_overlay_muted(state: tauri::State<TrayState>, muted: bool) -> tauri::Result<()> {
    state.mute_item.set_checked(muted)
}

pub fn setup(app: &tauri::App) -> tauri::Result<()> {
    let show_i = MenuItem::with_id(app, "show", "Show MemeOver", true, None::<&str>)?;
    let hide_i = MenuItem::with_id(app, "hide", "Hide MemeOver", true, None::<&str>)?;
    let sep_playback = PredefinedMenuItem::separator(app)?;
    let skip_i = MenuItem::with_id(
        app,
        "skip_current",
        "Skip current media",
        true,
        None::<&str>,
    )?;
    let clear_queue_i = MenuItem::with_id(app, "clear_queue", "Clear queue", true, None::<&str>)?;
    let mute_i = CheckMenuItem::with_id(
        app,
        "toggle_overlay_mute",
        "Mute overlay",
        true,
        false,
        None::<&str>,
    )?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit_i = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &show_i,
            &hide_i,
            &sep_playback,
            &skip_i,
            &clear_queue_i,
            &mute_i,
            &sep,
            &quit_i,
        ],
    )?;

    app.manage(TrayState {
        show_item: show_i,
        hide_item: hide_i,
        skip_item: skip_i,
        clear_queue_item: clear_queue_i,
        mute_item: mute_i,
        quit_item: quit_i,
    });

    #[cfg(target_os = "macos")]
    let tray = TrayIconBuilder::with_id(TRAY_ID)
        .icon_templated(tauri::include_image!("icons/tray-macos.png"));
    #[cfg(not(target_os = "macos"))]
    let tray = TrayIconBuilder::with_id(TRAY_ID).icon(
        app.default_window_icon()
            .cloned()
            .expect("No app icon configured"),
    );

    tray.menu(&menu)
        .show_menu_on_left_click(false) // left click → toggle via on_tray_icon_event
        .tooltip("MemeOver")
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(win) = app
                    .get_webview_window("settings")
                    .filter(|w| w.is_visible().unwrap_or(false))
                {
                    let _ = win.close();
                } else {
                    settings_window::show(app);
                }
            }
        })
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => {
                settings_window::show(app);
            }
            "hide" => {
                if let Some(w) = app.get_webview_window("settings") {
                    let _ = w.close();
                }
            }
            "skip_current" => {
                let _ = app.emit("skip-current", ());
            }
            "clear_queue" => {
                let _ = app.emit("clear-queue", ());
            }
            // The overlay owns persistence: it flips the setting, then
            // reasserts the checkmark with `set_tray_overlay_muted`.
            "toggle_overlay_mute" => {
                let _ = app.emit("overlay-mute-toggle-requested", ());
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .build(app)?;

    Ok(())
}
