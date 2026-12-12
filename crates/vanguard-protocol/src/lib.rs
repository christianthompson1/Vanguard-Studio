use serde::{Deserialize, Serialize};
use thiserror::Error;

pub const PROTOCOL_VERSION: &str = "1.0.0";
pub const PROTOCOL_MAJOR_VERSION: u32 = 1;
pub const MAX_MESSAGE_BYTES: usize = 1_048_576;
pub const COMMAND_QUEUE_CAPACITY: usize = 256;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum ProtocolValidationError {
    #[error("payload exceeds max allowed size ({0} bytes > {MAX_MESSAGE_BYTES} bytes)")]
    PayloadTooLarge(usize),
    #[error("invalid protocol version '{0}'; expected major version {PROTOCOL_MAJOR_VERSION}.x")]
    UnsupportedVersion(String),
    #[error("requestId must not be empty")]
    EmptyRequestId,
    #[error("entityId must not be empty")]
    EmptyEntityId,
    #[error("entity name must not be empty")]
    EmptyEntityName,
    #[error("numeric vector contains non-finite value (NaN or Infinity)")]
    NonFiniteFloat,
    #[error("scale components must all be strictly positive (> 0.0001)")]
    NonPositiveScale,
    #[error("color components must be finite and within [0.0, 10.0]")]
    InvalidColorRange,
    #[error("light intensity must be finite and >= 0.0")]
    InvalidLightIntensity,
    #[error("JSON deserialization failed: {0}")]
    MalformedJson(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PrimitiveShape {
    Cube,
    Sphere,
    Plane,
    Cylinder,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CameraPreset {
    Perspective,
    Top,
    Front,
    Side,
    Reset,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum QualityPreset {
    Standard,
    Reduced,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EngineLifecycleState {
    Starting,
    Ready,
    Stopped,
    Failed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ViewportIntegrationMode {
    SeparateNativeWindow,
    EmbeddedNativeChild,
    GpuTextureBridge,
    BrowserWasmCanvas,
    NotIntegrated,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SelectionSource {
    Editor,
    EngineViewport,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LogLevel {
    Info,
    Warn,
    Error,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ProtocolErrorCode {
    ValidationError,
    EntityNotFound,
    QueueFull,
    UnsupportedCommand,
    EngineInternalError,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandEnvelope {
    pub protocol_version: String,
    pub request_id: String,
    #[serde(flatten)]
    pub command: EditorCommand,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum EditorCommand {
    #[serde(rename = "scene.create_primitive", rename_all = "camelCase")]
    CreatePrimitive {
        shape: PrimitiveShape,
        #[serde(default)]
        name: Option<String>,
        #[serde(default)]
        entity_id: Option<String>,
        #[serde(default)]
        position: Option<[f32; 3]>,
    },
    #[serde(rename = "scene.load_snapshot", rename_all = "camelCase")]
    LoadSnapshot {
        scene_name: String,
        entities: Vec<SceneEntityState>,
    },
    #[serde(rename = "scene.request_snapshot")]
    RequestSnapshot,
    #[serde(rename = "entity.select", rename_all = "camelCase")]
    SelectEntity { entity_id: Option<String> },
    #[serde(rename = "entity.rename", rename_all = "camelCase")]
    RenameEntity { entity_id: String, name: String },
    #[serde(rename = "entity.set_transform", rename_all = "camelCase")]
    SetTransform {
        entity_id: String,
        #[serde(default)]
        position: Option<[f32; 3]>,
        #[serde(default)]
        rotation_euler_deg: Option<[f32; 3]>,
        #[serde(default)]
        scale: Option<[f32; 3]>,
    },
    #[serde(rename = "entity.set_material", rename_all = "camelCase")]
    SetMaterial {
        entity_id: String,
        base_color: [f32; 4],
        metallic: f32,
        roughness: f32,
    },
    #[serde(rename = "entity.set_light", rename_all = "camelCase")]
    SetLight {
        entity_id: String,
        intensity: f32,
        color: [f32; 3],
        shadows_enabled: bool,
    },
    #[serde(rename = "entity.delete", rename_all = "camelCase")]
    DeleteEntity { entity_id: String },
    #[serde(rename = "viewport.set_camera_preset", rename_all = "camelCase")]
    SetCameraPreset { preset: CameraPreset },
    #[serde(rename = "viewport.set_quality", rename_all = "camelCase")]
    SetQuality { quality: QualityPreset },
    #[serde(rename = "engine.ping")]
    Ping,
    #[serde(rename = "engine.shutdown")]
    Shutdown,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneEntityState {
    pub entity_id: String,
    pub name: String,
    pub kind: String,
    #[serde(default)]
    pub parent_id: Option<String>,
    pub position: [f32; 3],
    pub rotation_euler_deg: [f32; 3],
    pub scale: [f32; 3],
    #[serde(default)]
    pub primitive: Option<PrimitiveShape>,
    #[serde(default)]
    pub material: Option<MaterialState>,
    #[serde(default)]
    pub light: Option<LightState>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MaterialState {
    pub base_color: [f32; 4],
    pub metallic: f32,
    pub roughness: f32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LightState {
    pub intensity: f32,
    pub color: [f32; 3],
    pub shadows_enabled: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EventEnvelope {
    pub protocol_version: String,
    #[serde(flatten)]
    pub event: EngineEvent,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum EngineEvent {
    #[serde(rename = "engine.status", rename_all = "camelCase")]
    EngineStatus {
        status: EngineLifecycleState,
        detail: String,
        viewport_mode: ViewportIntegrationMode,
        #[serde(default)]
        backend: Option<String>,
        #[serde(default)]
        pid: Option<u32>,
    },
    #[serde(rename = "engine.pong", rename_all = "camelCase")]
    Pong { request_id: String, uptime_ms: u64 },
    #[serde(rename = "command.completed", rename_all = "camelCase")]
    CommandCompleted {
        request_id: String,
        #[serde(default)]
        summary: Option<String>,
    },
    #[serde(rename = "command.failed", rename_all = "camelCase")]
    CommandFailed {
        request_id: String,
        code: ProtocolErrorCode,
        error: String,
    },
    #[serde(rename = "scene.snapshot", rename_all = "camelCase")]
    SceneSnapshot {
        request_id: String,
        scene_name: String,
        entities: Vec<SceneEntityState>,
        #[serde(default)]
        selected_entity_id: Option<String>,
    },
    #[serde(rename = "entity.selected", rename_all = "camelCase")]
    EntitySelected {
        entity_id: Option<String>,
        source: SelectionSource,
    },
    #[serde(rename = "viewport.resized", rename_all = "camelCase")]
    ViewportResized {
        width: u32,
        height: u32,
        scale_factor: f64,
    },
    #[serde(rename = "viewport.first_frame", rename_all = "camelCase")]
    FirstFrameRendered { backend: String, frame_number: u64 },
    #[serde(rename = "engine.log", rename_all = "camelCase")]
    Log { level: LogLevel, message: String },
}

impl EventEnvelope {
    pub fn new(event: EngineEvent) -> Self {
        Self {
            protocol_version: PROTOCOL_VERSION.to_string(),
            event,
        }
    }
}

pub fn parse_and_validate_command_line(line: &str) -> Result<CommandEnvelope, ProtocolValidationError> {
    if line.len() > MAX_MESSAGE_BYTES {
        return Err(ProtocolValidationError::PayloadTooLarge(line.len()));
    }
    let envelope: CommandEnvelope = serde_json::from_str(line)
        .map_err(|err| ProtocolValidationError::MalformedJson(err.to_string()))?;
    validate_command_envelope(&envelope)?;
    Ok(envelope)
}

pub fn validate_command_envelope(
    envelope: &CommandEnvelope,
) -> Result<(), ProtocolValidationError> {
    let major = envelope
        .protocol_version
        .split('.')
        .next()
        .and_then(|part| part.parse::<u32>().ok());
    if major != Some(PROTOCOL_MAJOR_VERSION) {
        return Err(ProtocolValidationError::UnsupportedVersion(
            envelope.protocol_version.clone(),
        ));
    }

    if envelope.request_id.trim().is_empty() {
        return Err(ProtocolValidationError::EmptyRequestId);
    }

    match &envelope.command {
        EditorCommand::CreatePrimitive {
            name,
            entity_id,
            position,
            ..
        } => {
            if let Some(id) = entity_id
                && id.trim().is_empty()
            {
                return Err(ProtocolValidationError::EmptyEntityId);
            }
            if let Some(n) = name
                && n.trim().is_empty()
            {
                return Err(ProtocolValidationError::EmptyEntityName);
            }
            if let Some(pos) = position {
                ensure_finite_vec3(*pos)?;
            }
        }
        EditorCommand::LoadSnapshot { entities, .. } => {
            for entity in entities {
                if entity.entity_id.trim().is_empty() {
                    return Err(ProtocolValidationError::EmptyEntityId);
                }
                if entity.name.trim().is_empty() {
                    return Err(ProtocolValidationError::EmptyEntityName);
                }
                ensure_finite_vec3(entity.position)?;
                ensure_finite_vec3(entity.rotation_euler_deg)?;
                ensure_positive_scale(entity.scale)?;
            }
        }
        EditorCommand::SelectEntity { entity_id } => {
            if let Some(id) = entity_id
                && id.trim().is_empty()
            {
                return Err(ProtocolValidationError::EmptyEntityId);
            }
        }
        EditorCommand::RenameEntity { entity_id, name } => {
            if entity_id.trim().is_empty() {
                return Err(ProtocolValidationError::EmptyEntityId);
            }
            if name.trim().is_empty() {
                return Err(ProtocolValidationError::EmptyEntityName);
            }
        }
        EditorCommand::SetTransform {
            entity_id,
            position,
            rotation_euler_deg,
            scale,
        } => {
            if entity_id.trim().is_empty() {
                return Err(ProtocolValidationError::EmptyEntityId);
            }
            if let Some(pos) = position {
                ensure_finite_vec3(*pos)?;
            }
            if let Some(rot) = rotation_euler_deg {
                ensure_finite_vec3(*rot)?;
            }
            if let Some(scl) = scale {
                ensure_positive_scale(*scl)?;
            }
        }
        EditorCommand::SetMaterial {
            entity_id,
            base_color,
            metallic,
            roughness,
        } => {
            if entity_id.trim().is_empty() {
                return Err(ProtocolValidationError::EmptyEntityId);
            }
            if base_color.iter().any(|c| !c.is_finite() || *c < 0.0 || *c > 10.0) {
                return Err(ProtocolValidationError::InvalidColorRange);
            }
            if !metallic.is_finite() || !roughness.is_finite() {
                return Err(ProtocolValidationError::NonFiniteFloat);
            }
        }
        EditorCommand::SetLight {
            entity_id,
            intensity,
            color,
            ..
        } => {
            if entity_id.trim().is_empty() {
                return Err(ProtocolValidationError::EmptyEntityId);
            }
            if !intensity.is_finite() || *intensity < 0.0 {
                return Err(ProtocolValidationError::InvalidLightIntensity);
            }
            if color.iter().any(|c| !c.is_finite() || *c < 0.0 || *c > 10.0) {
                return Err(ProtocolValidationError::InvalidColorRange);
            }
        }
        EditorCommand::DeleteEntity { entity_id } => {
            if entity_id.trim().is_empty() {
                return Err(ProtocolValidationError::EmptyEntityId);
            }
        }
        EditorCommand::RequestSnapshot
        | EditorCommand::SetCameraPreset { .. }
        | EditorCommand::SetQuality { .. }
        | EditorCommand::Ping
        | EditorCommand::Shutdown => {}
    }

    Ok(())
}

fn ensure_finite_vec3(v: [f32; 3]) -> Result<(), ProtocolValidationError> {
    if v.iter().all(|c| c.is_finite()) {
        Ok(())
    } else {
        Err(ProtocolValidationError::NonFiniteFloat)
    }
}

fn ensure_positive_scale(v: [f32; 3]) -> Result<(), ProtocolValidationError> {
    ensure_finite_vec3(v)?;
    if v.iter().all(|c| *c > 0.0001) {
        Ok(())
    } else {
        Err(ProtocolValidationError::NonPositiveScale)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_create_primitive_command() {
        let json = r#"{
            "protocolVersion": "1.0.0",
            "requestId": "req-001",
            "type": "scene.create_primitive",
            "shape": "cube",
            "name": "Test Cube",
            "position": [0.0, 1.0, 0.0]
        }"#;
        let parsed = parse_and_validate_command_line(json).expect("valid command should parse");
        assert_eq!(parsed.request_id, "req-001");
        matches!(parsed.command, EditorCommand::CreatePrimitive { .. });
    }

    #[test]
    fn rejects_wrong_protocol_major_version() {
        let json = r#"{
            "protocolVersion": "2.0.0",
            "requestId": "req-002",
            "type": "engine.ping"
        }"#;
        let err = parse_and_validate_command_line(json).unwrap_err();
        assert!(matches!(err, ProtocolValidationError::UnsupportedVersion(_)));
    }

    #[test]
    fn rejects_non_positive_scale() {
        let envelope = CommandEnvelope {
            protocol_version: PROTOCOL_VERSION.to_string(),
            request_id: "req-003".to_string(),
            command: EditorCommand::SetTransform {
                entity_id: "ent-1".to_string(),
                position: None,
                rotation_euler_deg: None,
                scale: Some([1.0, 0.0, 1.0]),
            },
        };
        let err = validate_command_envelope(&envelope).unwrap_err();
        assert_eq!(err, ProtocolValidationError::NonPositiveScale);
    }
}
