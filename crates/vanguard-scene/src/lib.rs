use std::collections::{HashMap, HashSet};
use serde::{Deserialize, Serialize};
use thiserror::Error;
use vanguard_protocol::{LightState, MaterialState, PrimitiveShape, SceneEntityState};

pub const SCENE_FORMAT_VERSION: &str = "vanguard.scene/1.0";

#[derive(Debug, Error, PartialEq, Eq)]
pub enum SceneValidationError {
    #[error("unsupported scene format version '{0}'; expected '{SCENE_FORMAT_VERSION}'")]
    UnsupportedFormat(String),
    #[error("scene name must not be empty")]
    EmptySceneName,
    #[error("duplicate entity id '{0}'")]
    DuplicateEntityId(String),
    #[error("entity '{0}' has empty id or name")]
    EmptyEntityIdentity(String),
    #[error("entity '{entity_id}' references missing parent '{parent_id}'")]
    MissingParent { entity_id: String, parent_id: String },
    #[error("hierarchy cycle detected involving entity '{0}'")]
    HierarchyCycle(String),
    #[error("entity '{0}' has non-finite transform or non-positive scale")]
    InvalidTransform(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EntityKind {
    Mesh,
    Light,
    Camera,
    Group,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransformData {
    pub position: [f32; 3],
    pub rotation_euler_deg: [f32; 3],
    pub scale: [f32; 3],
}

impl Default for TransformData {
    fn default() -> Self {
        Self {
            position: [0.0, 0.0, 0.0],
            rotation_euler_deg: [0.0, 0.0, 0.0],
            scale: [1.0, 1.0, 1.0],
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MeshComponent {
    pub primitive: Option<PrimitiveShape>,
    pub mesh_asset_ref: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MaterialComponent {
    pub material_asset_ref: Option<String>,
    pub base_color: [f32; 4],
    pub metallic: f32,
    pub roughness: f32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LightComponent {
    pub light_type: String,
    pub color: [f32; 3],
    pub intensity: f32,
    pub shadows_enabled: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CameraComponent {
    pub fov_degrees: f32,
    pub near_clip: f32,
    pub far_clip: f32,
    pub is_primary: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneEntity {
    pub id: String,
    pub name: String,
    pub kind: EntityKind,
    #[serde(default)]
    pub parent_id: Option<String>,
    #[serde(default = "default_true")]
    pub visible: bool,
    pub transform: TransformData,
    #[serde(default)]
    pub mesh: Option<MeshComponent>,
    #[serde(default)]
    pub material: Option<MaterialComponent>,
    #[serde(default)]
    pub light: Option<LightComponent>,
    #[serde(default)]
    pub camera: Option<CameraComponent>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneEnvironment {
    pub clear_color: [f32; 4],
    pub ambient_color: [f32; 3],
    pub ambient_brightness: f32,
}

impl Default for SceneEnvironment {
    fn default() -> Self {
        Self {
            clear_color: [0.06, 0.065, 0.075, 1.0],
            ambient_color: [0.85, 0.9, 1.0],
            ambient_brightness: 180.0,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneDocument {
    pub format_version: String,
    pub scene_id: String,
    pub name: String,
    #[serde(default)]
    pub active_camera_id: Option<String>,
    #[serde(default)]
    pub environment: SceneEnvironment,
    pub entities: Vec<SceneEntity>,
}

impl SceneDocument {
    pub fn validate(&self) -> Result<(), SceneValidationError> {
        if self.format_version != SCENE_FORMAT_VERSION {
            return Err(SceneValidationError::UnsupportedFormat(
                self.format_version.clone(),
            ));
        }
        if self.name.trim().is_empty() {
            return Err(SceneValidationError::EmptySceneName);
        }

        let mut parent_map: HashMap<&str, Option<&str>> = HashMap::new();
        for entity in &self.entities {
            if entity.id.trim().is_empty() || entity.name.trim().is_empty() {
                return Err(SceneValidationError::EmptyEntityIdentity(entity.id.clone()));
            }
            if parent_map
                .insert(entity.id.as_str(), entity.parent_id.as_deref())
                .is_some()
            {
                return Err(SceneValidationError::DuplicateEntityId(entity.id.clone()));
            }

            let t = &entity.transform;
            if !t.position.iter().all(|v| v.is_finite())
                || !t.rotation_euler_deg.iter().all(|v| v.is_finite())
                || !t.scale.iter().all(|v| v.is_finite() && *v > 0.0001)
            {
                return Err(SceneValidationError::InvalidTransform(entity.id.clone()));
            }
        }

        for entity in &self.entities {
            if let Some(parent_id) = &entity.parent_id
                && !parent_map.contains_key(parent_id.as_str())
            {
                return Err(SceneValidationError::MissingParent {
                    entity_id: entity.id.clone(),
                    parent_id: parent_id.clone(),
                });
            }

            let mut visited = HashSet::new();
            let mut cursor = Some(entity.id.as_str());
            while let Some(current) = cursor {
                if !visited.insert(current) {
                    return Err(SceneValidationError::HierarchyCycle(current.to_string()));
                }
                cursor = parent_map.get(current).copied().flatten();
            }
        }

        Ok(())
    }

    pub fn to_protocol_entities(&self) -> Vec<SceneEntityState> {
        self.entities
            .iter()
            .map(|e| SceneEntityState {
                entity_id: e.id.clone(),
                name: e.name.clone(),
                kind: match e.kind {
                    EntityKind::Mesh => "mesh".to_string(),
                    EntityKind::Light => "light".to_string(),
                    EntityKind::Camera => "camera".to_string(),
                    EntityKind::Group => "group".to_string(),
                },
                parent_id: e.parent_id.clone(),
                position: e.transform.position,
                rotation_euler_deg: e.transform.rotation_euler_deg,
                scale: e.transform.scale,
                primitive: e.mesh.as_ref().and_then(|m| m.primitive),
                material: e.material.as_ref().map(|m| MaterialState {
                    base_color: m.base_color,
                    metallic: m.metallic,
                    roughness: m.roughness,
                }),
                light: e.light.as_ref().map(|l| LightState {
                    intensity: l.intensity,
                    color: l.color,
                    shadows_enabled: l.shadows_enabled,
                }),
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_entity(id: &str, parent_id: Option<&str>) -> SceneEntity {
        SceneEntity {
            id: id.to_string(),
            name: format!("Entity {id}"),
            kind: EntityKind::Mesh,
            parent_id: parent_id.map(|s| s.to_string()),
            visible: true,
            transform: TransformData::default(),
            mesh: Some(MeshComponent {
                primitive: Some(PrimitiveShape::Cube),
                mesh_asset_ref: None,
            }),
            material: None,
            light: None,
            camera: None,
        }
    }

    #[test]
    fn detects_hierarchy_cycle() {
        let doc = SceneDocument {
            format_version: SCENE_FORMAT_VERSION.to_string(),
            scene_id: "scene-1".to_string(),
            name: "Cycle Scene".to_string(),
            active_camera_id: None,
            environment: SceneEnvironment::default(),
            entities: vec![
                sample_entity("a", Some("b")),
                sample_entity("b", Some("a")),
            ],
        };
        let err = doc.validate().unwrap_err();
        assert!(matches!(err, SceneValidationError::HierarchyCycle(_)));
    }
}
