use bevy::prelude::*;
use std::io::{self, BufRead, Write};
use std::sync::Arc;
use std::sync::mpsc::{self, SyncSender, TrySendError};
use std::thread;
use std::time::Instant;
use vanguard_engine_core::{EngineEventEmitter, EngineHostMetadata, install_vanguard_engine_core};
use vanguard_protocol::{
    COMMAND_QUEUE_CAPACITY, CommandEnvelope, EngineEvent, EngineLifecycleState, EventEnvelope,
    LogLevel, ViewportIntegrationMode, parse_and_validate_command_line,
};

fn emit_event(event: EngineEvent) {
    let envelope = EventEnvelope::new(event);
    if let Ok(line) = serde_json::to_string(&envelope) {
        let mut stdout = io::stdout().lock();
        let _ = writeln!(stdout, "{line}");
        let _ = stdout.flush();
    }
}

fn spawn_stdin_reader(tx: SyncSender<Result<CommandEnvelope, String>>) {
    thread::Builder::new()
        .name("vanguard-ipc-stdin".to_string())
        .spawn(move || {
            let stdin = io::stdin();
            for line_res in stdin.lock().lines() {
                match line_res {
                    Ok(line) => {
                        let trimmed = line.trim();
                        if trimmed.is_empty() {
                            continue;
                        }
                        let msg = parse_and_validate_command_line(trimmed)
                            .map_err(|err| err.to_string());
                        match tx.try_send(msg) {
                            Ok(()) => {}
                            Err(TrySendError::Full(_)) => {
                                emit_event(EngineEvent::Log {
                                    level: LogLevel::Warn,
                                    message: "Engine command queue is full; rejecting command"
                                        .to_string(),
                                });
                            }
                            Err(TrySendError::Disconnected(_)) => break,
                        }
                    }
                    Err(err) => {
                        emit_event(EngineEvent::Log {
                            level: LogLevel::Error,
                            message: format!("IPC stdin read error: {err}"),
                        });
                        break;
                    }
                }
            }
        })
        .expect("failed to spawn stdin IPC reader thread");
}

fn main() {
    let (tx, rx) = mpsc::sync_channel::<Result<CommandEnvelope, String>>(COMMAND_QUEUE_CAPACITY);
    spawn_stdin_reader(tx);

    let started_at = Instant::now();

    emit_event(EngineEvent::EngineStatus {
        status: EngineLifecycleState::Starting,
        detail: "Initializing native Bevy 0.20 / wgpu renderer".to_string(),
        viewport_mode: ViewportIntegrationMode::SeparateNativeWindow,
        backend: Some("wgpu (auto native)".to_string()),
        pid: Some(std::process::id()),
    });

    let mut app = App::new();
    app.add_plugins(DefaultPlugins.set(WindowPlugin {
        primary_window: Some(Window {
            title: "Vanguard Engine — Native 3D Viewport".to_string(),
            resolution: (1280, 720).into(),
            ..default()
        }),
        ..default()
    }));

    install_vanguard_engine_core(
        &mut app,
        EngineHostMetadata {
            viewport_mode: ViewportIntegrationMode::SeparateNativeWindow,
            backend: "wgpu native swapchain".to_string(),
            pid: Some(std::process::id()),
            elapsed_ms: Arc::new(move || started_at.elapsed().as_millis() as u64),
        },
        rx,
        EngineEventEmitter {
            emit: Arc::new(emit_event),
        },
    );

    app.run();

    emit_event(EngineEvent::EngineStatus {
        status: EngineLifecycleState::Stopped,
        detail: "Native Bevy engine exited cleanly".to_string(),
        viewport_mode: ViewportIntegrationMode::SeparateNativeWindow,
        backend: None,
        pid: Some(std::process::id()),
    });
}
