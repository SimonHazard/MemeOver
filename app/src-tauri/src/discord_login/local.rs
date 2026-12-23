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
use tiny_http::{HTTPVersion, Header, Method, Request, Response, Server};

use super::{
    broker::valid_secret,
    page::{render_final_chunk, render_initial_chunk, CallbackOutcome, Locale, Theme, HTML_CSP},
    LoginError,
};

const SESSION_FORMAT: &[u8] = b"memeover-discord-session-v1\n";
const CONSENT_TIMEOUT: Duration = Duration::from_secs(5 * 60);
const CALLBACK_PREFIX: &str = "/discord-login/callback?code=";

#[cfg_attr(test, derive(Debug))]
#[derive(Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub origin: String,
    pub request_id: String,
    pub token: String,
}

#[cfg_attr(test, derive(Debug, PartialEq))]
pub enum StoredSession {
    None,
    Current(Session),
    // Drops the legacy secret so a retired official origin's token can never be replayed.
    LegacyOfficial,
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

    pub fn inspect(
        app: &AppHandle,
        origin: &str,
        legacy_origins: &[String],
    ) -> Result<StoredSession, LoginError> {
        Self::inspect_file(&Self::path(app)?, origin, legacy_origins)
    }

    fn load_file(path: &Path, origin: &str) -> Result<Option<Self>, LoginError> {
        Ok(match Self::inspect_file(path, origin, &[])? {
            StoredSession::Current(session) => Some(session),
            StoredSession::None | StoredSession::LegacyOfficial => None,
        })
    }

    fn inspect_file(
        path: &Path,
        origin: &str,
        legacy_origins: &[String],
    ) -> Result<StoredSession, LoginError> {
        let bytes = match fs::read(path) {
            Ok(bytes) => bytes,
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                return Ok(StoredSession::None);
            }
            Err(_) => return Err(LoginError::Storage),
        };
        let payload = bytes
            .strip_prefix(SESSION_FORMAT)
            .ok_or(LoginError::Storage)?;
        let session: Self = serde_json::from_slice(payload).map_err(|_| LoginError::Storage)?;
        if !valid_secret(&session.token) {
            return Ok(StoredSession::None);
        }
        if session.origin == origin {
            return Ok(StoredSession::Current(session));
        }
        if legacy_origins
            .iter()
            .any(|legacy| legacy == &session.origin)
        {
            return Ok(StoredSession::LegacyOfficial);
        }
        Ok(StoredSession::None)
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

pub struct CallbackHandoff {
    pub code: String,
    pub responder: CallbackResponder,
}

pub struct CallbackResponder {
    writer: Option<Box<dyn Write + Send + 'static>>,
    chunked: bool,
    locale: Locale,
}

impl CallbackResponder {
    fn start(request: Request, locale: Locale, theme: Theme) -> Self {
        let chunked = *request.http_version() >= HTTPVersion(1, 1);
        let mut writer = request.into_writer();
        let initial = render_initial_chunk(locale, theme);
        let write_result = write_initial_response(&mut *writer, chunked, &initial);
        Self {
            writer: write_result.ok().map(|()| writer),
            chunked,
            locale,
        }
    }

    pub fn finish(mut self, outcome: CallbackOutcome) {
        self.write_final(outcome);
    }

    fn write_final(&mut self, outcome: CallbackOutcome) {
        let Some(mut writer) = self.writer.take() else {
            return;
        };
        let chunk = render_final_chunk(self.locale, outcome);
        let _ = write_body_chunk(&mut *writer, self.chunked, chunk.as_bytes());
        if self.chunked {
            let _ = writer.write_all(b"0\r\n\r\n");
        }
        let _ = writer.flush();
    }
}

impl Drop for CallbackResponder {
    fn drop(&mut self) {
        // Never leave the browser tab hanging if the login task aborts before finish().
        self.write_final(CallbackOutcome::Failed);
    }
}

fn write_initial_response(writer: &mut dyn Write, chunked: bool, body: &str) -> io::Result<()> {
    let status = if chunked {
        "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n"
    } else {
        "HTTP/1.0 200 OK\r\n"
    };
    writer.write_all(status.as_bytes())?;
    write!(
        writer,
        "Content-Type: text/html; charset=utf-8\r\n\
         Cache-Control: no-store\r\n\
         Referrer-Policy: no-referrer\r\n\
         X-Content-Type-Options: nosniff\r\n\
         Content-Security-Policy: {HTML_CSP}\r\n\
         Connection: close\r\n\r\n"
    )?;
    write_body_chunk(writer, chunked, body.as_bytes())?;
    writer.flush()
}

fn write_body_chunk(writer: &mut dyn Write, chunked: bool, bytes: &[u8]) -> io::Result<()> {
    if bytes.is_empty() {
        return Ok(());
    }
    if chunked {
        write!(writer, "{:x}\r\n", bytes.len())?;
        writer.write_all(bytes)?;
        writer.write_all(b"\r\n")?;
    } else {
        writer.write_all(bytes)?;
    }
    Ok(())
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

    pub fn receive(
        self,
        cancelled: &AtomicBool,
        app_locale: Option<Locale>,
        theme: Theme,
    ) -> Result<CallbackHandoff, LoginError> {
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
            if let Some(code) = code {
                let locale = Locale::resolve(app_locale, &request);
                let responder = CallbackResponder::start(request, locale, theme);
                return Ok(CallbackHandoff { code, responder });
            }
            let mut response = Response::from_string("Not found").with_status_code(404);
            for (field, value) in [
                ("Cache-Control", "no-store"),
                ("Referrer-Policy", "no-referrer"),
                ("X-Content-Type-Options", "nosniff"),
                ("Content-Security-Policy", "default-src 'none'"),
            ] {
                if let Ok(header) = Header::from_bytes(field, value) {
                    response.add_header(header);
                }
            }
            let _ = request.respond(response);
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
    use std::io::Read;
    use std::net::TcpStream;
    use std::thread;

    fn read_until(stream: &mut TcpStream, needle: &str) -> String {
        let mut buf = Vec::new();
        let mut tmp = [0u8; 4096];
        loop {
            let read = stream.read(&mut tmp).unwrap();
            assert!(read > 0, "unexpected EOF before finding {needle:?}");
            buf.extend_from_slice(&tmp[..read]);
            let text = String::from_utf8_lossy(&buf);
            if text.contains(needle) {
                return text.into_owned();
            }
        }
    }

    #[test]
    fn streams_initial_card_immediately_then_final_outcome() {
        let loopback = Loopback::bind().unwrap();
        let port = loopback.port;
        let code = "b".repeat(64);
        let expected_code = code.clone();

        let (ready_tx, ready_rx) = std::sync::mpsc::channel();
        let (finish_tx, finish_rx) = std::sync::mpsc::channel();
        let server_thread = thread::spawn(move || {
            let cancelled = AtomicBool::new(false);
            let handoff = loopback
                .receive(&cancelled, None, Theme::System)
                .expect("callback handoff");
            assert_eq!(handoff.code, expected_code);
            ready_tx.send(()).unwrap();
            let outcome = finish_rx.recv().unwrap();
            handoff.responder.finish(outcome);
        });

        let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(2)))
            .unwrap();
        write!(
            stream,
            "GET {CALLBACK_PREFIX}{code} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nAccept-Language: fr-FR,fr;q=0.9\r\n\r\n"
        )
        .unwrap();
        stream.flush().unwrap();

        ready_rx.recv().unwrap();

        // Read the first flushed chunk BEFORE finish() is signalled.
        let first_text = read_until(&mut stream, "Retour dans MemeOver");
        assert!(first_text.starts_with("HTTP/1.1 200 OK\r\n"));
        assert!(first_text.contains("Transfer-Encoding: chunked\r\n"));
        assert!(first_text.contains("Content-Type: text/html; charset=utf-8\r\n"));
        assert!(first_text.contains("Cache-Control: no-store\r\n"));
        assert!(first_text.contains("Referrer-Policy: no-referrer\r\n"));
        assert!(first_text.contains(&format!("Content-Security-Policy: {HTML_CSP}\r\n")));
        assert!(!first_text.contains("Connexion réussie !"));

        // Now complete the exchange with Success and read through the chunked terminator.
        finish_tx.send(CallbackOutcome::Success).unwrap();
        let rest_text = read_until(&mut stream, "0\r\n\r\n");
        assert!(rest_text.contains(".card-pending{display:none}"));
        assert!(rest_text.contains("Connexion réussie !"));
        assert!(rest_text.ends_with("0\r\n\r\n"));
        assert!(!rest_text.contains(&code));

        server_thread.join().unwrap();
    }

    #[test]
    fn responder_drop_closes_stream_with_error_card() {
        let loopback = Loopback::bind().unwrap();
        let port = loopback.port;
        let code = "c".repeat(64);
        let server_thread = thread::spawn(move || {
            let cancelled = AtomicBool::new(false);
            let handoff = loopback
                .receive(&cancelled, Some(Locale::En), Theme::Light)
                .expect("callback handoff");
            drop(handoff.responder);
        });

        let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(2)))
            .unwrap();
        write!(
            stream,
            "GET {CALLBACK_PREFIX}{code} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
        )
        .unwrap();
        stream.flush().unwrap();

        let mut response = String::new();
        stream.read_to_string(&mut response).unwrap();
        assert!(response.contains(r#"lang="en" data-theme="light""#));
        assert!(response.contains("Sign-in didn’t complete"));
        assert!(response.ends_with("0\r\n\r\n"));

        server_thread.join().unwrap();
    }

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

    #[test]
    fn detects_only_valid_legacy_official_sessions_without_returning_their_secret() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("discord-login.session");
        let current = "https://bot.memeover.app";
        let legacy = vec!["https://bot-memeover.simonhazard.com".to_string()];

        assert_eq!(
            Session::inspect_file(&path, current, &legacy).unwrap(),
            StoredSession::None
        );

        let old_session = Session {
            origin: legacy[0].clone(),
            request_id: "legacy-req".into(),
            token: "a".repeat(64),
        };
        old_session.save_file(&path).unwrap();
        assert_eq!(
            Session::inspect_file(&path, current, &legacy).unwrap(),
            StoredSession::LegacyOfficial
        );
        assert!(Session::load_file(&path, current).unwrap().is_none());

        let invalid_token = Session {
            origin: legacy[0].clone(),
            request_id: "legacy-bad".into(),
            token: "not-a-valid-secret".into(),
        };
        invalid_token.save_file(&path).unwrap();
        assert_eq!(
            Session::inspect_file(&path, current, &legacy).unwrap(),
            StoredSession::None
        );

        let unrelated_origin = Session {
            origin: "https://other.example".into(),
            request_id: "other-req".into(),
            token: "b".repeat(64),
        };
        unrelated_origin.save_file(&path).unwrap();
        assert_eq!(
            Session::inspect_file(&path, current, &legacy).unwrap(),
            StoredSession::None
        );

        let new_session = Session {
            origin: current.into(),
            request_id: "current-req".into(),
            token: "c".repeat(64),
        };
        new_session.save_file(&path).unwrap();
        assert_eq!(
            Session::inspect_file(&path, current, &legacy).unwrap(),
            StoredSession::Current(new_session)
        );
    }
}
