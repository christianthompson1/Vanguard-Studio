use std::fs;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use serde::{Deserialize, Serialize};
use thiserror::Error;
use vanguard_scene::{SceneDocument, SceneValidationError};

pub const PROJECT_FORMAT_VERSION: &str = "vanguard.project/1.0";

#[derive(Debug, Error)]
pub enum ProjectError {
    #[error("unsupported project format version '{0}'; expected '{PROJECT_FORMAT_VERSION}'")]
    UnsupportedFormat(String),
    #[error("project name must not be empty")]
    EmptyProjectName,
    #[error("unsafe or non-portable relative path '{0}'")]
    UnsafePath(String),
    #[error("scene validation error: {0}")]
    Scene(#[from] SceneValidationError),
    #[error("serialization error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("filesystem I/O error: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineCompatibility {
    pub min_engine_version: String,
    pub recommended_bevy: String,
    pub protocol_version: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AssetType {
    Gltf,
    TextureKtx2,
    TexturePng,
    ShaderWgsl,
    Audio,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetReference {
    pub id: String,
    pub logical_path: String,
    pub asset_type: AssetType,
    #[serde(default)]
    pub sha256: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSettings {
    pub unit_scale_meters: f32,
    pub up_axis: String,
    pub default_clear_color: [f32; 4],
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectMetadata {
    pub author: String,
    pub created_utc: String,
    pub modified_utc: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectManifest {
    pub format_version: String,
    pub project_id: String,
    pub name: String,
    pub engine_compatibility: EngineCompatibility,
    pub active_scene: String,
    pub scenes: Vec<String>,
    #[serde(default)]
    pub assets: Vec<AssetReference>,
    pub settings: ProjectSettings,
    pub metadata: ProjectMetadata,
}

impl ProjectManifest {
    pub fn validate(&self) -> Result<(), ProjectError> {
        if self.format_version != PROJECT_FORMAT_VERSION {
            return Err(ProjectError::UnsupportedFormat(self.format_version.clone()));
        }
        if self.name.trim().is_empty() {
            return Err(ProjectError::EmptyProjectName);
        }
        validate_portable_relative_path(&self.active_scene)?;
        for scene_path in &self.scenes {
            validate_portable_relative_path(scene_path)?;
        }
        for asset in &self.assets {
            validate_portable_relative_path(&asset.logical_path)?;
        }
        Ok(())
    }
}

pub fn validate_portable_relative_path(raw: &str) -> Result<PathBuf, ProjectError> {
    if raw.trim().is_empty() || raw.contains('\\') {
        return Err(ProjectError::UnsafePath(raw.to_string()));
    }
    let path = Path::new(raw);
    if path.is_absolute() {
        return Err(ProjectError::UnsafePath(raw.to_string()));
    }
    for component in path.components() {
        match component {
            Component::Normal(_) => {}
            Component::CurDir | Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(ProjectError::UnsafePath(raw.to_string()));
            }
        }
    }
    Ok(path.to_path_buf())
}

pub fn save_json_atomic<T: Serialize>(target: &Path, value: &T) -> Result<(), ProjectError> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent)?;
    }
    let payload = serde_json::to_vec_pretty(value)?;
    let tmp_name = format!(
        "{}.tmp.{}",
        target
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("vanguard"),
        uuid::Uuid::new_v4()
    );
    let tmp_path = target.with_file_name(tmp_name);

    {
        let mut file = fs::File::create(&tmp_path)?;
        file.write_all(&payload)?;
        file.write_all(b"\n")?;
        file.sync_all()?;
    }

    if target.exists() {
        let backup_path = target.with_extension(format!(
            "{}.vgbackup",
            target
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("json")
        ));
        fs::copy(target, &backup_path)?;
    }

    fs::rename(&tmp_path, target)?;
    Ok(())
}

pub fn load_project_manifest(manifest_path: &Path) -> Result<ProjectManifest, ProjectError> {
    let raw = match fs::read_to_string(manifest_path) {
        Ok(content) => content,
        Err(err) => {
            let backup_path = manifest_path.with_extension(format!(
                "{}.vgbackup",
                manifest_path
                    .extension()
                    .and_then(|s| s.to_str())
                    .unwrap_or("json")
            ));
            if backup_path.exists() {
                fs::read_to_string(&backup_path)?
            } else {
                return Err(ProjectError::Io(err));
            }
        }
    };
    let manifest: ProjectManifest = serde_json::from_str(&raw)?;
    manifest.validate()?;
    Ok(manifest)
}

pub fn save_project_bundle(
    project_dir: &Path,
    manifest: &ProjectManifest,
    scene: &SceneDocument,
) -> Result<(), ProjectError> {
    manifest.validate()?;
    scene.validate()?;
    let rel_scene = validate_portable_relative_path(&manifest.active_scene)?;
    save_json_atomic(&project_dir.join("project.vgproj"), manifest)?;
    save_json_atomic(&project_dir.join(rel_scene), scene)?;
    Ok(())
}

pub fn load_project_bundle(
    project_dir: &Path,
) -> Result<(ProjectManifest, SceneDocument), ProjectError> {
    let manifest = load_project_manifest(&project_dir.join("project.vgproj"))?;
    let rel_scene = validate_portable_relative_path(&manifest.active_scene)?;
    let scene_raw = fs::read_to_string(project_dir.join(rel_scene))?;
    let scene: SceneDocument = serde_json::from_str(&scene_raw)?;
    scene.validate()?;
    Ok((manifest, scene))
}

#[cfg(test)]
mod tests {
    use super::*;
    use vanguard_protocol::PrimitiveShape;
    use vanguard_scene::{
        EntityKind, MeshComponent, SCENE_FORMAT_VERSION, SceneEntity, SceneEnvironment,
        TransformData,
    };

    #[test]
    fn rejects_path_traversal() {
        assert!(validate_portable_relative_path("../escape.vgscene").is_err());
        assert!(validate_portable_relative_path("/abs/path.vgscene").is_err());
        assert!(validate_portable_relative_path("scenes/main.vgscene").is_ok());
    }

    #[test]
    fn atomic_project_round_trip_and_backup() {
        let temp_dir = std::env::temp_dir().join(format!("vg_test_{}", uuid::Uuid::new_v4()));
        let manifest = ProjectManifest {
            format_version: PROJECT_FORMAT_VERSION.to_string(),
            project_id: "proj-test".to_string(),
            name: "Round Trip Studio".to_string(),
            engine_compatibility: EngineCompatibility {
                min_engine_version: "0.1.0".to_string(),
                recommended_bevy: "0.20.1".to_string(),
                protocol_version: "1.0.0".to_string(),
            },
            active_scene: "scenes/main.vgscene".to_string(),
            scenes: vec!["scenes/main.vgscene".to_string()],
            assets: vec![],
            settings: ProjectSettings {
                unit_scale_meters: 1.0,
                up_axis: "Y".to_string(),
                default_clear_color: [0.06, 0.065, 0.075, 1.0],
            },
            metadata: ProjectMetadata {
                author: "Vanguard".to_string(),
                created_utc: "2026-12-10T00:00:00Z".to_string(),
                modified_utc: "2026-12-10T00:00:00Z".to_string(),
            },
        };
        let scene = SceneDocument {
            format_version: SCENE_FORMAT_VERSION.to_string(),
            scene_id: "scene-1".to_string(),
            name: "Foundation".to_string(),
            active_camera_id: None,
            environment: SceneEnvironment::default(),
            entities: vec![SceneEntity {
                id: "cube-1".to_string(),
                name: "Reference Cube".to_string(),
                kind: EntityKind::Mesh,
                parent_id: None,
                visible: true,
                transform: TransformData::default(),
                mesh: Some(MeshComponent {
                    primitive: Some(PrimitiveShape::Cube),
                    mesh_asset_ref: None,
                }),
                material: None,
                light: None,
                camera: None,
            }],
        };

        save_project_bundle(&temp_dir, &manifest, &scene).expect("initial save succeeds");
        save_project_bundle(&temp_dir, &manifest, &scene).expect("second save creates backup");
        assert!(temp_dir.join("project.vgproj.vgbackup").exists());

        let (loaded_manifest, loaded_scene) =
            load_project_bundle(&temp_dir).expect("round-trip load succeeds");
        assert_eq!(loaded_manifest, manifest);
        assert_eq!(loaded_scene, scene);

        let _ = fs::remove_dir_all(&temp_dir);
    }
}
