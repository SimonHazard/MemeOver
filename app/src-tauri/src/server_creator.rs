use serde::{Deserialize, Serialize};
use std::{
    collections::VecDeque,
    env,
    ffi::OsStr,
    fs,
    io::{BufRead, BufReader, Read, Write},
    net::{SocketAddr, TcpStream},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager};

const REPO_URL: &str = "https://github.com/SimonHazard/MemeOver";
// Keep aligned with package.json's packageManager and Dockerfile.bot.
const MIN_BUN_VERSION: &str = "1.4.5";
/// Host of the form's default public address. Keep aligned with server-creator.ts.
const PUBLIC_HOST_PLACEHOLDER: &str = "YOUR_PUBLIC_IP";
const DEFAULT_WS_PORT: u16 = 3001;
const LOG_LIMIT: usize = 500;
const TOOL_PROBE_TTL: Duration = Duration::from_secs(30);
const INSTALL_METADATA_FILE: &str = ".memeover-server-creator.json";
const INSTALL_METADATA_MANAGED_BY: &str = "memeover-server-creator";
const UNMANAGED_INSTALL_ERROR: &str = "Install folder is not managed by MemeOver. Choose an empty folder or reinstall into the default folder.";

/// Cloneable so commands can move an owned handle into `spawn_blocking`;
/// the `Arc`s keep every clone pointing at the same child + log buffer.
#[derive(Clone, Default)]
pub struct ServerCreatorState {
    child: Arc<Mutex<Option<Child>>>,
    /// Held for a whole start, stop or restart, so lifecycle operations cannot race.
    lifecycle: Arc<Mutex<()>>,
    logs: Arc<Mutex<VecDeque<String>>>,
    tools: Arc<Mutex<Option<(Instant, ToolProbe)>>>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct ToolProbe {
    bun_path: Option<PathBuf>,
    git_available: bool,
}

fn cached_tool_probe(
    cache: &mut Option<(Instant, ToolProbe)>,
    now: Instant,
    probe: impl FnOnce() -> ToolProbe,
) -> ToolProbe {
    if let Some((checked_at, tools)) = cache.as_ref() {
        if now.duration_since(*checked_at) < TOOL_PROBE_TTL {
            return tools.clone();
        }
    }
    let tools = probe();
    *cache = Some((now, tools.clone()));
    tools
}

fn detect_tools(state: &ServerCreatorState) -> Result<ToolProbe, String> {
    // Hold the lock during detection so concurrent status requests share one probe.
    let mut cache = state.tools.lock().map_err(|e| e.to_string())?;
    Ok(cached_tool_probe(&mut cache, Instant::now(), || {
        ToolProbe {
            bun_path: bun_command(),
            git_available: command_exists("git"),
        }
    }))
}

fn invalidate_tool_probe(state: &ServerCreatorState) -> Result<(), String> {
    *state.tools.lock().map_err(|e| e.to_string())? = None;
    Ok(())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerInstallRequest {
    install_dir: String,
    discord_token: String,
    discord_client_id: String,
    ws_port: u16,
    public_ws_url: String,
    repair: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerCreatorStatus {
    platform: String,
    default_install_dir: String,
    install_dir: String,
    source_dir: String,
    bot_dir: String,
    installed: bool,
    configured: bool,
    bun_available: bool,
    bun_path: Option<String>,
    git_available: bool,
    running: bool,
    healthy: bool,
    health_url: String,
    local_ws_url: String,
    saved_config: Option<SavedServerConfig>,
}

/// What the installed bot's `.env` says, so the form shows it after an app restart.
/// The token is left out on purpose: no window needs it.
#[derive(Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
struct SavedServerConfig {
    discord_client_id: Option<String>,
    ws_port: Option<u16>,
    public_ws_url: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerInstallResult {
    install_dir: String,
    local_ws_url: String,
    public_ws_url: String,
}

#[derive(Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct InstallMetadata {
    managed_by: String,
    repo_url: String,
}

/// All child processes must go through this constructor: on Windows a
/// GUI-subsystem app otherwise flashes a console window per spawn.
fn new_command(program: impl AsRef<OsStr>) -> Command {
    let mut command = Command::new(program);
    hide_console_window(&mut command);
    command
}

#[cfg(windows)]
fn hide_console_window(command: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    command.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn hide_console_window(_command: &mut Command) {}

fn push_log(state: &ServerCreatorState, line: impl Into<String>) {
    push_log_to(&state.logs, line);
}

fn push_log_to(logs: &Arc<Mutex<VecDeque<String>>>, line: impl Into<String>) {
    let mut logs = match logs.lock() {
        Ok(logs) => logs,
        Err(_) => return,
    };
    if logs.len() >= LOG_LIMIT {
        logs.pop_front();
    }
    logs.push_back(redact_secrets(&line.into()));
}

fn redact_secrets(line: &str) -> String {
    if !line.split_whitespace().any(should_redact) {
        return line.to_string();
    }
    line.split_whitespace()
        .map(|part| {
            if should_redact(part) {
                "[redacted]"
            } else {
                part
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn should_redact(part: &str) -> bool {
    part.to_ascii_lowercase().contains("token=") || looks_like_discord_token(part)
}

/// Discord bot tokens are three dot-separated base64url segments
/// (~24 / 6 / 38 chars); catch them even when not behind a `TOKEN=` prefix.
fn looks_like_discord_token(part: &str) -> bool {
    let is_segment = |s: &str| {
        !s.is_empty()
            && s.bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
    };
    let segments: Vec<&str> = part.split('.').collect();
    let [a, b, c] = segments.as_slice() else {
        return false;
    };
    a.len() >= 20
        && (5..=10).contains(&b.len())
        && c.len() >= 25
        && is_segment(a)
        && is_segment(b)
        && is_segment(c)
}

fn app_default_install_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map(|p| p.join("MemeOver-Server"))
        .map_err(|e| e.to_string())
}

fn normalize_install_dir(app: &AppHandle, install_dir: Option<String>) -> Result<PathBuf, String> {
    match install_dir {
        Some(raw) if !raw.trim().is_empty() => Ok(PathBuf::from(raw.trim())),
        _ => app_default_install_dir(app),
    }
}

fn source_dir(root: &Path) -> PathBuf {
    root.join("MemeOver")
}

fn bot_dir(root: &Path) -> PathBuf {
    source_dir(root).join("bot")
}

fn env_path(root: &Path) -> PathBuf {
    bot_dir(root).join(".env")
}

fn package_json_path(root: &Path) -> PathBuf {
    bot_dir(root).join("package.json")
}

fn install_metadata_path(root: &Path) -> PathBuf {
    root.join(INSTALL_METADATA_FILE)
}

fn expected_install_metadata() -> InstallMetadata {
    InstallMetadata {
        managed_by: INSTALL_METADATA_MANAGED_BY.to_string(),
        repo_url: REPO_URL.to_string(),
    }
}

fn write_install_metadata(root: &Path) -> Result<(), String> {
    fs::create_dir_all(root).map_err(|e| e.to_string())?;
    let content =
        serde_json::to_string_pretty(&expected_install_metadata()).map_err(|e| e.to_string())?;
    fs::write(install_metadata_path(root), format!("{content}\n")).map_err(|e| e.to_string())
}

fn read_install_metadata(root: &Path) -> Result<InstallMetadata, String> {
    let content = fs::read_to_string(install_metadata_path(root)).map_err(|e| e.to_string())?;
    serde_json::from_str(&content).map_err(|e| e.to_string())
}

fn is_managed_install(root: &Path) -> bool {
    read_install_metadata(root)
        .map(|metadata| metadata == expected_install_metadata())
        .unwrap_or(false)
}

fn ensure_managed_install(root: &Path) -> Result<(), String> {
    if is_managed_install(root) {
        return Ok(());
    }
    if package_json_path(root).exists() {
        return Err(UNMANAGED_INSTALL_ERROR.to_string());
    }
    Err("Server is not installed yet".to_string())
}

fn command_exists(cmd: &str) -> bool {
    new_command(cmd)
        .arg("--version")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

fn bun_candidate_path() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        env::var_os("USERPROFILE")
            .map(PathBuf::from)
            .map(|home| home.join(".bun").join("bin").join("bun.exe"))
            .filter(|path| path.exists())
    }

    #[cfg(not(target_os = "windows"))]
    {
        env::var_os("HOME")
            .map(PathBuf::from)
            .map(|home| home.join(".bun").join("bin").join("bun"))
            .filter(|path| path.exists())
    }
}

fn bun_release_version(version: &str) -> Option<(u64, u64, u64)> {
    let mut parts = version.trim().split('+').next()?.split('.');
    let release = (
        parts.next()?.parse().ok()?,
        parts.next()?.parse().ok()?,
        parts.next()?.parse().ok()?,
    );
    parts.next().is_none().then_some(release)
}

fn bun_version_supported(version: &str) -> bool {
    matches!(
        (bun_release_version(version), bun_release_version(MIN_BUN_VERSION)),
        (Some(version), Some(minimum)) if version >= minimum
    )
}

fn bun_command_from(search_path: &OsStr, fallback: Option<PathBuf>) -> Option<PathBuf> {
    let executable = if cfg!(windows) { "bun.exe" } else { "bun" };
    let candidates = env::split_paths(search_path)
        .map(|dir| dir.join(executable))
        .chain(fallback);
    // Keep the exact binary we checked: a relative name can resolve to another
    // installation after changing the child's PATH or working directory.
    candidates
        .filter_map(|path| path.canonicalize().ok())
        .find(|candidate| {
            new_command(candidate)
                .arg("--version")
                .stderr(Stdio::null())
                .output()
                .map(|output| {
                    output.status.success()
                        && bun_version_supported(&String::from_utf8_lossy(&output.stdout))
                })
                .unwrap_or(false)
        })
}

fn bun_command() -> Option<PathBuf> {
    bun_command_from(
        &env::var_os("PATH").unwrap_or_default(),
        bun_candidate_path(),
    )
}

fn require_bun() -> Result<PathBuf, String> {
    bun_command().ok_or_else(|| {
        format!("Bun {MIN_BUN_VERSION} or newer is required. Use Install Bun in the Server tab.")
    })
}

fn append_bun_path(command: &mut Command, bun: &Path, search_path: &OsStr) {
    let Some(bin_dir) = bun.parent() else {
        return;
    };
    let mut paths = env::split_paths(search_path)
        .filter(|path| path != bin_dir)
        .collect::<Vec<_>>();
    paths.insert(0, bin_dir.to_path_buf());
    if let Ok(path) = env::join_paths(paths) {
        command.env("PATH", path);
    }
}

fn health_check(port: u16) -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(500)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(800)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(800)));

    if stream
        .write_all(b"GET /health HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")
        .is_err()
    {
        return false;
    }

    let mut buffer = [0_u8; 128];
    let Ok(bytes_read) = stream.read(&mut buffer) else {
        return false;
    };
    let response = String::from_utf8_lossy(&buffer[..bytes_read]);
    response.starts_with("HTTP/1.1 200") || response.starts_with("HTTP/1.0 200")
}

fn prune_child(state: &ServerCreatorState) -> Result<bool, String> {
    let mut guard = state
        .child
        .lock()
        .map_err(|_| "Server process lock poisoned".to_string())?;

    if let Some(child) = guard.as_mut() {
        match child.try_wait().map_err(|e| e.to_string())? {
            Some(status) => {
                push_log(state, format!("Server process exited with {status}"));
                *guard = None;
                Ok(false)
            }
            None => Ok(true),
        }
    } else {
        Ok(false)
    }
}

fn lock_lifecycle(state: &ServerCreatorState) -> Result<std::sync::MutexGuard<'_, ()>, String> {
    state
        .lifecycle
        .lock()
        .map_err(|_| "Server lifecycle lock poisoned".to_string())
}

fn run_logged(
    state: &ServerCreatorState,
    program: impl AsRef<OsStr>,
    args: &[&str],
    cwd: Option<&Path>,
) -> Result<(), String> {
    let program = program.as_ref();
    let display_program = program.to_string_lossy();
    push_log(
        state,
        format!("Running: {} {}", display_program, args.join(" ")),
    );

    let output = new_command(program)
        .args(args)
        .current_dir(cwd.unwrap_or_else(|| Path::new(".")))
        .output()
        .map_err(|e| format!("Failed to run {display_program}: {e}"))?;

    for line in String::from_utf8_lossy(&output.stdout).lines() {
        push_log(state, line);
    }
    for line in String::from_utf8_lossy(&output.stderr).lines() {
        push_log(state, line);
    }

    if output.status.success() {
        Ok(())
    } else {
        Err(format!(
            "{} failed with exit code {}",
            display_program,
            output.status.code().unwrap_or(-1)
        ))
    }
}

fn validate_runtime_request(req: &ServerInstallRequest) -> Result<(), String> {
    if req.ws_port == 0 {
        return Err("WebSocket port must be between 1 and 65535".to_string());
    }
    if !req.public_ws_url.starts_with("ws://") && !req.public_ws_url.starts_with("wss://") {
        return Err("PUBLIC_WS_URL must start with ws:// or wss://".to_string());
    }
    Ok(())
}

fn validate_install_request(req: &ServerInstallRequest) -> Result<(), String> {
    if req.discord_token.trim().is_empty() {
        return Err("Discord token is required".to_string());
    }
    if req.discord_client_id.trim().len() < 17
        || req.discord_client_id.trim().len() > 20
        || !req
            .discord_client_id
            .trim()
            .chars()
            .all(|c| c.is_ascii_digit())
    {
        return Err("Discord Client ID must be a Discord snowflake".to_string());
    }
    if !is_public_url_configured(&req.public_ws_url) {
        return Err("Enter the public WebSocket URL your friends will use".to_string());
    }
    validate_runtime_request(req)
}

fn env_value(content: &str, key: &str) -> Option<String> {
    content
        .lines()
        .filter_map(|line| line.split_once('='))
        .rfind(|(name, _)| name.trim() == key)
        .map(|(_, value)| value.trim().trim_matches(['"', '\'']).to_string())
        .filter(|value| !value.is_empty())
}

fn saved_config(root: &Path) -> Option<SavedServerConfig> {
    let content = fs::read_to_string(env_path(root)).ok()?;
    Some(SavedServerConfig {
        discord_client_id: env_value(&content, "DISCORD_CLIENT_ID"),
        ws_port: env_value(&content, "WS_PORT").and_then(|port| port.parse().ok()),
        public_ws_url: env_value(&content, "PUBLIC_WS_URL"),
    })
}

/// A repair keeps every value the form leaves out: after an app restart the token only lives
/// in the written `.env`, and the placeholder address was never a choice.
fn complete_repair(root: &Path, req: &mut ServerInstallRequest) -> Result<(), String> {
    if !req.repair || !env_path(root).exists() {
        return Ok(());
    }
    let content = fs::read_to_string(env_path(root)).map_err(|e| e.to_string())?;
    let keep = |field: &mut String, key: &str| {
        if let Some(saved) = env_value(&content, key) {
            *field = saved;
        }
    };
    if req.discord_token.trim().is_empty() {
        keep(&mut req.discord_token, "DISCORD_TOKEN");
    }
    if req.discord_client_id.trim().is_empty() {
        keep(&mut req.discord_client_id, "DISCORD_CLIENT_ID");
    }
    if !is_public_url_configured(&req.public_ws_url) {
        keep(&mut req.public_ws_url, "PUBLIC_WS_URL");
    }
    Ok(())
}

fn is_public_url_configured(url: &str) -> bool {
    !url.trim().is_empty() && !url.contains(PUBLIC_HOST_PLACEHOLDER)
}

/// Replaces the four values of the form and keeps the other lines of an existing file.
fn write_env(root: &Path, req: &ServerInstallRequest) -> Result<(), String> {
    fs::create_dir_all(bot_dir(root)).map_err(|e| e.to_string())?;
    let values = [
        ("DISCORD_TOKEN", req.discord_token.trim().to_string()),
        (
            "DISCORD_CLIENT_ID",
            req.discord_client_id.trim().to_string(),
        ),
        ("WS_PORT", req.ws_port.to_string()),
        ("PUBLIC_WS_URL", req.public_ws_url.trim().to_string()),
    ];
    let path = env_path(root);
    let existing = if path.exists() {
        fs::read_to_string(&path).map_err(|e| e.to_string())?
    } else {
        String::new()
    };
    let mut lines: Vec<String> = existing.lines().map(String::from).collect();
    for (key, value) in values {
        let line = format!("{key}={value}");
        let current = lines.iter_mut().rfind(|line| {
            line.split_once('=')
                .is_some_and(|(name, _)| name.trim() == key)
        });
        match current {
            Some(current) => *current = line,
            None => lines.push(line),
        }
    }
    let content = lines.join("\n") + "\n";
    fs::write(path, content).map_err(|e| e.to_string())
}

fn install_sync(
    app: &AppHandle,
    state: &ServerCreatorState,
    mut req: ServerInstallRequest,
) -> Result<ServerInstallResult, String> {
    invalidate_tool_probe(state)?;
    let root = normalize_install_dir(app, Some(req.install_dir.clone()))?;

    complete_repair(&root, &mut req)?;
    validate_install_request(&req)?;

    let source = source_dir(&root);
    let bot = bot_dir(&root);
    let has_package_json = package_json_path(&root).exists();
    if has_package_json {
        ensure_managed_install(&root)?;
    }
    let bun = require_bun()?;

    fs::create_dir_all(&root).map_err(|e| e.to_string())?;

    if !has_package_json {
        if source.exists() {
            return Err(
                "Install folder already contains a MemeOver folder but no bot package".into(),
            );
        }
        if !command_exists("git") {
            return Err("Git is required to download MemeOver".to_string());
        }
        let clone_dest = source.to_string_lossy().to_string();
        run_logged(
            state,
            "git",
            &["clone", "--depth=1", REPO_URL, &clone_dest],
            Some(&root),
        )?;
        write_install_metadata(&root)?;
    } else if req.repair && source.join(".git").exists() {
        run_logged(state, "git", &["pull", "--ff-only"], Some(&source))?;
    } else {
        push_log(state, "MemeOver source already installed");
    }

    write_env(&root, &req)?;
    push_log(state, "Server configuration saved");

    // Only the bot workspace (and the shared package it links) is needed;
    // skip the app's heavy frontend dependencies.
    let installation = run_logged(
        state,
        &bun,
        &[
            "install",
            "--filter",
            "@memeover/bot",
            "--filter",
            "@memeover/shared",
        ],
        Some(&source),
    );
    invalidate_tool_probe(state)?;
    installation?;
    push_log(state, "Dependencies installed");

    if !bot.exists() {
        return Err("Bot folder was not found after installation".to_string());
    }

    Ok(ServerInstallResult {
        install_dir: root.to_string_lossy().to_string(),
        local_ws_url: format!("ws://localhost:{}/ws", req.ws_port),
        public_ws_url: req.public_ws_url,
    })
}

fn spawn_log_reader(
    logs: Arc<Mutex<VecDeque<String>>>,
    reader: impl std::io::Read + Send + 'static,
) {
    std::thread::spawn(move || {
        for line in BufReader::new(reader).lines().map_while(Result::ok) {
            push_log_to(&logs, line);
        }
    });
}

fn status_sync(
    app: &AppHandle,
    state: &ServerCreatorState,
    install_dir: Option<String>,
    port: Option<u16>,
) -> Result<ServerCreatorStatus, String> {
    let default_root = app_default_install_dir(app)?;
    let root = normalize_install_dir(app, install_dir)?;
    let saved_config = saved_config(&root);
    let ws_port = port
        .or_else(|| saved_config.as_ref()?.ws_port)
        .unwrap_or(DEFAULT_WS_PORT);
    let running = prune_child(state)?;
    let tools = detect_tools(state)?;

    Ok(ServerCreatorStatus {
        platform: env::consts::OS.to_string(),
        default_install_dir: default_root.to_string_lossy().to_string(),
        install_dir: root.to_string_lossy().to_string(),
        source_dir: source_dir(&root).to_string_lossy().to_string(),
        bot_dir: bot_dir(&root).to_string_lossy().to_string(),
        installed: package_json_path(&root).exists(),
        configured: env_path(&root).exists(),
        bun_available: tools.bun_path.is_some(),
        bun_path: tools
            .bun_path
            .map(|path| path.to_string_lossy().into_owned()),
        git_available: tools.git_available,
        running,
        healthy: health_check(ws_port),
        health_url: format!("http://localhost:{ws_port}/health"),
        local_ws_url: format!("ws://localhost:{ws_port}/ws"),
        saved_config,
    })
}

fn install_bun_sync(state: &ServerCreatorState) -> Result<(), String> {
    invalidate_tool_probe(state)?;
    if bun_command().is_some() {
        push_log(
            state,
            format!("Bun {MIN_BUN_VERSION} or newer is already installed"),
        );
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    let installation = run_logged(
        state,
        "powershell",
        &[
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &format!(
                "& ([scriptblock]::Create((irm https://bun.com/install.ps1))) -Version {MIN_BUN_VERSION}"
            ),
        ],
        None,
    );

    #[cfg(not(target_os = "windows"))]
    let installation = run_logged(
        state,
        "sh",
        &[
            "-c",
            &format!("curl -fsSL https://bun.com/install | bash -s bun-v{MIN_BUN_VERSION}"),
        ],
        None,
    );

    // Also invalidate after a failed installer: it may have changed tools before failing.
    invalidate_tool_probe(state)?;
    installation?;

    if bun_command().is_some() {
        push_log(state, format!("Bun {MIN_BUN_VERSION} installed"));
        Ok(())
    } else {
        Err(format!(
            "Bun installer finished, but Bun {MIN_BUN_VERSION} or newer was not found"
        ))
    }
}

fn bot_command(app: &AppHandle, install_dir: Option<String>) -> Result<Command, String> {
    let root = normalize_install_dir(app, install_dir)?;
    let bot = bot_dir(&root);
    if !package_json_path(&root).exists() {
        return Err("Server is not installed yet".to_string());
    }
    ensure_managed_install(&root)?;
    let bun = require_bun()?;

    // Run the entry file directly instead of `bun run start`: the start
    // script spawns a nested bun, and `Child::kill` would only reach the
    // outer one, leaving the actual bot alive.
    let mut command = new_command(&bun);
    command
        .args(["run", "src/index.ts"])
        .current_dir(&bot)
        .env("NODE_ENV", "production")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    append_bun_path(&mut command, &bun, &env::var_os("PATH").unwrap_or_default());

    Ok(command)
}

fn start_sync(
    app: &AppHandle,
    state: &ServerCreatorState,
    install_dir: Option<String>,
) -> Result<(), String> {
    start_with(state, || bot_command(app, install_dir))
}

fn start_with(
    state: &ServerCreatorState,
    build: impl FnOnce() -> Result<Command, String>,
) -> Result<(), String> {
    let _lifecycle = lock_lifecycle(state)?;
    if prune_child(state)? {
        push_log(state, "Server is already running");
        return Ok(());
    }
    spawn_tracked(state, build()?)
}

fn restart_with(
    state: &ServerCreatorState,
    build: impl FnOnce() -> Result<Command, String>,
) -> Result<(), String> {
    let _lifecycle = lock_lifecycle(state)?;
    stop_process(state)?;
    spawn_tracked(state, build()?)
}

/// Spawns `command` and tracks it. The caller holds the lifecycle lock.
fn spawn_tracked(state: &ServerCreatorState, mut command: Command) -> Result<(), String> {
    let mut child = command
        .spawn()
        .map_err(|e| format!("Failed to start server: {e}"))?;

    if let Some(stdout) = child.stdout.take() {
        spawn_log_reader(state.logs.clone(), stdout);
    }
    if let Some(stderr) = child.stderr.take() {
        spawn_log_reader(state.logs.clone(), stderr);
    }

    std::thread::sleep(Duration::from_millis(500));
    if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
        push_log(
            state,
            format!("Server process exited immediately with {status}"),
        );
        return Err(format!("Server failed to start: {status}"));
    }

    *state
        .child
        .lock()
        .map_err(|_| "Server process lock poisoned".to_string())? = Some(child);
    push_log(state, "Server process started");
    Ok(())
}

fn stop_process(state: &ServerCreatorState) -> Result<(), String> {
    let mut guard = state
        .child
        .lock()
        .map_err(|_| "Server process lock poisoned".to_string())?;

    if let Some(child) = guard.as_mut() {
        child.kill().map_err(|e| e.to_string())?;
        let _ = child.wait();
        push_log(state, "Server process stopped");
    }
    *guard = None;
    Ok(())
}

/// Whether the bot runs, or is being started or stopped. An unknown state counts as busy.
#[cfg(any(windows, test))]
pub fn is_busy(state: &ServerCreatorState) -> bool {
    state.lifecycle.try_lock().is_err() || prune_child(state).unwrap_or(true)
}

/// Called from the app exit handler so the managed bot process does not
/// outlive the app and keep its port bound.
pub fn shutdown(state: &ServerCreatorState) {
    let _lifecycle = state.lifecycle.lock();
    let _ = stop_process(state);
}

/// Heavy or process-spawning work runs through `spawn_blocking`: non-async
/// Tauri commands execute on the main thread and would freeze the UI.
async fn run_blocking<T, F>(task: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(task)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn server_creator_status(
    app: AppHandle,
    state: tauri::State<'_, ServerCreatorState>,
    install_dir: Option<String>,
    port: Option<u16>,
) -> Result<ServerCreatorStatus, String> {
    let state = state.inner().clone();
    run_blocking(move || status_sync(&app, &state, install_dir, port)).await
}

#[tauri::command]
pub async fn server_creator_install(
    app: AppHandle,
    state: tauri::State<'_, ServerCreatorState>,
    request: ServerInstallRequest,
) -> Result<ServerInstallResult, String> {
    let state = state.inner().clone();
    run_blocking(move || install_sync(&app, &state, request)).await
}

#[tauri::command]
pub async fn server_creator_install_bun(
    state: tauri::State<'_, ServerCreatorState>,
) -> Result<(), String> {
    let state = state.inner().clone();
    run_blocking(move || install_bun_sync(&state)).await
}

#[tauri::command]
pub async fn server_creator_start(
    app: AppHandle,
    state: tauri::State<'_, ServerCreatorState>,
    install_dir: Option<String>,
) -> Result<(), String> {
    let state = state.inner().clone();
    run_blocking(move || start_sync(&app, &state, install_dir)).await
}

#[tauri::command]
pub async fn server_creator_stop(
    state: tauri::State<'_, ServerCreatorState>,
) -> Result<(), String> {
    let state = state.inner().clone();
    run_blocking(move || {
        let _lifecycle = lock_lifecycle(&state)?;
        stop_process(&state)
    })
    .await
}

#[tauri::command]
pub async fn server_creator_restart(
    app: AppHandle,
    state: tauri::State<'_, ServerCreatorState>,
    install_dir: Option<String>,
) -> Result<(), String> {
    let state = state.inner().clone();
    run_blocking(move || restart_with(&state, || bot_command(&app, install_dir))).await
}

#[tauri::command]
pub fn server_creator_logs(
    state: tauri::State<'_, ServerCreatorState>,
) -> Result<Vec<String>, String> {
    let logs = state
        .logs
        .lock()
        .map_err(|_| "Server logs lock poisoned".to_string())?;
    Ok(logs.iter().cloned().collect())
}

#[tauri::command]
pub async fn server_creator_public_ip(
    state: tauri::State<'_, ServerCreatorState>,
) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .build()
        .map_err(|e| e.to_string())?;

    let endpoints = ["https://api4.my-ip.io/ip", "https://api.ipify.org"];
    for endpoint in endpoints {
        let Ok(response) = client.get(endpoint).send().await else {
            continue;
        };
        if !response.status().is_success() {
            continue;
        }
        let Ok(body) = response.text().await else {
            continue;
        };
        let ip = body.trim().to_string();
        if !ip.is_empty() {
            push_log(&state, format!("Detected public IP: {ip}"));
            return Ok(ip);
        }
    }
    Err("Could not detect public IP automatically".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[cfg(unix)]
    #[test]
    fn concurrent_starts_spawn_one_tracked_process() {
        let root = unique_temp_root("concurrent-start");
        fs::create_dir_all(&root).unwrap();
        let marker = root.join("spawned");
        let state = ServerCreatorState::default();
        let barrier = Arc::new(std::sync::Barrier::new(2));
        let threads: Vec<_> = (0..2)
            .map(|_| {
                let state = state.clone();
                let marker = marker.clone();
                let barrier = barrier.clone();
                std::thread::spawn(move || {
                    barrier.wait();
                    start_with(&state, || {
                        let mut command = new_command("/bin/sh");
                        command
                            .arg("-c")
                            .arg("echo started >> \"$MARKER\"; exec sleep 30")
                            .env("MARKER", marker)
                            .stdout(Stdio::piped())
                            .stderr(Stdio::piped());
                        Ok(command)
                    })
                })
            })
            .collect();
        let results: Vec<_> = threads.into_iter().map(|thread| thread.join()).collect();
        let spawned = fs::read_to_string(&marker).unwrap();
        // Clean up the tracked fixture before checking assertions.
        stop_process(&state).unwrap();
        let tracked = state.child.lock().unwrap().is_none();
        fs::remove_dir_all(&root).unwrap();
        for result in results {
            result.unwrap().unwrap();
        }
        assert_eq!(
            spawned.lines().count(),
            1,
            "exactly one bot process may start"
        );
        assert!(tracked);
    }

    #[cfg(unix)]
    #[test]
    fn a_starting_or_running_bot_is_busy() {
        let state = ServerCreatorState::default();
        assert!(!is_busy(&state));
        let starting = state.lifecycle.lock().unwrap();
        assert!(is_busy(&state));
        drop(starting);
        *state.child.lock().unwrap() = Some(new_command("/bin/sleep").arg("30").spawn().unwrap());
        let running = is_busy(&state);
        stop_process(&state).unwrap();
        assert!(running);
        assert!(!is_busy(&state));
    }

    #[test]
    fn standalone_requires_a_supported_bun_release() {
        for version in [
            "1.4.5",
            "1.4.6",
            "1.4.10",
            "1.5.0",
            "2.0.0",
            " 1.4.5\n",
            "1.4.5+build",
        ] {
            assert!(bun_version_supported(version), "should accept {version}");
        }
        for version in [
            "1.3.12",
            "1.4.4",
            "0.9.0",
            "1.4.5-canary",
            "1.4",
            "1.4.5.1",
            "",
            "unknown",
        ] {
            assert!(!bun_version_supported(version), "should reject {version}");
        }
    }

    #[test]
    fn tool_detection_reuses_fresh_results_and_refreshes_expired_results() {
        let now = Instant::now();
        let missing = ToolProbe {
            bun_path: None,
            git_available: false,
        };
        let installed = ToolProbe {
            bun_path: Some(PathBuf::from("/validated/bin/bun")),
            git_available: true,
        };
        let mut cache = None;
        assert_eq!(
            cached_tool_probe(&mut cache, now, || missing.clone()),
            missing
        );
        assert_eq!(
            cached_tool_probe(
                &mut cache,
                now + TOOL_PROBE_TTL - Duration::from_millis(1),
                || { panic!("a fresh probe must not spawn any commands") }
            ),
            missing
        );
        assert_eq!(
            cached_tool_probe(&mut cache, now + TOOL_PROBE_TTL, || installed.clone()),
            installed
        );
        assert_eq!(
            cached_tool_probe(
                &mut cache,
                now + TOOL_PROBE_TTL * 2 + Duration::from_secs(1),
                || { missing.clone() }
            ),
            missing
        );
    }

    #[test]
    fn invalidating_tools_clears_the_cache_for_all_state_clones() {
        let state = ServerCreatorState::default();
        let clone = state.clone();
        let now = Instant::now();
        let mut cache = state.tools.lock().unwrap();
        cached_tool_probe(&mut cache, now, || ToolProbe {
            bun_path: None,
            git_available: false,
        });
        drop(cache);

        invalidate_tool_probe(&clone).unwrap();
        let mut cache = state.tools.lock().unwrap();
        assert!(cache.is_none());
        let refreshed = cached_tool_probe(&mut cache, now, || ToolProbe {
            bun_path: Some(PathBuf::from("/new/bin/bun")),
            git_available: true,
        });
        assert_eq!(
            refreshed.bun_path.as_deref(),
            Some(Path::new("/new/bin/bun"))
        );
        assert!(refreshed.git_available);
    }

    fn unique_temp_root(name: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system time should be after unix epoch")
            .as_nanos();
        std::env::temp_dir().join(format!(
            "memeover-server-creator-{name}-{}-{nanos}",
            std::process::id()
        ))
    }

    #[cfg(unix)]
    fn create_synthetic_bun(bin_dir: &Path, version: &str) -> PathBuf {
        use std::os::unix::fs::PermissionsExt;

        fs::create_dir_all(bin_dir).expect("bin directory should be created");
        let executable = bin_dir.join("bun");
        fs::write(
            &executable,
            format!(
                "#!/bin/sh\nif [ \"$1\" = --version ]; then\nprintf '%s\\n' '{version}'\nelse\nprintf '%s %s\\n' '{version}' \"$1\"\nif [ \"$1\" = run ]; then bun --version; fi\nfi\n"
            ),
        )
        .expect("synthetic Bun should be written");
        fs::set_permissions(&executable, fs::Permissions::from_mode(0o755))
            .expect("synthetic Bun should be executable");
        executable.canonicalize().unwrap()
    }

    #[cfg(unix)]
    #[test]
    fn validated_bun_is_used_for_install_and_start_with_an_older_home_installation() {
        let root = unique_temp_root("bun-two-installations");
        let supported = create_synthetic_bun(&root.join("path-bin"), "1.4.5");
        let old_home = create_synthetic_bun(&root.join("home/.bun/bin"), "1.3.12");
        let search_path = env::join_paths([supported.parent().unwrap()]).unwrap();
        let selected = bun_command_from(&search_path, Some(old_home.clone()))
            .expect("the supported PATH installation should be selected");
        assert_eq!(selected, supported);
        assert!(selected.is_absolute());

        // Changing cwd must not change the executable used by installation.
        let state = ServerCreatorState::default();
        run_logged(&state, &selected, &["install"], old_home.parent()).unwrap();
        assert!(state
            .logs
            .lock()
            .unwrap()
            .iter()
            .any(|line| line == "1.4.5 install"));

        // Even with an older runtime first, the bot and its nested commands use
        // the validated installation. No process-wide PATH or HOME is changed.
        let child_path =
            env::join_paths([old_home.parent().unwrap(), supported.parent().unwrap()]).unwrap();
        let mut command = new_command(&selected);
        command
            .args(["run", "src/index.ts"])
            .current_dir(old_home.parent().unwrap());
        append_bun_path(&mut command, &selected, &child_path);
        let output = command.output().expect("selected Bun should start");
        assert!(output.status.success());
        assert_eq!(
            String::from_utf8_lossy(&output.stdout),
            "1.4.5 run\n1.4.5\n"
        );

        fs::remove_dir_all(root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn bun_resolution_checks_fallback_and_rejects_unsupported_installations() {
        let root = unique_temp_root("bun-fallback");
        let unsupported = create_synthetic_bun(&root.join("path-bin"), "1.3.12");
        let fallback = create_synthetic_bun(&root.join("home/.bun/bin"), "1.4.6");
        let search_path = env::join_paths([unsupported.parent().unwrap()]).unwrap();

        assert_eq!(
            bun_command_from(&search_path, Some(fallback.clone())),
            Some(fallback)
        );
        assert_eq!(bun_command_from(&search_path, Some(unsupported)), None);

        fs::remove_dir_all(root).unwrap();
    }

    fn create_synthetic_package_json(root: &Path) {
        fs::create_dir_all(bot_dir(root)).expect("bot directory should be created");
        fs::write(package_json_path(root), "{\"name\":\"@memeover/bot\"}\n")
            .expect("package json should be written");
    }

    #[test]
    fn server_creator_redacts_discord_token_shapes() {
        let fake_token = "aaaaaaaaaaaaaaaaaaaaaaaa.bbbbbb.ccccccccccccccccccccccccccccccc";
        let redacted = redact_secrets(&format!("Starting with token {fake_token}"));

        assert!(redacted.contains("[redacted]"));
        assert!(!redacted.contains(fake_token));
    }

    #[test]
    fn server_creator_redacts_token_key_value() {
        let redacted = redact_secrets("connected token=synthetic-secret ok");

        assert_eq!(redacted, "connected [redacted] ok");
    }

    #[test]
    fn server_creator_write_env_creates_bot_env_file() {
        let root = unique_temp_root("write-env");
        let req = ServerInstallRequest {
            install_dir: root.to_string_lossy().to_string(),
            discord_token: "synthetic-token".to_string(),
            discord_client_id: "123456789012345678".to_string(),
            ws_port: 3001,
            public_ws_url: "wss://example.test/ws".to_string(),
            repair: false,
        };

        write_env(&root, &req).expect("env file should be written");

        let content = fs::read_to_string(env_path(&root)).expect("env file should be readable");
        assert_eq!(
            content,
            "DISCORD_TOKEN=synthetic-token\nDISCORD_CLIENT_ID=123456789012345678\nWS_PORT=3001\nPUBLIC_WS_URL=wss://example.test/ws\n"
        );

        let _ = fs::remove_dir_all(&root);
    }

    fn write_saved_env(root: &Path, content: &str) {
        fs::create_dir_all(bot_dir(root)).unwrap();
        fs::write(env_path(root), content).unwrap();
    }

    const SAVED_ENV: &str = "# mine\nDISCORD_TOKEN=saved-token\nLOGTAIL_TOKEN=kept\nDISCORD_CLIENT_ID=123456789012345678\nWS_PORT=4000\nPUBLIC_WS_URL=ws://203.0.113.7:4000/ws\n";

    #[test]
    fn repair_without_a_token_applies_the_form_and_keeps_the_rest() {
        let root = unique_temp_root("repair-blank-token");
        write_saved_env(&root, SAVED_ENV);
        let mut req = ServerInstallRequest {
            discord_token: " ".into(),
            discord_client_id: String::new(),
            ws_port: 4100,
            public_ws_url: "wss://new.example/ws".into(),
            repair: true,
            ..request()
        };

        complete_repair(&root, &mut req).unwrap();
        validate_install_request(&req).unwrap();
        write_env(&root, &req).unwrap();

        assert_eq!(
            fs::read_to_string(env_path(&root)).unwrap(),
            "# mine\nDISCORD_TOKEN=saved-token\nLOGTAIL_TOKEN=kept\nDISCORD_CLIENT_ID=123456789012345678\nWS_PORT=4100\nPUBLIC_WS_URL=wss://new.example/ws\n"
        );
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn repair_with_a_new_token_never_writes_the_placeholder_address() {
        let root = unique_temp_root("repair-placeholder");
        write_saved_env(&root, SAVED_ENV);
        let mut req = ServerInstallRequest {
            discord_token: "new-token".into(),
            ws_port: 4000,
            public_ws_url: "ws://YOUR_PUBLIC_IP:3001/ws".into(),
            repair: true,
            ..request()
        };
        assert!(validate_install_request(&req).is_err());

        complete_repair(&root, &mut req).unwrap();
        validate_install_request(&req).unwrap();
        assert_eq!(req.public_ws_url, "ws://203.0.113.7:4000/ws");
        assert_eq!(req.discord_token, "new-token");

        // A first installation keeps nothing from a file already there.
        let mut install = ServerInstallRequest {
            discord_token: String::new(),
            ..request()
        };
        complete_repair(&root, &mut install).unwrap();
        assert!(install.discord_token.is_empty());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn status_shares_the_saved_configuration_without_the_token() {
        let root = unique_temp_root("saved-config");
        assert_eq!(saved_config(&root), None);
        write_saved_env(&root, SAVED_ENV);
        let json = serde_json::to_string(&saved_config(&root)).unwrap();
        assert_eq!(
            json,
            r#"{"discordClientId":"123456789012345678","wsPort":4000,"publicWsUrl":"ws://203.0.113.7:4000/ws"}"#
        );
        write_saved_env(
            &root,
            "WS_PORT=oops\nPUBLIC_WS_URL=\"wss://quoted.example/ws\"\n",
        );
        let config = saved_config(&root).unwrap();
        assert_eq!(config.ws_port, None);
        assert_eq!(
            config.public_ws_url.as_deref(),
            Some("wss://quoted.example/ws")
        );
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn server_creator_rejects_package_without_metadata() {
        let root = unique_temp_root("metadata-missing");
        create_synthetic_package_json(&root);

        let error = ensure_managed_install(&root).expect_err("missing metadata should be rejected");

        assert_eq!(error, UNMANAGED_INSTALL_ERROR);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn server_creator_rejects_wrong_repo_metadata() {
        let root = unique_temp_root("metadata-wrong-repo");
        create_synthetic_package_json(&root);
        let metadata = InstallMetadata {
            managed_by: INSTALL_METADATA_MANAGED_BY.to_string(),
            repo_url: "https://example.test/not-memeover".to_string(),
        };
        fs::write(
            install_metadata_path(&root),
            serde_json::to_string_pretty(&metadata).expect("metadata should serialize"),
        )
        .expect("metadata should be written");

        let error =
            ensure_managed_install(&root).expect_err("wrong repo metadata should be rejected");

        assert_eq!(error, UNMANAGED_INSTALL_ERROR);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn server_creator_accepts_valid_metadata() {
        let root = unique_temp_root("metadata-valid");
        create_synthetic_package_json(&root);
        write_install_metadata(&root).expect("metadata should be written");

        ensure_managed_install(&root).expect("valid metadata should be accepted");

        let _ = fs::remove_dir_all(&root);
    }

    fn request() -> ServerInstallRequest {
        ServerInstallRequest {
            install_dir: String::new(),
            discord_token: "synthetic".into(),
            discord_client_id: "12345678901234567".into(),
            ws_port: 3001,
            public_ws_url: "wss://example.test/ws".into(),
            repair: false,
        }
    }
    #[test]
    fn token_shape_boundaries() {
        for (a, b, c, valid) in [
            (19, 5, 25, false),
            (20, 4, 25, false),
            (20, 5, 24, false),
            (20, 5, 25, true),
            (20, 10, 25, true),
            (20, 11, 25, false),
        ] {
            assert_eq!(
                looks_like_discord_token(&format!(
                    "{}.{}.{}",
                    "a".repeat(a),
                    "b".repeat(b),
                    "c".repeat(c)
                )),
                valid
            );
        }
        for value in [
            "aaaaaaaaaaaaaaaaaaaa.bbbbb.ccccccccccccccccccccccccc.extra",
            "aaaaaaaaaaaaaaaaaaa+.bbbbb.ccccccccccccccccccccccccc",
            "aaaaaaaaaaaaaaaaaaaa..ccccccccccccccccccccccccc",
        ] {
            assert!(!looks_like_discord_token(value));
        }
    }
    #[test]
    fn redaction_key_is_case_insensitive() {
        assert!(should_redact("TOKEN=x"));
        assert!(should_redact("Token=x"));
        assert!(!should_redact("hello"));
    }
    #[test]
    fn log_ring_drops_oldest_and_redacts() {
        let logs = Arc::new(Mutex::new(VecDeque::new()));
        for i in 0..501 {
            push_log_to(&logs, format!("line-{i}"));
        }
        {
            let entries = logs.lock().unwrap();
            assert_eq!(entries.len(), 500);
            assert_eq!(entries.front().unwrap(), "line-1");
        }
        push_log_to(
            &logs,
            "aaaaaaaaaaaaaaaaaaaa.bbbbb.ccccccccccccccccccccccccc",
        );
        assert_eq!(logs.lock().unwrap().back().unwrap(), "[redacted]");
    }
    #[test]
    fn runtime_request_checks_port_and_ws_prefix() {
        let mut req = request();
        req.ws_port = 0;
        assert!(validate_runtime_request(&req).is_err());
        req.ws_port = 1;
        for (url, valid) in [
            ("http://example.test", false),
            ("ws://example.test", true),
            ("wss://example.test", true),
        ] {
            req.public_ws_url = url.into();
            assert_eq!(validate_runtime_request(&req).is_ok(), valid);
        }
    }
    #[test]
    fn install_request_checks_token_and_snowflake() {
        let mut req = request();
        req.discord_token = "  ".into();
        assert!(validate_install_request(&req).is_err());
        req.discord_token = "synthetic".into();
        for id in ["1".repeat(16), "1".repeat(21), "a".repeat(17)] {
            req.discord_client_id = id;
            assert!(validate_install_request(&req).is_err());
        }
        req.discord_client_id = "  12345678901234567  ".into();
        assert!(validate_install_request(&req).is_ok());
    }
}
