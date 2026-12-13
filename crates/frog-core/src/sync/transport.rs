//! HTTP seam. The app implements this with URLSession (WP5); tests use
//! `stdhttp::StdHttp`. One blocking POST of a JSON body with a bearer token.

#[derive(Debug, Clone)]
pub struct HttpResponse {
    pub status: u16,
    pub body: String,
}

#[derive(Debug, Clone, PartialEq)]
pub enum TransportErrorKind {
    /// No route/DNS/connection refused/timeout: treat as offline, retry with backoff.
    Offline,
    /// Anything else (bad URL, unsupported scheme). Not retryable.
    Other,
}

#[derive(Debug, Clone)]
pub struct TransportError {
    pub kind: TransportErrorKind,
    pub message: String,
}

pub trait HttpTransport: Send + Sync {
    /// POST `body` (JSON) to `url` with `Authorization: Bearer <bearer>` when
    /// non-empty. Must return `Ok` for any HTTP status (including 4xx/5xx).
    fn post(&self, url: &str, bearer: &str, body: &str, timeout_ms: u64) -> Result<HttpResponse, TransportError>;
}
