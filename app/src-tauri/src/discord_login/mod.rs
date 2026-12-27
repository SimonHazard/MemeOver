mod broker;
mod local;
mod page;

use broker::{Account, Broker, Connection, DirectMeme, Exchange, Guilds, Presence};
use page::{CallbackOutcome, Locale, Theme};
use serde::{Deserialize, Serialize};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use tauri_plugin_opener::OpenerExt;

use self::local::{Loopback, Session, StoredSession};

const LOGIN_EVENT: &str = "discord-login-progress";
/// Tells the overlay to ask again who it is: the session was opened, closed or refused.
const SESSION_EVENT: &str = "discord-session-changed";

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum LoginError {
    Disabled,
    InvalidRequest,
    InvalidReturn,
    AccessDenied,
    SessionExpired,
    NotMember,
    NeedsSetup,
    DiscordUnavailable,
    ServiceUnavailable,
    RateLimited,
    ConnectionClosed,
    RecipientOffline,
    MediaUnavailable,
    Paused,
    Unavailable,
    Storage,
    Expired,
    Cancelled,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum LoginStatus {
    Disabled,
    Available,
    SignedIn,
    LegacySession,
}

#[derive(Clone, Serialize)]
#[serde(tag = "stage", rename_all = "snake_case")]
enum Progress {
    BrowserOpened,
    Returned,
    Failed { error: LoginError },
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LoginEvent<'a> {
    request_id: &'a str,
    #[serde(flatten)]
    progress: Progress,
}

struct Pending {
    id: String,
    cancelled: Arc<AtomicBool>,
    exchange: Option<Exchange>,
}

impl Pending {
    fn cancel(self) -> Option<Exchange> {
        self.cancelled.store(true, Ordering::Relaxed);
        self.exchange
    }
}

#[derive(Default)]
pub struct DiscordLoginState(Mutex<Option<Pending>>);

impl DiscordLoginState {
    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Option<Pending>>, LoginError> {
        self.0.lock().map_err(|_| LoginError::Unavailable)
    }
}

fn resolve_status(stored: StoredSession, enabled: bool) -> LoginStatus {
    match stored {
        StoredSession::Current(_) => LoginStatus::SignedIn,
        StoredSession::LegacyOfficial if enabled => LoginStatus::LegacySession,
        StoredSession::None if enabled => LoginStatus::Available,
        StoredSession::LegacyOfficial | StoredSession::None => LoginStatus::Disabled,
    }
}

#[tauri::command]
pub async fn discord_login_status(app: AppHandle) -> Result<LoginStatus, LoginError> {
    let broker = Broker::official()?;
    match Session::inspect(&app, &broker.origin, &broker.legacy_origins)? {
        StoredSession::Current(_) => Ok(LoginStatus::SignedIn),
        stored => Ok(resolve_status(stored, broker.capability().await?.enabled)),
    }
}

#[tauri::command]
pub fn discord_login_start(
    window: WebviewWindow,
    state: State<'_, DiscordLoginState>,
    request_id: String,
    locale: Option<String>,
    theme: Option<String>,
) -> Result<(), LoginError> {
    if request_id.len() != 36
        || !request_id
            .bytes()
            .all(|byte| byte.is_ascii_hexdigit() || byte == b'-')
    {
        return Err(LoginError::InvalidRequest);
    }
    let broker = Broker::official()?;
    let cancelled = Arc::new(AtomicBool::new(false));
    let mut attempt = state.lock()?;
    if Session::load(window.app_handle(), &broker.origin)?.is_some() {
        return Err(LoginError::InvalidRequest);
    }
    // The page that started the previous attempt may have reloaded and can no longer finish it.
    if let Some(exchange) = attempt.take().and_then(Pending::cancel) {
        let broker = Broker::official()?;
        tauri::async_runtime::spawn(async move {
            let _ = broker.revoke(&exchange.token).await;
        });
    }
    *attempt = Some(Pending {
        id: request_id.clone(),
        cancelled: cancelled.clone(),
        exchange: None,
    });
    let app_locale = Locale::from_app(locale.as_deref());
    let app_theme = Theme::from_app(theme.as_deref());
    tauri::async_runtime::spawn(login(
        window, broker, request_id, cancelled, app_locale, app_theme,
    ));
    Ok(())
}

fn progress(window: &WebviewWindow, request_id: &str, progress: Progress) {
    let _ = window.emit_to(
        window.label(),
        LOGIN_EVENT,
        LoginEvent {
            request_id,
            progress,
        },
    );
}

async fn login(
    window: WebviewWindow,
    broker: Broker,
    request_id: String,
    cancelled: Arc<AtomicBool>,
    locale: Option<Locale>,
    theme: Theme,
) {
    let mut result =
        receive_exchange(&window, &broker, &request_id, cancelled, locale, theme).await;
    let state = window.state::<DiscordLoginState>();
    // Recheck ownership after network and browser work. A stale return may only be revoked.
    let event = state.lock().ok().and_then(|mut current| {
        let pending = current
            .as_mut()
            .filter(|pending| pending.id == request_id)?;
        let event = match &result {
            Ok(_) => Progress::Returned,
            Err(error) => Progress::Failed { error: *error },
        };
        match std::mem::replace(&mut result, Err(LoginError::Cancelled)) {
            Ok(exchange) => pending.exchange = Some(exchange),
            Err(_) => *current = None,
        }
        Some(event)
    });
    if let Some(event) = event {
        progress(&window, &request_id, event);
    } else if let Ok(exchange) = result {
        let _ = broker.revoke(&exchange.token).await;
    }
}

async fn receive_exchange(
    window: &WebviewWindow,
    broker: &Broker,
    request_id: &str,
    cancelled: Arc<AtomicBool>,
    locale: Option<Locale>,
    theme: Theme,
) -> Result<Exchange, LoginError> {
    let loopback = Loopback::bind()?;
    let mut random = [0; 32];
    getrandom::fill(&mut random).map_err(|_| LoginError::Unavailable)?;
    let verifier = hex::encode(random);
    let authorization = broker
        .authorize(loopback.port, local::challenge(&verifier))
        .await?;
    if cancelled.load(Ordering::Relaxed) {
        return Err(LoginError::Cancelled);
    }
    window
        .opener()
        .open_url(authorization.to_string(), None::<&str>)
        .map_err(|_| LoginError::Unavailable)?;
    progress(window, request_id, Progress::BrowserOpened);
    let handoff = {
        let cancelled = cancelled.clone();
        tauri::async_runtime::spawn_blocking(move || loopback.receive(&cancelled, locale, theme))
            .await
            .map_err(|_| LoginError::Unavailable)??
    };
    if !cancelled.load(Ordering::Relaxed) {
        crate::settings_window::focus(window);
    }
    let result = broker.exchange(handoff.code, verifier).await;
    let outcome = if cancelled.load(Ordering::Relaxed) {
        CallbackOutcome::Cancelled
    } else {
        match &result {
            Ok(_) => CallbackOutcome::Success,
            Err(LoginError::AccessDenied | LoginError::Cancelled) => CallbackOutcome::Cancelled,
            Err(_) => CallbackOutcome::Failed,
        }
    };
    let responder = handoff.responder;
    let _ = tauri::async_runtime::spawn_blocking(move || responder.finish(outcome)).await;
    result
}

#[tauri::command]
pub fn discord_login_commit(
    app: AppHandle,
    state: State<'_, DiscordLoginState>,
    request_id: String,
) -> Result<Account, LoginError> {
    let mut current = state.lock()?;
    let candidate = current
        .as_ref()
        .filter(|pending| pending.id == request_id)
        .and_then(|pending| pending.exchange.as_ref())
        .ok_or(LoginError::Cancelled)?;
    let broker = Broker::official()?;
    let session = Session {
        origin: broker.origin,
        request_id,
        token: candidate.token.clone(),
    };
    session.save(&app)?;
    let _ = app.emit(SESSION_EVENT, ());
    let account = candidate.account.clone();
    *current = None;
    Ok(account)
}

#[tauri::command]
pub fn discord_login_cancel(
    app: AppHandle,
    state: State<'_, DiscordLoginState>,
    request_id: String,
) -> Result<(), LoginError> {
    let mut current = state.lock()?;
    let broker = Broker::official()?;
    let token = match current.as_ref() {
        Some(pending) if pending.id == request_id => current
            .take()
            .and_then(Pending::cancel)
            .map(|exchange| exchange.token),
        _ => {
            // The UI can cancel while the commit reply is in flight.
            let session = Session::load(&app, &broker.origin)?
                .filter(|session| session.request_id == request_id);
            if let Some(session) = session {
                Session::remove(&app)?;
                let _ = app.emit(SESSION_EVENT, ());
                Some(session.token)
            } else {
                None
            }
        }
    };
    if let Some(token) = token {
        tauri::async_runtime::spawn(async move {
            let _ = broker.revoke(&token).await;
        });
    }
    Ok(())
}

fn clear_current(app: &AppHandle, session: &Session) -> Result<(), LoginError> {
    let state = app.state::<DiscordLoginState>();
    let _current = state.lock()?;
    if Session::load(app, &session.origin)?.as_ref() == Some(session) {
        Session::remove(app)?;
        let _ = app.emit(SESSION_EVENT, ());
    }
    Ok(())
}

fn use_session<T>(
    app: &AppHandle,
    session: &Session,
    result: Result<T, LoginError>,
) -> Result<T, LoginError> {
    if matches!(result, Err(LoginError::SessionExpired)) {
        clear_current(app, session)?;
    }
    result
}

#[tauri::command]
pub async fn discord_login_guilds(app: AppHandle) -> Result<Guilds, LoginError> {
    let broker = Broker::official()?;
    let session = Session::load(&app, &broker.origin)?.ok_or(LoginError::SessionExpired)?;
    use_session(&app, &session, broker.guilds(&session.token).await)
}

#[tauri::command]
pub async fn discord_login_connect(
    app: AppHandle,
    guild_id: String,
) -> Result<Connection, LoginError> {
    let broker = Broker::official()?;
    let session = Session::load(&app, &broker.origin)?.ok_or(LoginError::SessionExpired)?;
    use_session(
        &app,
        &session,
        broker.connection(guild_id, &session.token).await,
    )
}

/// Puts the signed-in person's name on the overlay's connection. The session stays on this side.
#[tauri::command]
pub async fn discord_login_presence(
    app: AppHandle,
    guild_id: String,
    connection_id: String,
) -> Result<Presence, LoginError> {
    let broker = Broker::official()?;
    let session = Session::load(&app, &broker.origin)?.ok_or(LoginError::SessionExpired)?;
    use_session(
        &app,
        &session,
        broker
            .presence(&guild_id, &connection_id, &session.token)
            .await,
    )
}

#[tauri::command]
pub async fn discord_login_send(
    app: AppHandle,
    guild_id: String,
    meme: DirectMeme,
) -> Result<(), LoginError> {
    let broker = Broker::official()?;
    let session = Session::load(&app, &broker.origin)?.ok_or(LoginError::SessionExpired)?;
    use_session(
        &app,
        &session,
        broker.send(&guild_id, &meme, &session.token).await,
    )
}

#[tauri::command]
pub async fn discord_login_logout(app: AppHandle) -> Result<(), LoginError> {
    let broker = Broker::official()?;
    let Some(session) = Session::load(&app, &broker.origin)? else {
        return Ok(());
    };
    broker.revoke(&session.token).await?;
    clear_current(&app, &session)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_stored_session_and_capability_to_login_status() {
        let current = StoredSession::Current(Session {
            origin: "https://bot.memeover.app".into(),
            request_id: "req".into(),
            token: "a".repeat(64),
        });
        assert_eq!(resolve_status(current, false), LoginStatus::SignedIn);
        assert_eq!(
            resolve_status(StoredSession::LegacyOfficial, true),
            LoginStatus::LegacySession
        );
        assert_eq!(
            resolve_status(StoredSession::LegacyOfficial, false),
            LoginStatus::Disabled
        );
        assert_eq!(
            resolve_status(StoredSession::None, true),
            LoginStatus::Available
        );
        assert_eq!(
            resolve_status(StoredSession::None, false),
            LoginStatus::Disabled
        );
        assert_eq!(
            serde_json::to_string(&LoginStatus::LegacySession).unwrap(),
            r#""legacy_session""#
        );
    }
}
