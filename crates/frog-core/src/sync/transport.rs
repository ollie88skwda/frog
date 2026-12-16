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
    /// Byte transfer; transports that cannot carry files keep the default (not supported).
    fn send_file(&self, _req: &FileRequest) -> Result<HttpResponse, TransportError> {
        Err(TransportError { kind: TransportErrorKind::Other, message: "this transport cannot carry files".into() })
    }
}

/// A byte transfer (WP media): upload a local file as the raw request body and/or save the response body to a
/// local file. Used for Convex storage upload URLs and `GET <site>/files/<id>`.
#[derive(Debug, Clone)]
pub struct FileRequest {
    pub method: String,
    pub url: String,
    pub bearer: String,
    pub content_type: String,
    pub upload_file: Option<String>,
    pub save_to: Option<String>,
    pub timeout_ms: u64,
}
