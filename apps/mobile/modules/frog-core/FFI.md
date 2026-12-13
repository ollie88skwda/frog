# frog-core FFI surface (WP5b <-> WP1/WP3)

The Expo module is a thin JSON bridge. Rust (crates/frog-core) must export these uniffi items (names are what `ios/FrogEngineHost.swift` and `FrogCoreModule.swift` call). `rust-stub/` implements them with a toy store so the bridge/boot can be built and measured before WP1/WP3 merge: `bash modules/frog-core/scripts/build-bridge.sh stub`; after WP1/WP3 export the same items run it without `stub`.

| Rust export | Swift name | Notes |
|---|---|---|
| `engine_boot(args_json) -> String` | `engineBoot(argsJson:)` | sync, idempotent, process-wide `OnceLock` engine (M7). Envelope<BootInfo> |
| `engine_call(method, args_json) -> String` | `engineCall` | sync, local only. Envelope |
| `engine_call_async(method, args_json) -> String` | `engineCallAsync` | blocking; Swift runs it off the JS thread (Expo AsyncFunction) |
| `engine_sync_run(jwt) -> String` | `engineSyncRun` | one push+pull cycle, blocking on its own thread |
| `engine_set_transport(Arc<dyn HttpTransport>)` | `engineSetTransport(t:)` | URLSession impl in `FrogEngineHost.swift` |
| `engine_set_listener(Arc<dyn EngineListener>)` | `engineSetListener(l:)` | `on_event("onChange"|"onSyncStatus", json)` |
| `engine_set_server_url(url)` | `engineSetServerUrl(url:)` | from Info.plist `FrogConvexURL` (needs an app.json `infoPlist` entry: WP0a-owned) |

`HttpTransport { fn send(HttpRequest{method,url,headers[{name,value}],body?,timeout_ms}) -> Result<HttpResponse{status,body}, TransportError{Offline|Timeout|Failed}> }` follows sync-contract §4 (POST `{deployment}/api/query|mutation`, `Authorization: Bearer`, JSON). WP3's trait wasn't merged; if WP3 names it differently, only `URLSessionTransport` in `FrogEngineHost.swift` changes. Rust must never hold the DB lock across `send` (M9).

Process singleton: `FrogEngineHost.shared.boot(argsJson:)` is what App Intents (WP11) call; the engine lives in Rust statics, so the app and intents share one connection. `onEvent` is only set while the JS module is alive.
