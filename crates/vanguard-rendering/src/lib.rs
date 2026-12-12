use bevy::input::mouse::{MouseMotion, MouseScrollUnit, MouseWheel};
use bevy::input::touch::Touches;
use bevy::picking::mesh_picking::ray_cast::{MeshRayCast, MeshRayCastSettings};
use bevy::prelude::*;
use std::collections::HashMap;
use vanguard_protocol::{
    CameraPreset, LightState, MaterialState, PrimitiveShape, QualityPreset, SceneEntityState,
};

#[derive(Component, Debug, Clone)]
pub struct VanguardEntityMeta {
    pub entity_id: String,
    pub name: String,
    pub kind: String,
    pub parent_id: Option<String>,
    pub primitive: Option<PrimitiveShape>,
    pub rotation_euler_deg: [f32; 3],
    pub material_state: Option<MaterialState>,
    pub light_state: Option<LightState>,
}

#[derive(Component, Debug)]
pub struct ViewportOrbitCamera {
    pub focus: Vec3,
    pub yaw: f32,
    pub pitch: f32,
    pub distance: f32,
}

impl Default for ViewportOrbitCamera {
    fn default() -> Self {
        Self {
            focus: Vec3::new(0.0, 0.65, 0.0),
            yaw: -0.65,
            pitch: 0.42,
            distance: 6.2,
        }
    }
}

#[derive(Resource, Default)]
pub struct VanguardSceneRegistry {
    pub scene_name: String,
    pub selected_entity_id: Option<String>,
    pub by_id: HashMap<String, Entity>,
}

#[derive(Resource, Default)]
pub struct ViewportPointerState {
    pub press_origin: Option<Vec2>,
    pub active_touch_count: usize,
    pub last_pinch_distance: Option<f32>,
    pub last_two_finger_midpoint: Option<Vec2>,
    pub pending_viewport_selection: Option<Option<String>>,
}

#[derive(Resource)]
pub struct ViewportQualityConfig {
    pub preset: QualityPreset,
}

impl Default for ViewportQualityConfig {
    fn default() -> Self {
        Self {
            preset: QualityPreset::Standard,
        }
    }
}

pub struct VanguardRenderingPlugin;

impl Plugin for VanguardRenderingPlugin {
    fn build(&self, app: &mut App) {
        app.init_resource::<VanguardSceneRegistry>()
            .init_resource::<ViewportPointerState>()
            .init_resource::<ViewportQualityConfig>()
            .insert_resource(ClearColor(Color::srgb(0.06, 0.065, 0.075)))
            .insert_resource(GlobalAmbientLight {
                color: Color::srgb(0.85, 0.9, 1.0),
                brightness: 180.0,
                ..default()
            })
            .add_systems(Startup, setup_foundation_scene)
            .add_systems(
                Update,
                (
                    orbit_camera_controls,
                    viewport_pointer_picking,
                    draw_stage_grid,
                    draw_selection_gizmo,
                ),
            );
    }
}

pub fn create_primitive_mesh(meshes: &mut Assets<Mesh>, shape: PrimitiveShape) -> Handle<Mesh> {
    match shape {
        PrimitiveShape::Cube => meshes.add(Cuboid::new(1.0, 1.0, 1.0)),
        PrimitiveShape::Sphere => meshes.add(Sphere::new(0.55).mesh().uv(36, 18)),
        PrimitiveShape::Plane => meshes.add(Plane3d::default().mesh().size(12.0, 12.0)),
        PrimitiveShape::Cylinder => meshes.add(Cylinder::new(0.45, 1.2)),
    }
}

pub fn euler_deg_to_quat(deg: [f32; 3]) -> Quat {
    Quat::from_euler(
        EulerRot::XYZ,
        deg[0].to_radians(),
        deg[1].to_radians(),
        deg[2].to_radians(),
    )
}

pub fn apply_camera_preset(cam: &mut ViewportOrbitCamera, preset: CameraPreset) {
    match preset {
        CameraPreset::Perspective | CameraPreset::Reset => {
            *cam = ViewportOrbitCamera::default();
        }
        CameraPreset::Top => {
            cam.yaw = 0.0;
            cam.pitch = 1.48;
            cam.distance = 8.0;
        }
        CameraPreset::Front => {
            cam.yaw = 0.0;
            cam.pitch = 0.08;
            cam.distance = 6.5;
        }
        CameraPreset::Side => {
            cam.yaw = std::f32::consts::FRAC_PI_2;
            cam.pitch = 0.08;
            cam.distance = 6.5;
        }
    }
}

pub fn spawn_entity_from_state(
    commands: &mut Commands,
    meshes: &mut Assets<Mesh>,
    materials: &mut Assets<StandardMaterial>,
    registry: &mut VanguardSceneRegistry,
    state: &SceneEntityState,
    shadows_allowed: bool,
) -> Option<Entity> {
    let transform = Transform::from_translation(Vec3::from_array(state.position))
        .with_rotation(euler_deg_to_quat(state.rotation_euler_deg))
        .with_scale(Vec3::from_array(state.scale));

    let meta = VanguardEntityMeta {
        entity_id: state.entity_id.clone(),
        name: state.name.clone(),
        kind: state.kind.clone(),
        parent_id: state.parent_id.clone(),
        primitive: state.primitive,
        rotation_euler_deg: state.rotation_euler_deg,
        material_state: state.material.clone(),
        light_state: state.light.clone(),
    };

    let spawned = match state.kind.as_str() {
        "mesh" => {
            let shape = state.primitive.unwrap_or(PrimitiveShape::Cube);
            let mat = state.material.clone().unwrap_or(MaterialState {
                base_color: [0.65, 0.68, 0.74, 1.0],
                metallic: 0.15,
                roughness: 0.45,
            });
            commands
                .spawn((
                    Mesh3d(create_primitive_mesh(meshes, shape)),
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
                    transform,
                    meta,
                ))
                .id()
        }
        "light" => {
            let light = state.light.clone().unwrap_or(LightState {
                intensity: 14_000.0,
                color: [1.0, 0.96, 0.9],
                shadows_enabled: true,
            });
            commands
                .spawn((
                    DirectionalLight {
                        illuminance: light.intensity,
                        color: Color::srgb(light.color[0], light.color[1], light.color[2]),
                        shadow_maps_enabled: shadows_allowed && light.shadows_enabled,
                        ..default()
                    },
                    transform,
                    meta,
                ))
                .id()
        }
        // Camera/group metadata entities remain tracked in ECS without replacing primary orbit camera
        _ => commands.spawn((transform, meta)).id(),
    };

    registry.by_id.insert(state.entity_id.clone(), spawned);
    Some(spawned)
}

fn setup_foundation_scene(
    mut commands: Commands,
    mut meshes: ResMut<Assets<Mesh>>,
    mut materials: ResMut<Assets<StandardMaterial>>,
    mut registry: ResMut<VanguardSceneRegistry>,
    quality_cfg: Res<ViewportQualityConfig>,
) {
    registry.scene_name = "Foundation Stage".to_string();

    // Primary perspective viewport camera (Msaa::Off in Reduced/mobile preset for WebGL2 stability)
    let orbit = ViewportOrbitCamera::default();
    let cam_transform = compute_orbit_transform(&orbit);
    let msaa = match quality_cfg.preset {
        QualityPreset::Standard => Msaa::Sample4,
        QualityPreset::Reduced => Msaa::Off,
    };
    commands.spawn((Camera3d::default(), orbit, cam_transform, msaa));

    let initial_entities = vec![
        SceneEntityState {
            entity_id: "entity-stage-floor".to_string(),
            name: "Stage Floor".to_string(),
            kind: "mesh".to_string(),
            parent_id: None,
            position: [0.0, 0.0, 0.0],
            rotation_euler_deg: [0.0, 0.0, 0.0],
            scale: [1.0, 1.0, 1.0],
            primitive: Some(PrimitiveShape::Plane),
            material: Some(MaterialState {
                base_color: [0.11, 0.12, 0.135, 1.0],
                metallic: 0.08,
                roughness: 0.78,
            }),
            light: None,
        },
        SceneEntityState {
            entity_id: "entity-calibration-cube".to_string(),
            name: "Calibration Block".to_string(),
            kind: "mesh".to_string(),
            parent_id: None,
            position: [0.0, 0.55, 0.0],
            rotation_euler_deg: [0.0, 24.0, 0.0],
            scale: [1.0, 1.0, 1.0],
            primitive: Some(PrimitiveShape::Cube),
            material: Some(MaterialState {
                base_color: [0.76, 0.48, 0.2, 1.0],
                metallic: 0.25,
                roughness: 0.36,
            }),
            light: None,
        },
        SceneEntityState {
            entity_id: "entity-chrome-sphere".to_string(),
            name: "Reference Sphere".to_string(),
            kind: "mesh".to_string(),
            parent_id: None,
            position: [1.65, 0.55, -0.4],
            rotation_euler_deg: [0.0, 0.0, 0.0],
            scale: [1.0, 1.0, 1.0],
            primitive: Some(PrimitiveShape::Sphere),
            material: Some(MaterialState {
                base_color: [0.72, 0.76, 0.82, 1.0],
                metallic: 0.88,
                roughness: 0.18,
            }),
            light: None,
        },
        SceneEntityState {
            entity_id: "entity-key-sun".to_string(),
            name: "Key Sun Light".to_string(),
            kind: "light".to_string(),
            parent_id: None,
            position: [5.0, 8.5, 4.5],
            rotation_euler_deg: [-52.0, 38.0, 0.0],
            scale: [1.0, 1.0, 1.0],
            primitive: None,
            material: None,
            light: Some(LightState {
                intensity: 14_000.0,
                color: [1.0, 0.96, 0.9],
                shadows_enabled: true,
            }),
        },
    ];

    let shadows_allowed = quality_cfg.preset == QualityPreset::Standard;
    for state in &initial_entities {
        spawn_entity_from_state(
            &mut commands,
            &mut meshes,
            &mut materials,
            &mut registry,
            state,
            shadows_allowed,
        );
    }
    registry.selected_entity_id = Some("entity-calibration-cube".to_string());
}

pub fn compute_orbit_transform(orbit: &ViewportOrbitCamera) -> Transform {
    let rotation = Quat::from_euler(EulerRot::YXZ, orbit.yaw, -orbit.pitch, 0.0);
    let offset = rotation * Vec3::new(0.0, 0.0, orbit.distance);
    Transform::from_translation(orbit.focus + offset).looking_at(orbit.focus, Vec3::Y)
}

#[allow(clippy::too_many_arguments)]
fn orbit_camera_controls(
    mouse_buttons: Res<ButtonInput<MouseButton>>,
    keys: Res<ButtonInput<KeyCode>>,
    touches: Res<Touches>,
    mut motion_reader: MessageReader<MouseMotion>,
    mut wheel_reader: MessageReader<MouseWheel>,
    mut pointer_state: ResMut<ViewportPointerState>,
    time: Res<Time>,
    mut camera_query: Query<(&mut ViewportOrbitCamera, &mut Transform)>,
) {
    let Ok((mut orbit, mut transform)) = camera_query.single_mut() else {
        motion_reader.clear();
        wheel_reader.clear();
        return;
    };

    let active_touches: Vec<_> = touches.iter().collect();
    if active_touches.len() != pointer_state.active_touch_count {
        pointer_state.active_touch_count = active_touches.len();
        pointer_state.last_pinch_distance = None;
        pointer_state.last_two_finger_midpoint = None;
    }

    if active_touches.len() == 1 {
        let delta = active_touches[0].delta();
        orbit.yaw -= delta.x * 0.0065;
        orbit.pitch = (orbit.pitch + delta.y * 0.0065).clamp(-1.48, 1.48);
        motion_reader.clear();
        wheel_reader.clear();
    } else if active_touches.len() >= 2 {
        let p0 = active_touches[0].position();
        let p1 = active_touches[1].position();
        let dist = p0.distance(p1);
        let midpoint = (p0 + p1) * 0.5;

        if let Some(prev_dist) = pointer_state.last_pinch_distance {
            let pinch_delta = dist - prev_dist;
            orbit.distance = (orbit.distance - pinch_delta * 0.025).clamp(1.2, 60.0);
        }
        if let Some(prev_mid) = pointer_state.last_two_finger_midpoint {
            let pan_delta = midpoint - prev_mid;
            let right = *transform.right();
            let up = *transform.up();
            let pan_speed = orbit.distance * 0.0022;
            orbit.focus -= right * pan_delta.x * pan_speed;
            orbit.focus += up * pan_delta.y * pan_speed;
        }
        pointer_state.last_pinch_distance = Some(dist);
        pointer_state.last_two_finger_midpoint = Some(midpoint);
        motion_reader.clear();
        wheel_reader.clear();
    } else {
        let mut delta = Vec2::ZERO;
        for ev in motion_reader.read() {
            delta += ev.delta;
        }

        if mouse_buttons.pressed(MouseButton::Right) || mouse_buttons.pressed(MouseButton::Left) {
            orbit.yaw -= delta.x * 0.0055;
            orbit.pitch = (orbit.pitch + delta.y * 0.0055).clamp(-1.48, 1.48);
        } else if mouse_buttons.pressed(MouseButton::Middle) {
            let right = *transform.right();
            let up = *transform.up();
            let pan_speed = orbit.distance * 0.0018;
            orbit.focus -= right * delta.x * pan_speed;
            orbit.focus += up * delta.y * pan_speed;
        }

        for wheel in wheel_reader.read() {
            let scroll = match wheel.unit {
                MouseScrollUnit::Line => wheel.y * 0.55,
                MouseScrollUnit::Pixel => wheel.y * 0.01,
            };
            orbit.distance = (orbit.distance - scroll).clamp(1.2, 60.0);
        }
    }

    // Keyboard WASD/QE navigation
    let mut move_dir = Vec3::ZERO;
    let forward = transform.forward().as_vec3();
    let right = transform.right().as_vec3();
    if keys.pressed(KeyCode::KeyW) {
        move_dir += forward;
    }
    if keys.pressed(KeyCode::KeyS) {
        move_dir -= forward;
    }
    if keys.pressed(KeyCode::KeyD) {
        move_dir += right;
    }
    if keys.pressed(KeyCode::KeyA) {
        move_dir -= right;
    }
    if keys.pressed(KeyCode::KeyE) {
        move_dir += Vec3::Y;
    }
    if keys.pressed(KeyCode::KeyQ) {
        move_dir -= Vec3::Y;
    }
    if move_dir.length_squared() > 0.0001 {
        orbit.focus += move_dir.normalize() * (4.0 * time.delta_secs());
    }

    *transform = compute_orbit_transform(&orbit);
}

fn viewport_pointer_picking(
    mouse_buttons: Res<ButtonInput<MouseButton>>,
    touches: Res<Touches>,
    windows: Query<&Window>,
    camera_query: Query<(&Camera, &GlobalTransform), With<ViewportOrbitCamera>>,
    mut ray_cast: MeshRayCast,
    meta_query: Query<&VanguardEntityMeta>,
    mut registry: ResMut<VanguardSceneRegistry>,
    mut pointer_state: ResMut<ViewportPointerState>,
) {
    let Ok(window) = windows.single() else {
        return;
    };

    if mouse_buttons.just_pressed(MouseButton::Left) {
        pointer_state.press_origin = window.cursor_position();
    }

    let mut pick_pos: Option<Vec2> = None;

    if mouse_buttons.just_released(MouseButton::Left)
        && let (Some(start), Some(end)) = (pointer_state.press_origin.take(), window.cursor_position())
        && start.distance(end) < 6.0
    {
        pick_pos = Some(end);
    }

    for touch in touches.iter_just_released() {
        if touch.start_position().distance(touch.position()) < 10.0 {
            pick_pos = Some(touch.position());
            break;
        }
    }

    let Some(screen_pos) = pick_pos else {
        return;
    };
    let Ok((camera, cam_transform)) = camera_query.single() else {
        return;
    };
    let Ok(ray) = camera.viewport_to_world(cam_transform, screen_pos) else {
        return;
    };

    let hits = ray_cast.cast_ray(ray, &MeshRayCastSettings::default());
    let mut selected_id: Option<String> = None;
    for (hit_entity, _) in hits {
        if let Ok(meta) = meta_query.get(*hit_entity) {
            if meta.entity_id == "entity-stage-floor" && hits.len() > 1 {
                continue;
            }
            selected_id = Some(meta.entity_id.clone());
            break;
        }
    }

    if let Some(id) = selected_id {
        registry.selected_entity_id = Some(id.clone());
        pointer_state.pending_viewport_selection = Some(Some(id));
    }
}

fn draw_stage_grid(mut gizmos: Gizmos) {
    let half_extent = 6;
    let y = 0.004;
    let minor_color = Color::srgba(0.24, 0.27, 0.31, 0.55);
    let x_axis_color = Color::srgba(0.68, 0.30, 0.28, 0.75);
    let z_axis_color = Color::srgba(0.28, 0.48, 0.72, 0.75);

    for i in -half_extent..=half_extent {
        let f = i as f32;
        let line_color_z = if i == 0 { z_axis_color } else { minor_color };
        let line_color_x = if i == 0 { x_axis_color } else { minor_color };
        gizmos.line(
            Vec3::new(f, y, -(half_extent as f32)),
            Vec3::new(f, y, half_extent as f32),
            line_color_z,
        );
        gizmos.line(
            Vec3::new(-(half_extent as f32), y, f),
            Vec3::new(half_extent as f32, y, f),
            line_color_x,
        );
    }
}

fn draw_selection_gizmo(
    registry: Res<VanguardSceneRegistry>,
    query: Query<(&Transform, &VanguardEntityMeta)>,
    mut gizmos: Gizmos,
) {
    let Some(ref selected_id) = registry.selected_entity_id else {
        return;
    };
    let Some(&entity) = registry.by_id.get(selected_id) else {
        return;
    };
    let Ok((transform, meta)) = query.get(entity) else {
        return;
    };

    let base_extent = match meta.primitive {
        Some(PrimitiveShape::Plane) => Vec3::new(12.05, 0.08, 12.05),
        Some(PrimitiveShape::Sphere) => Vec3::splat(1.18),
        Some(PrimitiveShape::Cylinder) => Vec3::new(0.98, 1.28, 0.98),
        _ => Vec3::splat(1.08),
    };

    let gizmo_transform = Transform {
        translation: transform.translation,
        rotation: transform.rotation,
        scale: transform.scale * base_extent,
    };

    gizmos.cuboid(gizmo_transform, Color::srgb(0.96, 0.62, 0.12));
}

pub fn collect_snapshot(
    registry: &VanguardSceneRegistry,
    query: &Query<(&Transform, &VanguardEntityMeta)>,
) -> Vec<SceneEntityState> {
    let mut list: Vec<SceneEntityState> = query
        .iter()
        .map(|(transform, meta)| SceneEntityState {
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
        })
        .collect();
    list.sort_by(|a, b| a.name.cmp(&b.name));
    let _ = registry;
    list
}
