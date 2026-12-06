import math
from pathlib import Path
import numpy as np
import bpy
from mathutils import Vector

WORKSPACE = Path(r"c:\Users\junwen\Documents\ChatGPT\TimeMate-Antigravity-2026-11-20\TimeMate-Antigravity-Workspace")
ASSETS = WORKSPACE / ".scratch" / "immersive-room" / "assets3d"
RAW_CC0 = ASSETS / "raw_cc0"
BAKED_AI_DIR = ASSETS / "baked_mobile_ai"
BAKED_AI_DIR.mkdir(parents=True, exist_ok=True)

OUT_TREES_PNG = BAKED_AI_DIR / "tex_window_trees_dof_rgba.png"
OUT_SKY_PNG = BAKED_AI_DIR / "tex_window_sky_bokeh.png"

# ---------------------------------------------------------------------------
# 1. Standalone Outdoor Scene Setup with Physically Calibrated Cycles f/2.2 DoF
# ---------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 128
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 8
scene.cycles.diffuse_bounces = 4
scene.cycles.glossy_bounces = 4
scene.cycles.transparent_max_bounces = 24
scene.cycles.sample_clamp_indirect = 8.0

try:
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium Contrast"
except Exception:
    scene.view_settings.view_transform = "Filmic"
scene.view_settings.exposure = 0.15

scene.render.resolution_x = 1024
scene.render.resolution_y = 1024
scene.render.resolution_percentage = 100

world = bpy.data.worlds.new("OutdoorNightWorld")
scene.world = world
bg = world.node_tree.nodes.get("Background")
if bg:
    bg.inputs["Color"].default_value = (0.012, 0.022, 0.055, 1.0)
    bg.inputs["Strength"].default_value = 0.55

# Camera matching room's North Window optical axis (1.43m south of window plane y=2.13)
CAM_LOC = Vector((-0.35, 0.70, 1.56))
CAM_TGT = Vector((-0.35, 10.0, 1.66))

cam_data = bpy.data.cameras.new("WindowDoFCam")
cam_data.sensor_fit = "HORIZONTAL"
cam_data.sensor_width = 80.0
cam_data.lens = 48.0  # ~79.6 deg horizontal & vertical FOV, 21.8mm physical entrance pupil at f/2.2
cam_data.clip_start = 0.1
cam_data.clip_end = 250.0
cam_data.dof.use_dof = True
cam_data.dof.focus_distance = 1.43  # Focused inside at desk / window mullions
cam_data.dof.aperture_fstop = 2.2
cam_data.dof.aperture_blades = 6
cam_data.dof.aperture_rotation = math.radians(15.0)

cam_obj = bpy.data.objects.new("WindowDoFCam", cam_data)
cam_obj.location = CAM_LOC
cam_obj.rotation_euler = (CAM_TGT - CAM_LOC).to_track_quat("-Z", "Y").to_euler()
scene.collection.objects.link(cam_obj)
scene.camera = cam_obj

col_trees = bpy.data.collections.new("01_NearNocturnalTrees")
col_sky = bpy.data.collections.new("02_FarSkyAndBokeh")
scene.collection.children.link(col_trees)
scene.collection.children.link(col_sky)


def link_to(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


# ---------------------------------------------------------------------------
# 2. Import High-Poly CC0 Jacaranda Tree (3.86M tris intact!) & Nocturnal Grade
# ---------------------------------------------------------------------------
jacaranda_path = RAW_CC0 / "jacaranda_tree" / "jacaranda_tree_1k.gltf"
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=str(jacaranda_path))
imp_objs = [o for o in bpy.data.objects if o not in before]
tree_meshes = [o for o in imp_objs if o.type == "MESH"]
bpy.context.view_layer.update()

# Measure bounding box of raw tree and normalize root pivot to bottom-center
pts = [m.matrix_world @ Vector(c) for m in tree_meshes for c in m.bound_box]
min_v = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
max_v = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
dims = max_v - min_v
center_bot = Vector(((min_v.x + max_v.x) * 0.5, (min_v.y + max_v.y) * 0.5, min_v.z))
raw_height = max(dims.z, 1e-4)
print(f"JACARANDA_RAW_DIMS: {dims.x:.2f} x {dims.y:.2f} x {dims.z:.2f}", flush=True)

# Re-grade Jacaranda materials to deep nocturnal indigo-slate / midnight-olive (<3% cool night contrast)
for m in tree_meshes:
    for mat in m.data.materials:
        if not mat or not mat.node_tree:
            continue
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        mname = mat.name.lower()
        if "leaves" in mname:
            # Keep existing Alpha link intact! Only re-grade Base Color into deep nocturnal blue-green slate
            if bsdf.inputs["Base Color"].is_linked:
                src_sock = bsdf.inputs["Base Color"].links[0].from_socket
                hsv = nt.nodes.new("ShaderNodeHueSaturation")
                hsv.inputs["Saturation"].default_value = 0.25
                hsv.inputs["Value"].default_value = 0.34
                nt.links.new(src_sock, hsv.inputs["Color"])

                mix = nt.nodes.new("ShaderNodeMix")
                mix.data_type = "RGBA"
                mix.blend_type = "MULTIPLY"
                mix.inputs[0].default_value = 0.90
                mix.inputs[7].default_value = (0.08, 0.16, 0.24, 1.0)
                nt.links.new(hsv.outputs["Color"], mix.inputs[6])
                nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
            else:
                bsdf.inputs["Base Color"].default_value = (0.04, 0.08, 0.11, 1.0)
            bsdf.inputs["Roughness"].default_value = 0.70
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.28
            if "Subsurface Weight" in bsdf.inputs:
                bsdf.inputs["Subsurface Weight"].default_value = 0.05
        else:
            # Trunk & branches: dark moonlit slate-espresso
            if bsdf.inputs["Base Color"].is_linked:
                src_sock = bsdf.inputs["Base Color"].links[0].from_socket
                hsv = nt.nodes.new("ShaderNodeHueSaturation")
                hsv.inputs["Saturation"].default_value = 0.20
                hsv.inputs["Value"].default_value = 0.26
                nt.links.new(src_sock, hsv.inputs["Color"])
                mix = nt.nodes.new("ShaderNodeMix")
                mix.data_type = "RGBA"
                mix.blend_type = "MULTIPLY"
                mix.inputs[0].default_value = 0.85
                mix.inputs[7].default_value = (0.14, 0.15, 0.20, 1.0)
                nt.links.new(hsv.outputs["Color"], mix.inputs[6])
                nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
            else:
                bsdf.inputs["Base Color"].default_value = (0.05, 0.05, 0.06, 1.0)
            bsdf.inputs["Roughness"].default_value = 0.84

# Wrap raw mesh inside a normalized master empty (bottom-center at 0,0,0; height = 1.0m)
master_tree = bpy.data.objects.new("JacarandaMaster", None)
col_trees.objects.link(master_tree)
for o in imp_objs:
    link_to(o, col_trees)
    if o.parent is None:
        o.parent = master_tree
        o.location = o.location - center_bot
master_scale = 1.0 / raw_height
master_tree.scale = (master_scale, master_scale, master_scale)

# Place 2 asymmetric framing trees on left and lower-right edges, keeping 55-65% center-right sky open!
# Note: camera is at x=-0.35, y=0.70, z=1.56 looking +Y.
tree_placements = [
    # (loc, rot_z_deg, height_m)
    ((-2.48, 3.20, -0.95), 24.0, 3.85),   # Left courtyard tree reaching gracefully into left & upper-left panes
    ((1.62, 3.45, -1.25), -58.0, 3.35),   # Lower-right edge branches framing right side without blocking moon/sky
]

for idx, (loc, rot_deg, target_h) in enumerate(tree_placements):
    if idx == 0:
        # Use master_tree directly for instance 0
        master_tree.location = loc
        master_tree.rotation_euler = (0.0, 0.0, math.radians(rot_deg))
        s = target_h / raw_height
        master_tree.scale = (s, s, s)
    else:
        inst_root = bpy.data.objects.new(f"JacarandaInst_{idx}", None)
        inst_root.location = loc
        inst_root.rotation_euler = (0.0, 0.0, math.radians(rot_deg))
        s = target_h / raw_height
        inst_root.scale = (s, s, s)
        col_trees.objects.link(inst_root)
        for src_m in tree_meshes:
            dup = src_m.copy()  # Shares mesh datablock -> minimal RAM!
            dup.name = f"{src_m.name}_inst{idx}"
            dup.parent = inst_root
            col_trees.objects.link(dup)

# Outdoor lighting for Pass 1 (Cool moonlight rim + subtle 2400K indoor spill on closest twigs)
def add_outdoor_light(name, ltype, loc, energy, color, rot=(0, 0, 0), size=2.0, radius=0.3):
    ld = bpy.data.lights.new(name, type=ltype)
    ld.energy = energy
    ld.color = color
    if ltype == "AREA":
        ld.size = size
    elif ltype == "POINT":
        ld.shadow_soft_size = radius
    lo = bpy.data.objects.new(name, ld)
    lo.location = loc
    lo.rotation_euler = rot
    lo.visible_camera = False
    lo.visible_glossy = False
    col_trees.objects.link(lo)
    return lo


# Cool silver-blue moonlight rim from upper-north-east back-lighting the leaf silhouettes
moon_rim_loc = Vector((1.8, 5.8, 5.4))
moon_rim_rot = (Vector((-0.35, 3.1, 1.8)) - moon_rim_loc).to_track_quat("-Z", "Y").to_euler()
add_outdoor_light("Light_MoonRim", "AREA", moon_rim_loc, 920.0, (0.44, 0.64, 1.0), rot=moon_rim_rot, size=3.8)

# Soft cool zenith sky fill so interior foliage reads deep indigo-slate rather than pure black crush
sky_fill_loc = Vector((-0.35, 2.5, 6.2))
sky_fill_rot = (Vector((-0.35, 3.1, 1.6)) - sky_fill_loc).to_track_quat("-Z", "Y").to_euler()
add_outdoor_light("Light_SkyCoolFill", "AREA", sky_fill_loc, 320.0, (0.36, 0.52, 0.90), rot=sky_fill_rot, size=5.5)

# Very subtle warm 2400K indoor desk-lamp spill kissing only the closest lower twigs
spill_loc = Vector((-0.35, 2.05, 1.48))
spill_rot = (Vector((-0.35, 3.2, 1.55)) - spill_loc).to_track_quat("-Z", "Y").to_euler()
add_outdoor_light("Light_IndoorWarmSpill", "AREA", spill_loc, 14.0, (1.0, 0.56, 0.18), rot=spill_rot, size=1.2)

# ---------------------------------------------------------------------------
# 3. Render Pass 1: Near Nocturnal Tree Canopy (1024x1024 RGBA Transparent)
# ---------------------------------------------------------------------------
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.filepath = str(OUT_TREES_PNG)
bpy.ops.render.render(write_still=True)

# Validate alpha distribution
img_t = bpy.data.images.load(str(OUT_TREES_PNG), check_existing=False)
t_buf = np.array(img_t.pixels[:], dtype=np.float32).reshape((1024, 1024, 4))
transparent_ratio = float(np.mean(t_buf[..., 3] < 0.05))
opaque_ratio = float(np.mean(t_buf[..., 3] > 0.80))
max_alpha = float(np.max(t_buf[..., 3]))
bpy.data.images.remove(img_t)
print(f"PASS1_TREES_OK: {OUT_TREES_PNG} | transparent_ratio={transparent_ratio:.3f} opaque_ratio={opaque_ratio:.3f} max_alpha={max_alpha:.3f}", flush=True)

# ---------------------------------------------------------------------------
# 4. Build Pass 2 Scene: Distant Night Sky, Crescent Moon, Hills & 3D Bokeh Lights
# ---------------------------------------------------------------------------
for o in col_trees.objects:
    o.hide_render = True
col_trees.hide_render = True

# Procedural crisp high-res sky dome backdrop placed at y = 90m (sharp stars/moon are near infinity,
# wait: at focus_distance=1.43m, f/2.2, 48mm lens, CoC at y=90m is ~0.017 * (48/1.43) ~ 0.6mm on 80mm sensor -> ~7.5px!
# That's realistic gentle atmospheric softness on stars/moon, while y=20..48m windows get creamy 12-22px bokeh!)
sky_w, sky_h = 1024, 1024
yy, xx = np.meshgrid(
    np.linspace(0.0, 1.0, sky_h, dtype=np.float32),
    np.linspace(0.0, 1.0, sky_w, dtype=np.float32),
    indexing="ij",
)
rng = np.random.default_rng(20261206)

col_zenith = np.array([0.016, 0.030, 0.072], dtype=np.float32)
col_mid = np.array([0.036, 0.062, 0.132], dtype=np.float32)
col_horizon = np.array([0.095, 0.112, 0.175], dtype=np.float32)
t_low = np.clip(yy / 0.44, 0.0, 1.0)[..., None]
t_high = np.clip((yy - 0.44) / 0.56, 0.0, 1.0)[..., None]
sky_arr = col_horizon * (1.0 - t_low) + col_mid * t_low
sky_arr = sky_arr * (1.0 - t_high) + col_zenith * t_high

# Soft warm city horizon glow
glow = np.exp(-((yy - 0.30) / 0.15) ** 2) * np.exp(-((xx - 0.50) / 0.45) ** 2)
sky_arr += glow[..., None] * np.array([0.095, 0.062, 0.032], dtype=np.float32)

# Subtle cloud wisps
cloud = (
    np.sin(xx * 8.0 + yy * 3.5) * 0.5
    + np.sin(xx * 19.0 - yy * 7.0 + 1.1) * 0.3
    + np.cos(xx * 34.0 + yy * 12.0) * 0.2
)
cloud_band = np.clip((cloud + 0.18) * 0.52, 0.0, 1.0) * np.exp(-((yy - 0.58) / 0.18) ** 2)
sky_arr += cloud_band[..., None] * np.array([0.042, 0.056, 0.092], dtype=np.float32)

# Distant rolling midnight hill ridge & low urban horizon (grounded seamlessly to bottom edge!)
hill_h = 0.35 + 0.030 * np.sin(xx * 6.0 + 0.6) + 0.016 * np.sin(xx * 13.0 - 0.4)
hill_blend = np.clip((hill_h - yy) / 0.045, 0.0, 1.0)[..., None]
hill_col = np.array([0.018, 0.026, 0.046], dtype=np.float32)
sky_arr = sky_arr * (1.0 - hill_blend * 0.88) + hill_col * (hill_blend * 0.88)

# Crescent moon + cool atmospheric halo in upper-right clear sky pane
mx, my = 0.66, 0.74
md = np.sqrt((xx - mx) ** 2 + (yy - my) ** 2)
moon_halo = np.exp(-(md / 0.14) ** 1.55) * 0.20 + np.exp(-(md / 0.042) ** 2) * 0.35
moon_disc = np.clip((0.020 - md) / 0.004, 0.0, 1.0)
mc = np.sqrt((xx - (mx - 0.008)) ** 2 + (yy - (my + 0.005)) ** 2)
crescent = np.clip(moon_disc - np.clip((0.017 - mc) / 0.004, 0.0, 1.0) * 0.78, 0.0, 1.0)
sky_arr += moon_halo[..., None] * np.array([0.45, 0.58, 0.85], dtype=np.float32)
sky_arr += crescent[..., None] * np.array([1.15, 1.08, 0.92], dtype=np.float32)

# Sparse variable-brightness stars above horizon
for _ in range(150):
    sx = int(rng.uniform(0.05, 0.95) * (sky_w - 1))
    sy = int(rng.uniform(0.46, 0.96) * (sky_h - 1))
    bri = float(rng.uniform(0.22, 0.90) ** 1.5)
    rad = 1 if bri < 0.45 else 2
    tint = np.array([0.84, 0.92, 1.0], dtype=np.float32) if rng.random() > 0.28 else np.array([1.0, 0.90, 0.74], dtype=np.float32)
    y0, y1 = max(0, sy - rad), min(sky_h, sy + rad + 1)
    x0, x1 = max(0, sx - rad), min(sky_w, sx + rad + 1)
    gy, gx = np.mgrid[y0:y1, x0:x1]
    fall = np.exp(-((gx - sx) ** 2 + (gy - sy) ** 2) / (0.65 * rad * rad))
    sky_arr[y0:y1, x0:x1] += fall[..., None] * bri * tint

sky_rgba = np.concatenate([np.clip(sky_arr, 0.0, 1.0), np.ones((sky_h, sky_w, 1), dtype=np.float32)], axis=-1)
sky_tex_path = BAKED_AI_DIR / "_tmp_far_sky_dome.png"
sky_img = bpy.data.images.new("FarSkyDomeTmp", width=sky_w, height=sky_h, alpha=True)
sky_img.pixels[:] = sky_rgba.ravel().tolist()
sky_img.filepath_raw = str(sky_tex_path)
sky_img.file_format = "PNG"
sky_img.save()
bpy.data.images.remove(sky_img)

sky_loaded = bpy.data.images.load(str(sky_tex_path), check_existing=False)
sky_loaded.colorspace_settings.name = "sRGB"
mat_far_sky = bpy.data.materials.new("Mat_FarSkyDome")
nt_s = mat_far_sky.node_tree
nt_s.nodes.clear()
s_out = nt_s.nodes.new("ShaderNodeOutputMaterial")
s_em = nt_s.nodes.new("ShaderNodeEmission")
s_em.inputs["Strength"].default_value = 1.22
s_tex = nt_s.nodes.new("ShaderNodeTexImage")
s_tex.image = sky_loaded
nt_s.links.new(s_tex.outputs["Color"], s_em.inputs["Color"])
nt_s.links.new(s_em.outputs["Emission"], s_out.inputs["Surface"])

# Place huge backdrop plane at y = 90m facing -Y with X left-to-right (+0 -> +1 U)
bpy.ops.mesh.primitive_plane_add(
    size=1.0,
    location=(-0.35, 90.0, 2.55),
    rotation=(math.radians(90.0), 0.0, 0.0),
)
far_plane = bpy.context.active_object
far_plane.name = "FarSkyDomePlane"
far_plane.scale = (168.0, 168.0, 1.0)
far_plane.data.materials.append(mat_far_sky)
link_to(far_plane, col_sky)

# Genuine 3D emissive streetlamps & warm apartment lights at y = 9m..24m -> creamy f/2.2 optical bokeh circles!
def make_bokeh_mat(name, rgb, strength):
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*rgb, 1.0)
    em.inputs["Strength"].default_value = strength
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return m

bokeh_mats = [
    make_bokeh_mat("Mat_BokehAmberWarm", (1.0, 0.56, 0.14), 3.6),
    make_bokeh_mat("Mat_BokehGoldSoft", (1.0, 0.70, 0.26), 2.8),
    make_bokeh_mat("Mat_BokehIvoryWarm", (1.0, 0.84, 0.56), 2.0),
    make_bokeh_mat("Mat_BokehCoolStreet", (0.50, 0.72, 1.0), 1.8),
]

# Place ~45 softly overlapping emissive orbs across the lower city band (y = 8.5m..22m)
for li in range(46):
    dist_y = float(rng.uniform(8.5, 22.0))
    half_x = (dist_y - CAM_LOC.y) * 0.72
    lx = -0.35 + float(rng.uniform(-half_x, half_x))
    max_dz = (dist_y - CAM_LOC.y) * 0.65
    lz = CAM_LOC.z + float(rng.uniform(-max_dz * 0.72, -max_dz * 0.14))
    rad = float(rng.uniform(0.035, 0.095))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=rad, location=(lx, dist_y, lz))
    orb = bpy.context.active_object
    orb.name = f"BokehOrb_{li}"
    p = rng.random()
    if p < 0.50:
        orb.data.materials.append(bokeh_mats[0])
    elif p < 0.78:
        orb.data.materials.append(bokeh_mats[1])
    elif p < 0.90:
        orb.data.materials.append(bokeh_mats[2])
    else:
        orb.data.materials.append(bokeh_mats[3])
    link_to(orb, col_sky)

# Render Pass 2: Far Optical-Bokeh Night Sky (1024x1024 RGB)
scene.render.film_transparent = False
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.filepath = str(OUT_SKY_PNG)
bpy.ops.render.render(write_still=True)

if sky_tex_path.exists():
    sky_tex_path.unlink()

print(f"PASS2_SKY_BOKEH_OK: {OUT_SKY_PNG}", flush=True)
print("WINDOW_DOF_PANORAMA_COMPLETE", flush=True)
