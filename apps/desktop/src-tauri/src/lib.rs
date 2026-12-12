use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use tauri::{AppHandle, Emitter, Manager, State};
use vanguard_project::{ProjectManifest, load_project_bundle, save_project_bundle};
use vanguard_protocol::{
    CommandEnvelope, EngineEvent, EngineLifecycleState, EventEnvelope, LogLevel,
    ViewportIntegrationMode, validate_command_envelope,
};
use vanguard_scene::SceneDocument;

const ENGINE_EVENT_CHANNEL: &str = "vanguard://engine-event";

struct EngineProcessHandle {
    child: Child,
    stdin: ChildStdin,
    pid: u32,
}

#[derive(Default)]
struct VanguardHostState {
    engine: Mutex<Option<EngineProcessHandle>>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct HostStatus {
    running: bool,
    pid: Option<u32>,
    viewport_mode: ViewportIntegrationMode,
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProjectBundlePayload {
    manifest: ProjectManifest,
    scene: SceneDocument,
}

fn resolve_engine_binary() -> Result<PathBuf, String> {
    if let Ok(explicit) = std::env::var("VANGUARD_ENGINE_BIN") {
        let p = PathBuf::from(explicit);
        if p.exists() {
            return Ok(p);
        }
    }

    let exe_name = if cfg!(windows) {
        "vanguard-engine.exe"
    } else {
        "vanguard-engine"
    };

    if let Ok(current_exe) = std::env::current_exe()
        && let Some(dir) = current_exe.parent()
    {
        let sibling = dir.join(exe_name);
        if sibling.exists() {
            return Ok(sibling);
        }
    }

    let workspace_candidates = [
        PathBuf::from("target/debug").join(exe_name),
        PathBuf::from("target/release").join(exe_name),
        PathBuf::from("../../target/debug").join(exe_name),
        PathBuf::from("../../target/release").join(exe_name),
    ];

    for candidate in workspace_candidates {
        if candidate.exists() {
            return Ok(candidate);
        }
    }

    Err(format!(
        "Native engine binary '{exe_name}' not found. Run `cargo build -p vanguard-engine` first."
    ))
}

#[tauri::command]
fn get_engine_status(state: State<'_, VanguardHostState>) -> Result<HostStatus, String> {
    let mut guard = state.engine.lock().map_err(|_| "Host mutex poisoned")?;
    if let Some(handle) = guard.as_mut() {
        match handle.child.try_wait() {
            Ok(Some(_)) => {
                *guard = None;
                return Ok(HostStatus {
                    running: false,
                    pid: None,
                    viewport_mode: ViewportIntegrationMode::SeparateNativeWindow,
                });
            }
            Ok(None) => {
                return Ok(HostStatus {
                    running: true,
                    pid: Some(handle.pid),
                    viewport_mode: ViewportIntegrationMode::SeparateNativeWindow,
                });
            }
            Err(err) => return Err(err.to_string()),
        }
    }
    Ok(HostStatus {
        running: false,
        pid: None,
        viewport_mode: ViewportIntegrationMode::SeparateNativeWindow,
    })
}

#[tauri::command]
fn launch_engine(app: AppHandle, state: State<'_, VanguardHostState>) -> Result<HostStatus, String> {
    let mut guard = state.engine.lock().map_err(|_| "Host mutex poisoned")?;
    if let Some(handle) = guard.as_mut() {
        if handle.child.try_wait().map_err(|e| e.to_string())?.is_none() {
            return Ok(HostStatus {
                running: true,
                pid: Some(handle.pid),
                viewport_mode: ViewportIntegrationMode::SeparateNativeWindow,
            });
        }
        *guard = None;
    }

    let binary_path = resolve_engine_binary()?;
    let mut child = Command::new(&binary_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|err| format!("Failed to spawn {}: {err}", binary_path.display()))?;

    let pid = child.id();
    let stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Failed to attach stdin pipe to vanguard-engine".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Failed to attach stdout pipe from vanguard-engine".to_string())?;
    let stderr = child.stderr.take();

    let app_stdout = app.clone();
    thread::Builder::new()
        .name("vanguard-engine-stdout".to_string())
        .spawn(move || {
            let reader = BufReader::new(stdout);
            for line in reader.lines().map_while(Result::ok) {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                if let Ok(event) = serde_json::from_str::<EventEnvelope>(trimmed) {
                    let _ = app_stdout.emit(ENGINE_EVENT_CHANNEL, event);
                }
            }
            let _ = app_stdout.emit(
                ENGINE_EVENT_CHANNEL,
                EventEnvelope::new(EngineEvent::EngineStatus {
                    status: EngineLifecycleState::Stopped,
                    detail: "Engine stdout pipe closed".to_string(),
                    viewport_mode: ViewportIntegrationMode::SeparateNativeWindow,
                    backend: None,
                    pid: Some(pid),
                }),
            );
        })
        .map_err(|err| err.to_string())?;

    if let Some(stderr_pipe) = stderr {
        let app_stderr = app.clone();
        thread::Builder::new()
            .name("vanguard-engine-stderr".to_string())
            .spawn(move || {
                let reader = BufReader::new(stderr_pipe);
                for line in reader.lines().map_while(Result::ok) {
                    let trimmed = line.trim();
                    if !trimmed.is_empty() {
                        let _ = app_stderr.emit(
                            ENGINE_EVENT_CHANNEL,
                            EventEnvelope::new(EngineEvent::Log {
                                level: LogLevel::Warn,
                                message: format!("[engine stderr] {trimmed}"),
                            }),
                        );
                    }
                }
            })
            .ok();
    }

    *guard = Some(EngineProcessHandle { child, stdin, pid });

    Ok(HostStatus {
        running: true,
        pid: Some(pid),
        viewport_mode: ViewportIntegrationMode::SeparateNativeWindow,
    })
}

#[tauri::command]
fn send_engine_command(
    state: State<'_, VanguardHostState>,
    command: CommandEnvelope,
) -> Result<(), String> {
    validate_command_envelope(&command).map_err(|err| err.to_string())?;
    let line = serde_json::to_string(&command).map_err(|err| err.to_string())?;

    let mut guard = state.engine.lock().map_err(|_| "Host mutex poisoned")?;
    let handle = guard
        .as_mut()
        .ok_or_else(|| "Native Bevy engine process is not running".to_string())?;

    writeln!(handle.stdin, "{line}").map_err(|err| format!("Engine IPC write error: {err}"))?;
    handle
        .stdin
        .flush()
        .map_err(|err| format!("Engine IPC flush error: {err}"))?;
    Ok(())
}

#[tauri::command]
fn stop_engine(state: State<'_, VanguardHostState>) -> Result<(), String> {
    let mut guard = state.engine.lock().map_err(|_| "Host mutex poisoned")?;
    if let Some(mut handle) = guard.take() {
        let _ = handle.child.kill();
        let _ = handle.child.wait();
    }
    Ok(())
}

#[tauri::command]
fn save_project_atomic(project_dir: String, payload: ProjectBundlePayload) -> Result<(), String> {
    save_project_bundle(Path::new(&project_dir), &payload.manifest, &payload.scene)
        .map_err(|err| err.to_string())
}

#[tauri::command]
fn load_project(project_dir: String) -> Result<ProjectBundlePayload, String> {
    let (manifest, scene) =
        load_project_bundle(Path::new(&project_dir)).map_err(|err| err.to_string())?;
    Ok(ProjectBundlePayload { manifest, scene })
}

#[tauri::command]
fn load_example_project() -> Result<ProjectBundlePayload, String> {
    let candidates = [
        PathBuf::from("examples/foundation-scene"),
        PathBuf::from("../../examples/foundation-scene"),
    ];
    for path in candidates {
        if path.join("project.vgproj").exists() {
            let (manifest, scene) = load_project_bundle(&path).map_err(|err| err.to_string())?;
            return Ok(ProjectBundlePayload { manifest, scene });
        }
    }
    Err("Example foundation-scene project not found on disk".to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(VanguardHostState::default())
        .invoke_handler(tauri::generate_handler![
            get_engine_status,
            launch_engine,
            stop_engine,
            send_engine_command,
            save_project_atomic,
            load_project,
            load_example_project,
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event
                && let Some(state) = window.try_state::<VanguardHostState>()
                && let Ok(mut guard) = state.engine.lock()
                && let Some(mut handle) = guard.take()
            {
                let _ = handle.child.kill();
                let _ = handle.child.wait();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Vanguard Studio Tauri host");
}
