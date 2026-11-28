use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager};
use tiny_http::{Header, Method, Response, Server};

use super::{broker::valid_secret, LoginError};

const SESSION_FORMAT: &[u8] = b"memeover-discord-session-v1\n";
const CONSENT_TIMEOUT: Duration = Duration::from_secs(5 * 60);
const CALLBACK_PREFIX: &str = "/discord-login/callback?code=";
const BROWSER_MESSAGE: &str = "Return to MemeOver. You can close this tab.\n\nRevenez dans MemeOver. Vous pouvez fermer cet onglet.";

#[derive(Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub origin: String,
    pub request_id: String,
    pub token: String,
}

impl Session {
    fn path(app: &AppHandle) -> Result<PathBuf, LoginError> {
        Ok(app
            .path()
            .app_data_dir()
            .map_err(|_| LoginError::Storage)?
            .join("discord-login.session"))
    }

    pub fn load(app: &AppHandle, origin: &str) -> Result<Option<Self>, LoginError> {
        Self::load_file(&Self::path(app)?, origin)
    }

    fn load_file(path: &Path, origin: &str) -> Result<Option<Self>, LoginError> {
        let bytes = match fs::read(path) {
            Ok(bytes) => bytes,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(_) => return Err(LoginError::Storage),
        };
        let payload = bytes
            .strip_prefix(SESSION_FORMAT)
            .ok_or(LoginError::Storage)?;
        let session: Self = serde_json::from_slice(payload).map_err(|_| LoginError::Storage)?;
        Ok((session.origin == origin && valid_secret(&session.token)).then_some(session))
    }

    pub fn save(&self, app: &AppHandle) -> Result<(), LoginError> {
        self.save_file(&Self::path(app)?)
            .map_err(|_| LoginError::Storage)
    }

    fn save_file(&self, path: &Path) -> io::Result<()> {
        let directory = path.parent().ok_or(io::ErrorKind::InvalidInput)?;
        fs::create_dir_all(directory)?;
        // NamedTempFile opens with restrictive permissions on Unix and replaces atomically.
        let mut temporary = tempfile::NamedTempFile::new_in(directory)?;
        temporary.write_all(SESSION_FORMAT)?;
        serde_json::to_writer(&mut temporary, self)?;
        temporary.flush()?;
        temporary.as_file().sync_all()?;
        temporary.persist(path).map_err(|error| error.error)?;
        Ok(())
    }

    pub fn remove(app: &AppHandle) -> Result<(), LoginError> {
        match fs::remove_file(Self::path(app)?) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
            Err(_) => Err(LoginError::Storage),
        }
    }
}

pub struct Loopback {
    server: Server,
    pub port: u16,
}

impl Loopback {
    pub fn bind() -> Result<Self, LoginError> {
        let server = Server::http("127.0.0.1:0").map_err(|_| LoginError::Unavailable)?;
        let port = server
            .server_addr()
            .to_ip()
            .ok_or(LoginError::Unavailable)?
            .port();
        Ok(Self { server, port })
    }

    pub fn receive(self, cancelled: &AtomicBool) -> Result<String, LoginError> {
        let deadline = Instant::now() + CONSENT_TIMEOUT;
        let host = format!("127.0.0.1:{}", self.port);
        while Instant::now() < deadline {
            if cancelled.load(Ordering::Relaxed) {
                return Err(LoginError::Cancelled);
            }
            let Some(request) = self
                .server
                .recv_timeout(Duration::from_millis(150))
                .map_err(|_| LoginError::Unavailable)?
            else {
                continue;
            };
            let correct_host = request
                .headers()
                .iter()
                .any(|header| header.field.equiv("Host") && header.value.as_str() == host);
            let code =
                callback_code(request.method(), correct_host, request.url()).map(str::to_owned);
            let (status, message) = if code.is_some() {
                (200, BROWSER_MESSAGE)
            } else {
                (404, "Not found")
            };
            let mut response = Response::from_string(message).with_status_code(status);
            for (field, value) in [
                ("Cache-Control", "no-store"),
                ("Referrer-Policy", "no-referrer"),
                ("Content-Security-Policy", "default-src 'none'"),
            ] {
                if let Ok(header) = Header::from_bytes(field, value) {
                    response.add_header(header);
                }
            }
            let _ = request.respond(response);
            if let Some(code) = code {
                return Ok(code);
            }
        }
        Err(LoginError::Expired)
    }
}

fn callback_code<'a>(method: &Method, correct_host: bool, path: &'a str) -> Option<&'a str> {
    if *method != Method::Get || !correct_host {
        return None;
    }
    path.strip_prefix(CALLBACK_PREFIX)
        .filter(|value| valid_secret(value))
}

pub fn challenge(verifier: &str) -> String {
    hex::encode(Sha256::digest(verifier.as_bytes()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn callback_requires_get_on_the_exact_loopback_host_path_and_opaque_code() {
        let code = "a".repeat(64);
        let path = format!("{CALLBACK_PREFIX}{code}");
        assert_eq!(
            callback_code(&Method::Get, true, &path),
            Some(code.as_str())
        );
        assert_eq!(callback_code(&Method::Post, true, &path), None);
        assert_eq!(callback_code(&Method::Get, false, &path), None);
        assert_eq!(callback_code(&Method::Get, true, "/favicon.ico"), None);
        assert_eq!(
            callback_code(&Method::Get, true, &format!("{path}&code={code}")),
            None
        );
    }

    #[test]
    fn persists_only_an_origin_scoped_session() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("discord-login.session");
        let origin = "https://official.example";
        assert!(Session::load_file(&path, origin).unwrap().is_none());
        let mut session = Session {
            origin: origin.into(),
            request_id: "first".into(),
            token: "a".repeat(64),
        };
        session.save_file(&path).unwrap();
        let file = fs::read(&path).unwrap();
        // The webview's generic Tauri Store plugin only loads JSON object files.
        assert!(
            serde_json::from_slice::<serde_json::Map<String, serde_json::Value>>(&file).is_err()
        );
        assert!(Session::load_file(&path, origin).unwrap().unwrap() == session);
        assert!(Session::load_file(&path, "https://other.example")
            .unwrap()
            .is_none());
        session.request_id = "second".into();
        session.save_file(&path).unwrap();
        assert!(Session::load_file(&path, origin).unwrap().unwrap() == session);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(
                fs::metadata(&path).unwrap().permissions().mode() & 0o777,
                0o600
            );
        }
    }
}
