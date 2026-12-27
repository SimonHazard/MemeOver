use reqwest::{redirect, Client, Method, RequestBuilder, Response, Url};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::time::Duration;

use super::LoginError;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct OfficialBot {
    ws_url: String,
    #[serde(default)]
    legacy_ws_urls: Vec<String>,
}

#[derive(Deserialize)]
pub struct Capability {
    pub enabled: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Authorization {
    authorization_url: String,
}

#[derive(Clone, Deserialize, Serialize)]
pub struct Account {
    name: String,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Guild {
    id: String,
    name: String,
    status: GuildStatus,
    can_manage: bool,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum GuildStatus {
    Ready,
    NeedsSetup,
}

#[derive(Deserialize, Serialize)]
pub struct Guilds {
    account: Account,
    guilds: Vec<Guild>,
}

#[derive(Deserialize)]
pub struct Exchange {
    pub token: String,
    pub account: Account,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Connection {
    guild_id: String,
    token: String,
    ws_url: String,
}

/// Who the bot recognized behind an overlay connection.
#[derive(Deserialize, Serialize)]
pub struct Presence {
    id: String,
}

/// A history item for one person. The bot signs it with the sender's Discord identity.
#[derive(Deserialize, Serialize)]
#[serde(tag = "type", rename_all = "SCREAMING_SNAKE_CASE")]
pub enum DirectMeme {
    Media {
        recipient: String,
        media_url: String,
        media_type: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        width: Option<u32>,
        #[serde(skip_serializing_if = "Option::is_none")]
        height: Option<u32>,
        #[serde(skip_serializing_if = "Option::is_none")]
        text: Option<String>,
    },
    Text {
        recipient: String,
        text: String,
    },
}

#[derive(Deserialize)]
struct BrokerError {
    error: LoginError,
}

pub struct Broker {
    http: Client,
    pub origin: String,
    pub legacy_origins: Vec<String>,
    ws: Url,
    legacy_ws: Vec<Url>,
}

impl Broker {
    pub fn official() -> Result<Self, LoginError> {
        let official: OfficialBot =
            serde_json::from_str(include_str!("../../../../shared/src/official-bot.json"))
                .map_err(|_| LoginError::Unavailable)?;
        let ws = parse_official_ws(&official.ws_url)?;
        let legacy_ws = official
            .legacy_ws_urls
            .iter()
            .map(|url| parse_official_ws(url))
            .collect::<Result<Vec<_>, _>>()?;
        let origin = origin_of(&ws)?;
        let legacy_origins = legacy_ws
            .iter()
            .map(origin_of)
            .collect::<Result<Vec<_>, _>>()?
            .into_iter()
            .filter(|candidate| candidate != &origin)
            .collect();
        let http = Client::builder()
            .redirect(redirect::Policy::none())
            .timeout(Duration::from_secs(15))
            .build()
            .map_err(|_| LoginError::Unavailable)?;
        Ok(Self {
            http,
            origin,
            legacy_origins,
            ws,
            legacy_ws,
        })
    }

    fn normalize_connection_ws(&self, raw: &str) -> Result<String, LoginError> {
        let parsed = Url::parse(raw).map_err(|_| LoginError::Unavailable)?;
        if parsed == self.ws || self.legacy_ws.contains(&parsed) {
            return Ok(self.ws.to_string());
        }
        Err(LoginError::Unavailable)
    }

    fn request(&self, method: Method, path: &str) -> RequestBuilder {
        self.http
            .request(method, format!("{}/v1/discord-login{path}", self.origin))
    }

    async fn response(request: RequestBuilder) -> Result<Response, LoginError> {
        let response = request.send().await.map_err(|_| LoginError::Unavailable)?;
        if !response.status().is_success() {
            return Err(response
                .json::<BrokerError>()
                .await
                .map(|value| value.error)
                .unwrap_or(LoginError::Unavailable));
        }
        Ok(response)
    }

    async fn json<T: DeserializeOwned>(request: RequestBuilder) -> Result<T, LoginError> {
        Self::response(request)
            .await?
            .json()
            .await
            .map_err(|_| LoginError::Unavailable)
    }

    pub async fn capability(&self) -> Result<Capability, LoginError> {
        Self::json(self.request(Method::GET, "/capability")).await
    }

    pub async fn authorize(&self, port: u16, challenge: String) -> Result<Url, LoginError> {
        let response: Authorization = Self::json(
            self.request(Method::POST, "/start")
                .json(&serde_json::json!({ "port": port, "challenge": challenge })),
        )
        .await?;
        authorization_url(&response.authorization_url)
    }

    pub async fn exchange(&self, code: String, verifier: String) -> Result<Exchange, LoginError> {
        let response: Exchange = Self::json(
            self.request(Method::POST, "/exchange")
                .json(&serde_json::json!({ "code": code, "verifier": verifier })),
        )
        .await?;
        if !valid_secret(&response.token) {
            return Err(LoginError::Unavailable);
        }
        Ok(response)
    }

    pub async fn guilds(&self, token: &str) -> Result<Guilds, LoginError> {
        Self::json(self.request(Method::GET, "/guilds").bearer_auth(token)).await
    }

    pub async fn connection(
        &self,
        guild_id: String,
        token: &str,
    ) -> Result<Connection, LoginError> {
        let mut connection: Connection = Self::json(
            self.guild_request(&guild_id, "connection")?
                .bearer_auth(token),
        )
        .await?;
        if connection.guild_id != guild_id || connection.token.is_empty() {
            return Err(LoginError::Unavailable);
        }
        connection.ws_url = self.normalize_connection_ws(&connection.ws_url)?;
        Ok(connection)
    }

    fn guild_request(&self, guild_id: &str, action: &str) -> Result<RequestBuilder, LoginError> {
        if !(17..=20).contains(&guild_id.len())
            || !guild_id.bytes().all(|byte| byte.is_ascii_digit())
        {
            return Err(LoginError::InvalidRequest);
        }
        Ok(self.request(Method::POST, &format!("/guilds/{guild_id}/{action}")))
    }

    pub async fn presence(
        &self,
        guild_id: &str,
        connection_id: &str,
        token: &str,
    ) -> Result<Presence, LoginError> {
        Self::json(
            self.guild_request(guild_id, "presence")?
                .bearer_auth(token)
                .json(&serde_json::json!({ "connectionId": connection_id })),
        )
        .await
    }

    pub async fn send(
        &self,
        guild_id: &str,
        meme: &DirectMeme,
        token: &str,
    ) -> Result<(), LoginError> {
        Self::response(
            self.guild_request(guild_id, "send")?
                .bearer_auth(token)
                .json(meme),
        )
        .await?;
        Ok(())
    }

    pub async fn revoke(&self, token: &str) -> Result<(), LoginError> {
        Self::response(self.request(Method::DELETE, "/session").bearer_auth(token)).await?;
        Ok(())
    }
}

pub fn valid_secret(value: &str) -> bool {
    value.len() == 64
        && value
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}

fn parse_official_ws(value: &str) -> Result<Url, LoginError> {
    let ws = Url::parse(value).map_err(|_| LoginError::Unavailable)?;
    if ws.scheme() != "wss" || !ws.username().is_empty() || ws.password().is_some() {
        return Err(LoginError::Unavailable);
    }
    Ok(ws)
}

fn origin_of(ws: &Url) -> Result<String, LoginError> {
    let host = ws.host_str().ok_or(LoginError::Unavailable)?;
    Ok(match ws.port() {
        Some(port) => format!("https://{host}:{port}"),
        None => format!("https://{host}"),
    })
}

fn authorization_url(value: &str) -> Result<Url, LoginError> {
    let url = Url::parse(value).map_err(|_| LoginError::Unavailable)?;
    if url.scheme() == "https"
        && url.host_str() == Some("discord.com")
        && url.path() == "/oauth2/authorize"
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && url.fragment().is_none()
    {
        return Ok(url);
    }
    Err(LoginError::Unavailable)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_the_discord_authorization_endpoint() {
        assert!(authorization_url("https://discord.com/oauth2/authorize?state=example").is_ok());
        for input in [
            "http://discord.com/oauth2/authorize",
            "https://discord.com:444/oauth2/authorize",
            "https://discord.com.example/oauth2/authorize",
            "https://example@discord.com/oauth2/authorize",
            "https://discord.com/api/oauth2/authorize",
        ] {
            assert!(authorization_url(input).is_err());
        }
    }

    #[test]
    fn normalizes_official_and_legacy_bot_ws_urls() {
        let broker = Broker::official().expect("official broker config");
        assert_eq!(broker.origin, "https://bot.memeover.app");
        assert_eq!(
            broker.legacy_origins,
            vec!["https://bot-memeover.simonhazard.com"]
        );
        assert_eq!(
            broker
                .normalize_connection_ws("wss://bot.memeover.app/ws")
                .expect("current official URL"),
            "wss://bot.memeover.app/ws"
        );
        assert_eq!(
            broker
                .normalize_connection_ws("wss://bot-memeover.simonhazard.com/ws")
                .expect("legacy official URL"),
            "wss://bot.memeover.app/ws"
        );
        assert!(broker
            .normalize_connection_ws("wss://other.example/ws")
            .is_err());
    }

    #[test]
    fn direct_memes_keep_the_shape_the_bot_reads() {
        for (input, output) in [
            (
                r#"{"type":"MEDIA","recipient":"1","media_url":"u","media_type":"gif","author_id":"9"}"#,
                r#"{"type":"MEDIA","recipient":"1","media_url":"u","media_type":"gif"}"#,
            ),
            (
                r#"{"type":"MEDIA","recipient":"1","media_url":"u","media_type":"image","width":2,"height":3,"text":"t"}"#,
                r#"{"type":"MEDIA","recipient":"1","media_url":"u","media_type":"image","width":2,"height":3,"text":"t"}"#,
            ),
            (
                r#"{"type":"TEXT","recipient":"1","text":"t"}"#,
                r#"{"type":"TEXT","recipient":"1","text":"t"}"#,
            ),
        ] {
            let meme: DirectMeme = serde_json::from_str(input).unwrap();
            assert_eq!(serde_json::to_string(&meme).unwrap(), output);
        }
    }

    #[test]
    fn derives_https_origin_with_optional_port() {
        let default_port = parse_official_ws("wss://bot.memeover.app/ws").unwrap();
        assert_eq!(
            origin_of(&default_port).unwrap(),
            "https://bot.memeover.app"
        );
        let custom_port = parse_official_ws("wss://bot.memeover.app:8443/ws").unwrap();
        assert_eq!(
            origin_of(&custom_port).unwrap(),
            "https://bot.memeover.app:8443"
        );
    }
}
