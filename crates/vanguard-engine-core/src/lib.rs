use bevy::app::AppExit;
use bevy::prelude::*;
use bevy::window::WindowResized;
use std::sync::mpsc::Receiver;
use std::sync::{Arc, Mutex};
use vanguard_protocol::{
    CommandEnvelope, EditorCommand, EngineEvent, EngineLifecycleState, MaterialState,
    PrimitiveShape, ProtocolErrorCode, QualityPreset, SelectionSource, ViewportIntegrationMode,
};
use vanguard_rendering::{
    VanguardEntityMeta, VanguardRenderingPlugin, VanguardSceneRegistry, ViewportOrbitCamera,
    ViewportPointerState, ViewportQualityConfig, apply_camera_preset, collect_snapshot,
    compute_orbit_transform, create_primitive_mesh, euler_deg_to_quat, spawn_entity_from_state,
};

#[derive(Resource)]
pub struct EngineHostMetadata {
    pub viewport_mode: ViewportIntegrationMode,
    pub backend: String,
    pub pid: Option<u32>,
    pub elapsed_ms: Arc<dyn Fn() -> u64 + Send + Sync>,
}

#[derive(Resource)]
pub struct EngineCommandReceiver {
    pub rx: Mutex<Receiver<Result<CommandEnvelope, String>>>,
}

#[derive(Resource, Clone)]
pub struct EngineEventEmitter {
    pub emit: Arc<dyn Fn(EngineEvent) + Send + Sync>,
}

pub struct VanguardEngineCorePlugin {
    pub metadata: EngineHostMetadata,
    pub rx: Receiver<Result<CommandEnvelope, String>>,
    pub emitter: EngineEventEmitter,
}

impl Plugin for VanguardEngineCorePlugin {
    fn build(&self, app: &mut App) {
        let emitter = self.emitter.clone();
        app.add_plugins(VanguardRenderingPlugin)
            .insert_resource(EngineCommandReceiver {
                rx: Mutex::new(unsafe_take_receiver_placeholder(&self.rx)),
            });
        let _ = emitter;
    }
}

#[derive(Resource, Default)]
pub struct FirstFrameTracker {
    pub emitted: bool,
    pub frame_count: u64,
}

// Note: Bevy Plugin::build takes &self, so we use a builder-free setup helper instead of interior mutability tricks.
pub fn install_vanguard_engine_core(
    app: &mut App,
    metadata: EngineHostMetadata,
    rx: Receiver<Result<CommandEnvelope, String>>,
    emitter: EngineEventEmitter,
) {
    app.add_plugins(VanguardRenderingPlugin)
        .init_resource::<FirstFrameTracker>()
        .insert_resource(metadata)
        .insert_resource(EngineCommandReceiver { rx: Mutex::new(rx) })
        .insert_resource(emitter)
        .add_systems(PostStartup, announce_starting_and_initial_snapshot)
        .add_systems(
            Update,
            (
                process_vanguard_commands,
                forward_viewport_selection_events,
                forward_window_resize_events,
            ),
        )
        .add_systems(Last, emit_ready_after_first_frame);
}

#[allow(dead_code)]
fn unsafe_take_receiver_placeholder(
    _rx: &Receiver<Result<CommandEnvelope, String>>,
) -> Receiver<Result<CommandEnvelope, String>> {
    unreachable!("use install_vanguard_engine_core")
}

fn announce_starting_and_initial_snapshot(
    metadata: Res<EngineHostMetadata>,
    emitter: Res<EngineEventEmitter>,
    registry: Res<VanguardSceneRegistry>,
    query: Query<(&Transform, &VanguardEntityMeta)>,
) {
    (emitter.emit)(EngineEvent::EngineStatus {
        status: EngineLifecycleState::Starting,
        detail: "Bevy scene initialized; waiting for first rendered frame".to_string(),
        viewport_mode: metadata.viewport_mode,
        backend: Some(metadata.backend.clone()),
        pid: metadata.pid,
    });

    (emitter.emit)(EngineEvent::SceneSnapshot {
        request_id: "bootstrap".to_string(),
        scene_name: registry.scene_name.clone(),
        entities: collect_snapshot(&registry, &query),
        selected_entity_id: registry.selected_entity_id.clone(),
    });
}

fn emit_ready_after_first_frame(
    mut tracker: ResMut<FirstFrameTracker>,
    metadata: Res<EngineHostMetadata>,
    emitter: Res<EngineEventEmitter>,
) {
    tracker.frame_count = tracker.frame_count.saturating_add(1);
    if !tracker.emitted && tracker.frame_count >= 2 {
        tracker.emitted = true;
        (emitter.emit)(EngineEvent::FirstFrameRendered {
            backend: metadata.backend.clone(),
            frame_number: tracker.frame_count,
        });
        (emitter.emit)(EngineEvent::EngineStatus {
            status: EngineLifecycleState::Ready,
            detail: "Bevy 3D viewport active (first frame rendered)".to_string(),
            viewport_mode: metadata.viewport_mode,
            backend: Some(metadata.backend.clone()),
            pid: metadata.pid,
        });
    }
}

fn forward_viewport_selection_events(
    mut pointer_state: ResMut<ViewportPointerState>,
    emitter: Res<EngineEventEmitter>,
) {
    if let Some(selected) = pointer_state.pending_viewport_selection.take() {
        (emitter.emit)(EngineEvent::EntitySelected {
            entity_id: selected,
            source: SelectionSource::EngineViewport,
        });
    }
}

fn forward_window_resize_events(
    mut resize_reader: MessageReader<WindowResized>,
    windows: Query<&Window>,
    emitter: Res<EngineEventEmitter>,
) {
    for ev in resize_reader.read() {
        let scale_factor = windows
            .get(ev.window)
            .map(|w| w.scale_factor() as f64)
            .unwrap_or(1.0);
        (emitter.emit)(EngineEvent::ViewportResized {
            width: ev.width.max(1.0) as u32,
            height: ev.height.max(1.0) as u32,
            scale_factor,
        });
    }
}

#[allow(clippy::too_many_arguments)]
fn process_vanguard_commands(
    receiver: Res<EngineCommandReceiver>,
    metadata: Res<EngineHostMetadata>,
    emitter: Res<EngineEventEmitter>,
    mut commands: Commands,
    mut registry: ResMut<VanguardSceneRegistry>,
    mut quality_cfg: ResMut<ViewportQualityConfig>,
    mut meshes: ResMut<Assets<Mesh>>,
    mut materials: ResMut<Assets<StandardMaterial>>,
    mut entity_query: Query<(
        &mut Transform,
        &mut VanguardEntityMeta,
        Option<&MeshMaterial3d<StandardMaterial>>,
        Option<&mut DirectionalLight>,
    )>,
    mut camera_query: Query<
        (&mut ViewportOrbitCamera, &mut Transform, &mut Msaa),
        Without<VanguardEntityMeta>,
    >,
    mut app_exit: MessageWriter<AppExit>,
) {
    let Ok(rx) = receiver.rx.lock() else {
        return;
    };

    while let Ok(msg) = rx.try_recv() {
        let envelope = match msg {
            Ok(env) => env,
            Err(validation_err) => {
                (emitter.emit)(EngineEvent::CommandFailed {
                    request_id: "unknown".to_string(),
                    code: ProtocolErrorCode::ValidationError,
                    error: validation_err,
                });
                continue;
            }
        };

        let request_id = envelope.request_id.clone();
        match envelope.command {
            EditorCommand::Ping => {
                (emitter.emit)(EngineEvent::Pong {
                    request_id,
                    uptime_ms: (metadata.elapsed_ms)(),
                });
            }
            EditorCommand::Shutdown => {
                (emitter.emit)(EngineEvent::CommandCompleted {
                    request_id,
                    summary: Some("Engine shutdown initiated".to_string()),
                });
                app_exit.write(AppExit::Success);
                break;
            }
            EditorCommand::RequestSnapshot => {
                let mut entities = Vec::new();
                for (transform, meta, _, _) in entity_query.iter() {
                    entities.push(vanguard_protocol::SceneEntityState {
                        entity_id: meta.entity_id.clone(),
                        name: meta.name.clone(),
                        kind: meta.kind.clone(),
                        parent_id: meta.parent_id.clone(),
                        position: transform.translation.into(),
                        rotation_euler_deg: meta.rotation_euler_deg,
                        scale: transform.scale.into(),
                        primitive: meta.primitive,
                        material: meta.material_state.clone(),
                        light: meta.light_state.clone(),
                    });
                }
                entities.sort_by(|a, b| a.name.cmp(&b.name));
                (emitter.emit)(EngineEvent::SceneSnapshot {
                    request_id,
                    scene_name: registry.scene_name.clone(),
                    entities,
                    selected_entity_id: registry.selected_entity_id.clone(),
                });
            }
            EditorCommand::CreatePrimitive {
                shape,
                name,
                entity_id,
                position,
            } => {
                let id = entity_id.unwrap_or_else(|| format!("entity-{}", uuid::Uuid::new_v4()));
                let label = name.unwrap_or_else(|| match shape {
                    PrimitiveShape::Cube => "Cube".to_string(),
                    PrimitiveShape::Sphere => "Sphere".to_string(),
                    PrimitiveShape::Plane => "Plane".to_string(),
                    PrimitiveShape::Cylinder => "Cylinder".to_string(),
                });
                let pos = position.unwrap_or([0.0, 0.5, 0.0]);
                let mat = MaterialState {
                    base_color: [0.65, 0.68, 0.74, 1.0],
                    metallic: 0.15,
                    roughness: 0.45,
                };
                let spawned = commands
                    .spawn((
                        Mesh3d(create_primitive_mesh(&mut meshes, shape)),
                        MeshMaterial3d(materials.add(StandardMaterial {
                            base_color: Color::srgba(
                                mat.base_color[0],
                                mat.base_color[1],
                                mat.base_color[2],
                                mat.base_color[3],
                            ),
                            metallic: mat.metallic,
                            perceptual_roughness: mat.roughness,
                            ..default()
                        })),
                        Transform::from_xyz(pos[0], pos[1], pos[2]),
                        VanguardEntityMeta {
                            entity_id: id.clone(),
                            name: label.clone(),
                            kind: "mesh".to_string(),
                            parent_id: None,
                            primitive: Some(shape),
                            rotation_euler_deg: [0.0, 0.0, 0.0],
                            material_state: Some(mat),
                            light_state: None,
                        },
                    ))
                    .id();
                registry.by_id.insert(id.clone(), spawned);
                registry.selected_entity_id = Some(id.clone());
                (emitter.emit)(EngineEvent::CommandCompleted {
                    request_id,
                    summary: Some(format!("Spawned primitive '{label}' ({id})")),
                });
            }
            EditorCommand::SelectEntity { entity_id } => {
                if let Some(ref target_id) = entity_id
                    && !registry.by_id.contains_key(target_id)
                {
                    (emitter.emit)(EngineEvent::CommandFailed {
                        request_id,
                        code: ProtocolErrorCode::EntityNotFound,
                        error: format!("Entity '{target_id}' does not exist"),
                    });
                    continue;
                }
                registry.selected_entity_id = entity_id.clone();
                (emitter.emit)(EngineEvent::EntitySelected {
                    entity_id,
                    source: SelectionSource::Editor,
                });
                (emitter.emit)(EngineEvent::CommandCompleted {
                    request_id,
                    summary: Some("Selection updated".to_string()),
                });
            }
            EditorCommand::RenameEntity { entity_id, name } => {
                if let Some(&ecs_entity) = registry.by_id.get(&entity_id)
                    && let Ok((_, mut meta, _, _)) = entity_query.get_mut(ecs_entity)
                {
                    meta.name = name.clone();
                    (emitter.emit)(EngineEvent::CommandCompleted {
                        request_id,
                        summary: Some(format!("Renamed '{entity_id}' to '{name}'")),
                    });
                } else {
                    (emitter.emit)(EngineEvent::CommandFailed {
                        request_id,
                        code: ProtocolErrorCode::EntityNotFound,
                        error: format!("Entity '{entity_id}' not found"),
                    });
                }
            }
            EditorCommand::SetTransform {
                entity_id,
                position,
                rotation_euler_deg,
                scale,
            } => {
                if let Some(&ecs_entity) = registry.by_id.get(&entity_id)
                    && let Ok((mut transform, mut meta, _, _)) = entity_query.get_mut(ecs_entity)
                {
                    if let Some(p) = position {
                        transform.translation = Vec3::from_array(p);
                    }
                    if let Some(r) = rotation_euler_deg {
                        meta.rotation_euler_deg = r;
                        transform.rotation = euler_deg_to_quat(r);
                    }
                    if let Some(s) = scale {
                        transform.scale = Vec3::from_array(s);
                    }
                    (emitter.emit)(EngineEvent::CommandCompleted {
                        request_id,
                        summary: Some(format!("Updated transform for '{entity_id}'")),
                    });
                } else {
                    (emitter.emit)(EngineEvent::CommandFailed {
                        request_id,
                        code: ProtocolErrorCode::EntityNotFound,
                        error: format!("Entity '{entity_id}' not found"),
                    });
                }
            }
            EditorCommand::SetMaterial {
                entity_id,
                base_color,
                metallic,
                roughness,
            } => {
                if let Some(&ecs_entity) = registry.by_id.get(&entity_id)
                    && let Ok((_, mut meta, Some(mat_handle), _)) = entity_query.get_mut(ecs_entity)
                {
                    if let Some(mat) = materials.get_mut(&mat_handle.0) {
                        mat.base_color = Color::srgba(
                            base_color[0],
                            base_color[1],
                            base_color[2],
                            base_color[3],
                        );
                        mat.metallic = metallic;
                        mat.perceptual_roughness = roughness;
                    }
                    meta.material_state = Some(MaterialState {
                        base_color,
                        metallic,
                        roughness,
                    });
                    (emitter.emit)(EngineEvent::CommandCompleted {
                        request_id,
                        summary: Some(format!("Updated PBR material for '{entity_id}'")),
                    });
                } else {
                    (emitter.emit)(EngineEvent::CommandFailed {
                        request_id,
                        code: ProtocolErrorCode::EntityNotFound,
                        error: format!("Mesh/material entity '{entity_id}' not found"),
                    });
                }
            }
            EditorCommand::SetLight {
                entity_id,
                intensity,
                color,
                shadows_enabled,
            } => {
                if let Some(&ecs_entity) = registry.by_id.get(&entity_id)
                    && let Ok((_, mut meta, _, Some(mut light))) = entity_query.get_mut(ecs_entity)
                {
                    let shadows_allowed = quality_cfg.preset == QualityPreset::Standard;
                    light.illuminance = intensity;
                    light.color = Color::srgb(color[0], color[1], color[2]);
                    light.shadow_maps_enabled = shadows_allowed && shadows_enabled;
                    meta.light_state = Some(vanguard_protocol::LightState {
                        intensity,
                        color,
                        shadows_enabled,
                    });
                    (emitter.emit)(EngineEvent::CommandCompleted {
                        request_id,
                        summary: Some(format!("Updated light '{entity_id}'")),
                    });
                } else {
                    (emitter.emit)(EngineEvent::CommandFailed {
                        request_id,
                        code: ProtocolErrorCode::EntityNotFound,
                        error: format!("Light entity '{entity_id}' not found"),
                    });
                }
            }
            EditorCommand::DeleteEntity { entity_id } => {
                if let Some(ecs_entity) = registry.by_id.remove(&entity_id) {
                    commands.entity(ecs_entity).despawn();
                    if registry.selected_entity_id.as_deref() == Some(&entity_id) {
                        registry.selected_entity_id = None;
                    }
                    (emitter.emit)(EngineEvent::CommandCompleted {
                        request_id,
                        summary: Some(format!("Deleted entity '{entity_id}'")),
                    });
                } else {
                    (emitter.emit)(EngineEvent::CommandFailed {
                        request_id,
                        code: ProtocolErrorCode::EntityNotFound,
                        error: format!("Entity '{entity_id}' not found"),
                    });
                }
            }
            EditorCommand::SetCameraPreset { preset } => {
                if let Ok((mut orbit, mut cam_transform, _)) = camera_query.single_mut() {
                    apply_camera_preset(&mut orbit, preset);
                    *cam_transform = compute_orbit_transform(&orbit);
                    (emitter.emit)(EngineEvent::CommandCompleted {
                        request_id,
                        summary: Some("Viewport camera preset applied".to_string()),
                    });
                } else {
                    (emitter.emit)(EngineEvent::CommandFailed {
                        request_id,
                        code: ProtocolErrorCode::EngineInternalError,
                        error: "Primary viewport camera not found".to_string(),
                    });
                }
            }
            EditorCommand::SetQuality { quality } => {
                quality_cfg.preset = quality;
                let shadows_allowed = quality == QualityPreset::Standard;
                for (_, meta, _, light_opt) in entity_query.iter_mut() {
                    if let Some(mut light) = light_opt {
                        let wants_shadows = meta
                            .light_state
                            .as_ref()
                            .map(|l| l.shadows_enabled)
                            .unwrap_or(true);
                        light.shadow_maps_enabled = shadows_allowed && wants_shadows;
                    }
                }
                if let Ok((_, _, mut msaa)) = camera_query.single_mut() {
                    *msaa = match quality {
                        QualityPreset::Standard => Msaa::Sample4,
                        QualityPreset::Reduced => Msaa::Off,
                    };
                }
                (emitter.emit)(EngineEvent::CommandCompleted {
                    request_id,
                    summary: Some(format!("Viewport quality preset set to {quality:?}")),
                });
            }
            EditorCommand::LoadSnapshot {
                scene_name,
                entities,
            } => {
                for (_, ecs_entity) in registry.by_id.drain() {
                    commands.entity(ecs_entity).despawn();
                }
                registry.scene_name = scene_name.clone();
                registry.selected_entity_id = None;
                let shadows_allowed = quality_cfg.preset == QualityPreset::Standard;
                for state in &entities {
                    spawn_entity_from_state(
                        &mut commands,
                        &mut meshes,
                        &mut materials,
                        &mut registry,
                        state,
                        shadows_allowed,
                    );
                }
                (emitter.emit)(EngineEvent::CommandCompleted {
                    request_id: request_id.clone(),
                    summary: Some(format!(
                        "Loaded scene '{scene_name}' ({} entities)",
                        entities.len()
                    )),
                });
                (emitter.emit)(EngineEvent::SceneSnapshot {
                    request_id,
                    scene_name,
                    entities,
                    selected_entity_id: None,
                });
            }
        }
    }
}
