use tauri::Manager;
#[cfg(not(debug_assertions))]
use tauri_plugin_autostart::ManagerExt as _;

mod auto_update;
mod browser_source;
mod discord_login;
#[cfg(any(windows, test))]
mod kept_update;
mod overlay_window;
mod server_creator;
mod settings_window;
mod store_backup;
mod tray;

const AUTOSTART_ARG: &str = "--autostart";

fn launched_from_autostart() -> bool {
    std::env::args_os().skip(1).any(|arg| arg == AUTOSTART_ARG)
}

#[cfg(target_os = "macos")]
fn setup_macos_dock_icon() {
    use objc2::{AnyThread, MainThreadMarker};
    use objc2_app_kit::{NSApplication, NSImage};
    use objc2_foundation::{ns_string, NSBundle};

    let Some(main_thread) = MainThreadMarker::new() else {
        return;
    };
    let Some(path) = NSBundle::mainBundle()
        .pathForResource_ofType(Some(ns_string!("icon")), Some(ns_string!("icns")))
    else {
        return;
    };
    if let Some(icon) = NSImage::initWithContentsOfFile(NSImage::alloc(), &path) {
        // Tahoe adds a background to legacy bundle icons. Supply the transparent image directly.
        // SAFETY: The image is non-null and AppKit is accessed on the main thread.
        unsafe {
            NSApplication::sharedApplication(main_thread).setApplicationIconImage(Some(&icon))
        };
    }
}

// ─── Entry point ──────────────────────────────────────────────────────────────

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let autostart = tauri_plugin_autostart::Builder::new().arg(AUTOSTART_ARG);
    // Keep using the LaunchAgent installed before the macOS display name changed.
    #[cfg(target_os = "macos")]
    let autostart = autostart
        .macos_launcher(tauri_plugin_autostart::MacosLauncher::LaunchAgent)
        .app_name("memeover");
    // Windows only: tao would otherwise handle every mouse move and key press made while one of
    // our windows, not the page inside it, has the keyboard. Nothing here reads these events.
    let builder = tauri::Builder::default().device_event_filter(tauri::DeviceEventFilter::Always);
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_global_shortcut::Builder::new().build());
    #[cfg(all(feature = "native-e2e", debug_assertions))]
    let builder = if std::env::var_os("TAURI_WEBDRIVER_PORT").is_some() {
        builder.plugin(tauri_plugin_wdio_webdriver::init())
    } else {
        builder
    };
    builder
        .manage(server_creator::ServerCreatorState::default())
        .manage(auto_update::AutoUpdateState::default())
        .manage(discord_login::DiscordLoginState::default())
        .manage(browser_source::BrowserSourceState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            // Focus the settings window of the already-running instance
            settings_window::show(app);
        }))
        .plugin(autostart.build())
        .invoke_handler(tauri::generate_handler![
            overlay_window::set_overlay_click_through,
            overlay_window::ensure_overlay_visible,
            overlay_window::reload_overlay,
            overlay_window::set_overlay_blank,
            overlay_window::quit_overlay,
            settings_window::settings_snapshot,
            tray::update_tray_labels,
            tray::set_tray_overlay_muted,
            browser_source::start_browser_source,
            browser_source::browser_source_status,
            browser_source::set_browser_source_controls,
            browser_source::browser_source_heartbeat,
            overlay_window::toggle_overlay_preview_mode,
            overlay_window::move_overlay_to_monitor,
            server_creator::server_creator_status,
            server_creator::server_creator_install,
            server_creator::server_creator_install_bun,
            server_creator::server_creator_start,
            server_creator::server_creator_stop,
            server_creator::server_creator_restart,
            server_creator::server_creator_logs,
            server_creator::server_creator_public_ip,
            discord_login::discord_login_status,
            discord_login::discord_login_start,
            discord_login::discord_login_cancel,
            discord_login::discord_login_commit,
            discord_login::discord_login_guilds,
            discord_login::discord_login_connect,
            discord_login::discord_login_presence,
            discord_login::discord_login_send,
            discord_login::discord_login_logout,
            auto_update::auto_update_stage,
            auto_update::auto_update_restart_now,
        ])
        .setup(|app| {
            let background_start = launched_from_autostart();

            #[cfg(not(debug_assertions))]
            {
                // Re-register existing entries so installs that enabled autostart
                // before the background flag was introduced receive it as well.
                let autolaunch = app.autolaunch();
                if autolaunch.is_enabled().unwrap_or(false) {
                    let _ = autolaunch.enable();
                }
            }

            settings_window::setup(app);
            store_backup::setup(app);
            overlay_window::setup(app)?;

            #[cfg(target_os = "macos")]
            setup_macos_dock_icon();
            tray::setup(app)?;

            if background_start {
                #[cfg(target_os = "macos")]
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            } else {
                settings_window::show(app.handle());
            }

            // Start the background watcher that reasserts the window level every 2 s.
            #[cfg(not(debug_assertions))]
            overlay_window::start_watcher(app.handle().clone());

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|app_handle, event| {
            // Kill the managed self-hosted bot process so it does not
            // outlive the app and keep its port bound, then apply a staged
            // Windows update (exits the process when one is pending).
            if let tauri::RunEvent::Exit = event {
                server_creator::shutdown(&app_handle.state::<server_creator::ServerCreatorState>());
                auto_update::apply_on_exit(app_handle);
            }
        })
}
