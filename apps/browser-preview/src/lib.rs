#[cfg(target_arch = "wasm32")]
mod wasm_host {
    use bevy::asset::AssetMetaCheck;
    use bevy::prelude::*;
    use std::cell::RefCell;
    use std::sync::mpsc::{SyncSender, TrySendError, sync_channel};
    use std::sync::{Arc, Mutex, OnceLock};
    use vanguard_engine_core::{
        EngineEventEmitter, EngineHostMetadata, install_vanguard_engine_core,
    };
    use vanguard_protocol::{
        COMMAND_QUEUE_CAPACITY, CommandEnvelope, EditorCommand, EngineEvent, EventEnvelope,
        ProtocolErrorCode, QualityPreset, ViewportIntegrationMode,
        parse_and_validate_command_line,
    };
    use vanguard_rendering::ViewportQualityConfig;
    use wasm_bindgen::prelude::*;

    static COMMAND_TX: OnceLock<Mutex<Option<SyncSender<Result<CommandEnvelope, String>>>>> =
        OnceLock::new();
    static OUTBOUND_EVENTS: OnceLock<Mutex<Vec<String>>> = OnceLock::new();
    static START_MS: OnceLock<f64> = OnceLock::new();

    thread_local! {
        static JS_EVENT_CALLBACK: RefCell<Option<js_sys::Function>> = const { RefCell::new(None) };
    }

    fn event_queue() -> &'static Mutex<Vec<String>> {
        OUTBOUND_EVENTS.get_or_init(|| Mutex::new(Vec::new()))
    }

    fn command_slot() -> &'static Mutex<Option<SyncSender<Result<CommandEnvelope, String>>>> {
        COMMAND_TX.get_or_init(|| Mutex::new(None))
    }

    fn now_perf_ms() -> f64 {
        web_sys::window()
            .and_then(|w| w.performance())
            .map(|p| p.now())
            .unwrap_or(0.0)
    }

    fn enqueue_event(event: EngineEvent) {
        if let Ok(json) = serde_json::to_string(&EventEnvelope::new(event))
            && let Ok(mut queue) = event_queue().lock()
        {
            queue.push(json);
        }
    }

    fn flush_events_to_js() {
        let drained: Vec<String> = {
            let Ok(mut queue) = event_queue().lock() else {
                return;
            };
            if queue.is_empty() {
                return;
            }
            queue.drain(..).collect()
        };

        JS_EVENT_CALLBACK.with(|slot| {
            let guard = slot.borrow();
            if let Some(cb) = guard.as_ref() {
                let this = JsValue::NULL;
                for payload in drained {
                    let arg = JsValue::from_str(&payload);
                    let _ = cb.call1(&this, &arg);
                }
            }
        });
    }

    #[wasm_bindgen]
    pub fn register_vanguard_event_callback(callback: js_sys::Function) {
        JS_EVENT_CALLBACK.with(|slot| {
            *slot.borrow_mut() = Some(callback);
        });
        flush_events_to_js();
    }

    #[wasm_bindgen]
    pub fn clear_vanguard_event_callback() {
        JS_EVENT_CALLBACK.with(|slot| {
            *slot.borrow_mut() = None;
        });
    }

    #[wasm_bindgen]
    pub fn dispatch_vanguard_command(command_json: &str) -> Result<(), JsValue> {
        let parsed = parse_and_validate_command_line(command_json).map_err(|err| {
            let msg = err.to_string();
            enqueue_event(EngineEvent::CommandFailed {
                request_id: "unknown".to_string(),
                code: ProtocolErrorCode::ValidationError,
                error: msg.clone(),
            });
            flush_events_to_js();
            JsValue::from_str(&msg)
        })?;

        let guard = command_slot()
            .lock()
            .map_err(|_| JsValue::from_str("Command channel lock poisoned"))?;
        let Some(tx) = guard.as_ref() else {
            return Err(JsValue::from_str(
                "Vanguard Bevy WASM engine is not running yet",
            ));
        };

        match tx.try_send(Ok(parsed)) {
            Ok(()) => Ok(()),
            Err(TrySendError::Full(Ok(env))) => {
                enqueue_event(EngineEvent::CommandFailed {
                    request_id: env.request_id,
                    code: ProtocolErrorCode::QueueFull,
                    error: "Browser engine command queue is full".to_string(),
                });
                flush_events_to_js();
                Err(JsValue::from_str("Browser engine command queue is full"))
            }
            Err(TrySendError::Full(Err(_))) => {
                Err(JsValue::from_str("Browser engine command queue is full"))
            }
            Err(TrySendError::Disconnected(_)) => Err(JsValue::from_str(
                "Browser engine command channel disconnected",
            )),
        }
    }

    #[wasm_bindgen]
    pub fn shutdown_vanguard_browser_engine() {
        if let Ok(mut guard) = command_slot().lock()
            && let Some(tx) = guard.take()
        {
            let _ = tx.try_send(Ok(CommandEnvelope {
                protocol_version: vanguard_protocol::PROTOCOL_VERSION.to_string(),
                request_id: "browser-shutdown".to_string(),
                command: EditorCommand::Shutdown,
            }));
        }
    }

    #[wasm_bindgen]
    pub fn start_vanguard_browser_engine(canvas_selector: &str, quality: &str) {
        console_error_panic_hook::set_once();

        let _ = START_MS.get_or_init(now_perf_ms);
        let start_ms = *START_MS.get().unwrap_or(&0.0);

        let (tx, rx) = sync_channel::<Result<CommandEnvelope, String>>(COMMAND_QUEUE_CAPACITY);
        if let Ok(mut guard) = command_slot().lock() {
            *guard = Some(tx);
        }

        let initial_quality = match quality {
            "reduced" => QualityPreset::Reduced,
            _ => QualityPreset::Standard,
        };

        let selector = if canvas_selector.trim().is_empty() {
            "#vanguard-bevy-canvas".to_string()
        } else {
            canvas_selector.to_string()
        };

        let mut app = App::new();
        app.add_plugins(
            DefaultPlugins
                .set(AssetPlugin {
                    meta_check: AssetMetaCheck::Never,
                    ..default()
                })
                .set(WindowPlugin {
                    primary_window: Some(Window {
                        title: "Vanguard Studio — Browser Preview".to_string(),
                        canvas: Some(selector),
                        fit_canvas_to_parent: true,
                        prevent_default_event_handling: true,
                        ..default()
                    }),
                    ..default()
                }),
        );

        let metadata = EngineHostMetadata {
            viewport_mode: ViewportIntegrationMode::BrowserWasmCanvas,
            backend: "Bevy 0.20.1 / wgpu WebGL2 (wasm32)".to_string(),
            pid: None,
            elapsed_ms: Arc::new(move || (now_perf_ms() - start_ms).max(0.0) as u64),
        };

        let emitter = EngineEventEmitter {
            emit: Arc::new(|event| {
                enqueue_event(event);
            }),
        };

        install_vanguard_engine_core(&mut app, metadata, rx, emitter);
        app.insert_resource(ViewportQualityConfig {
            preset: initial_quality,
        });
        app.add_systems(PostStartup, flush_events_to_js)
            .add_systems(Last, flush_events_to_js);

        app.run();
    }
}

#[cfg(not(target_arch = "wasm32"))]
pub fn browser_preview_target_info() -> &'static str {
    "vanguard-browser-wasm is a wasm32-unknown-unknown target crate; build with --target wasm32-unknown-unknown"
}
