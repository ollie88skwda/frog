//! Blocking `ureq` HttpTransport for tests and CLI use (feature `ureq-transport`).
//! The shipping app uses a Swift URLSession implementation (WP5).
use super::transport::*;

pub struct StdHttp;

impl HttpTransport for StdHttp {
    fn post(&self, url: &str, bearer: &str, body: &str, timeout_ms: u64) -> Result<HttpResponse, TransportError> {
        #[cfg(feature = "ureq-transport")]
        {
            let agent = ureq::AgentBuilder::new().timeout(std::time::Duration::from_millis(timeout_ms)).build();
            let mut req = agent.post(url).set("Content-Type", "application/json");
            if !bearer.is_empty() {
                req = req.set("Authorization", &format!("Bearer {bearer}"));
            }
            return match req.send_string(body) {
                Ok(r) => Ok(HttpResponse { status: r.status(), body: r.into_string().unwrap_or_default() }),
                Err(ureq::Error::Status(code, r)) => Ok(HttpResponse { status: code, body: r.into_string().unwrap_or_default() }),
                Err(ureq::Error::Transport(t)) => Err(TransportError { kind: TransportErrorKind::Offline, message: t.to_string() }),
            };
        }
        #[cfg(not(feature = "ureq-transport"))]
        {
            let _ = (url, bearer, body, timeout_ms);
            Err(TransportError { kind: TransportErrorKind::Other, message: "built without feature ureq-transport".into() })
        }
    }
}
