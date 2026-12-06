import math
import os
from pathlib import Path
import numpy as np
import bpy
import bmesh
from mathutils import Vector

WORKSPACE = Path(r"c:\Users\junwen\Documents\ChatGPT\TimeMate-Antigravity-2026-11-20\TimeMate-Antigravity-Workspace")
ROOT = WORKSPACE / ".scratch" / "immersive-room"
ASSETS = ROOT / "assets3d"
RAW_AI = ASSETS / "raw_ai"
RAW_CC0 = ASSETS / "raw_cc0"
TEX_CC0 = ASSETS / "textures_cc0"
BAKED_AI = ASSETS / "baked_mobile_ai"
OUT_RENDERS = Path(r"C:\Users\junwen\.gemini\antigravity\brain\e5cea221-ad94-4308-985e-89a109c6c837\renders_gate_a")
OUT_RENDERS.mkdir(parents=True, exist_ok=True)

# ---------------------------------------------------------------------------
# 1. Reset Scene & Configure Cycles (Exact Gate 3 Settings)
# ---------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 72
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 8
scene.cycles.diffuse_bounces = 5
scene.cycles.glossy_bounces = 4
scene.cycles.transmission_bounces = 8
scene.cycles.transparent_max_bounces = 16
scene.cycles.sample_clamp_indirect = 7.0

try:
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
except Exception:
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium Contrast"
    except Exception:
        scene.view_settings.view_transform = "Filmic"
scene.view_settings.exposure = 0.16

world = bpy.data.worlds.new("TipsyNightWorld")
scene.world = world
bg = world.node_tree.nodes.get("Background")
if bg:
    bg.inputs["Color"].default_value = (0.008, 0.005, 0.004, 1.0)
    bg.inputs["Strength"].default_value = 0.05


def get_col(name):
    col = bpy.data.collections.new(name)
    scene.collection.children.link(col)
    return col


COL_ARCH = get_col("01_Architecture")
COL_FURN = get_col("02_Furniture")
COL_HERO = get_col("03_HeroProps")
COL_DECO = get_col("04_Decor")
COL_LIGHTS = get_col("05_Lights")
COL_SOCKETS = get_col("06_Sockets")
COL_CAMS = get_col("07_Cameras")


def link_obj(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def add_socket(name, loc, rot=(0.0, 0.0, 0.0)):
    emp = bpy.data.objects.new(name, None)
    emp.empty_display_type = "PLAIN_AXES"
    emp.empty_display_size = 0.08
    emp.location = loc
    emp.rotation_euler = rot
    COL_SOCKETS.objects.link(emp)
    return emp


def add_rgba_mix(nt, blend_type="MIX", factor=0.5, col_a=(1, 1, 1, 1), col_b=(1, 1, 1, 1)):
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = blend_type
    mix.inputs[0].default_value = factor
    mix.inputs[6].default_value = col_a
    mix.inputs[7].default_value = col_b
    return mix, mix.inputs[0], mix.inputs[6], mix.inputs[7], mix.outputs[2]


def load_image_safe(path: Path, colorspace="sRGB"):
    if not path.exists():
        return None
    img = bpy.data.images.load(str(path), check_existing=True)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    return img


def find_tex(slug, map_key):
    tdir = TEX_CC0 / slug
    for ext in ("jpg", "png"):
        p = tdir / f"{slug}_{map_key}.{ext}"
        if p.exists():
            return p
    return None


def make_pbr_mat(name, tex_slug=None, tint=(1.0, 1.0, 1.0, 1.0), tint_fac=0.55,
                 roughness=0.55, metallic=0.0, specular=0.24, sheen=0.0,
                 scale=(1.0, 1.0, 1.0), normal_strength=0.35, uv_rot_z=0.0,
                 hsv_sat=0.42, hsv_val=0.76):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = tint
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if tex_slug:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = scale
        mp.inputs["Rotation"].default_value = (0.0, 0.0, uv_rot_z)
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])

        diff_p = find_tex(tex_slug, "Diffuse")
        if diff_p:
            img_node = nt.nodes.new("ShaderNodeTexImage")
            img_node.image = load_image_safe(diff_p, "sRGB")
            nt.links.new(mp.outputs["Vector"], img_node.inputs["Vector"])
            hsv = nt.nodes.new("ShaderNodeHueSaturation")
            hsv.inputs["Saturation"].default_value = hsv_sat
            hsv.inputs["Value"].default_value = hsv_val
            nt.links.new(img_node.outputs["Color"], hsv.inputs["Color"])
            _, _, sock_a, _, sock_res = add_rgba_mix(nt, "MULTIPLY", tint_fac, col_b=tint)
            nt.links.new(hsv.outputs["Color"], sock_a)
            nt.links.new(sock_res, bsdf.inputs["Base Color"])

        rough_p = find_tex(tex_slug, "Rough")
        if rough_p:
            r_node = nt.nodes.new("ShaderNodeTexImage")
            r_node.image = load_image_safe(rough_p, "Non-Color")
            nt.links.new(mp.outputs["Vector"], r_node.inputs["Vector"])
            m_add = nt.nodes.new("ShaderNodeMapRange")
            m_add.inputs["To Min"].default_value = max(0.18, roughness - 0.08)
            m_add.inputs["To Max"].default_value = min(0.98, roughness + 0.14)
            nt.links.new(r_node.outputs["Color"], m_add.inputs["Value"])
            nt.links.new(m_add.outputs["Result"], bsdf.inputs["Roughness"])

        nor_p = find_tex(tex_slug, "nor_gl")
        if nor_p:
            n_img = nt.nodes.new("ShaderNodeTexImage")
            n_img.image = load_image_safe(nor_p, "Non-Color")
            nt.links.new(mp.outputs["Vector"], n_img.inputs["Vector"])
            n_map = nt.nodes.new("ShaderNodeNormalMap")
            n_map.inputs["Strength"].default_value = normal_strength
            nt.links.new(n_img.outputs["Color"], n_map.inputs["Color"])
            nt.links.new(n_map.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_clear_amber_glass(name, center_trans_col, rim_glass_col, roughness=0.06,
                           emission_col=None, emission_str=0.0, trans_fac=0.58):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = rim_glass_col
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["IOR"].default_value = 1.50
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = 0.94
    if emission_col and emission_str > 0.0 and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = emission_col
        bsdf.inputs["Emission Strength"].default_value = emission_str

    tr_cam = nt.nodes.new("ShaderNodeBsdfTransparent")
    tr_cam.inputs["Color"].default_value = center_trans_col
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.32
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["To Min"].default_value = trans_fac
    mr.inputs["To Max"].default_value = 0.08
    nt.links.new(lw.outputs["Facing"], mr.inputs["Value"])

    ms_cam = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(mr.outputs["Result"], ms_cam.inputs["Fac"])
    nt.links.new(bsdf.outputs["BSDF"], ms_cam.inputs[1])
    nt.links.new(tr_cam.outputs["BSDF"], ms_cam.inputs[2])

    lp = nt.nodes.new("ShaderNodeLightPath")
    tr_sh = nt.nodes.new("ShaderNodeBsdfTransparent")
    tr_sh.inputs["Color"].default_value = center_trans_col
    ms_sh = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Shadow Ray"], ms_sh.inputs["Fac"])
    nt.links.new(ms_cam.outputs["Shader"], ms_sh.inputs[1])
    nt.links.new(tr_sh.outputs["BSDF"], ms_sh.inputs[2])

    nt.links.new(ms_sh.outputs["Shader"], out.inputs["Surface"])
    return mat


def make_frosted_vignette_shade(name, center_col, edge_col, max_strength=0.46, noise_scale=95.0, bump_str=0.32):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.65
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = 0.15

    tc = nt.nodes.new("ShaderNodeTexCoord")
    vsub = nt.nodes.new("ShaderNodeVectorMath")
    vsub.operation = "SUBTRACT"
    vsub.inputs[1].default_value = (0.5, 0.5, 0.48)
    nt.links.new(tc.outputs["Generated"], vsub.inputs[0])
    vlen = nt.nodes.new("ShaderNodeVectorMath")
    vlen.operation = "LENGTH"
    nt.links.new(vsub.outputs["Vector"], vlen.inputs[0])

    mr_col = nt.nodes.new("ShaderNodeMapRange")
    mr_col.inputs["From Min"].default_value = 0.08
    mr_col.inputs["From Max"].default_value = 0.56
    nt.links.new(vlen.outputs["Value"], mr_col.inputs["Value"])

    _, fac_in, _, _, col_out = add_rgba_mix(nt, "MIX", 0.5, col_a=center_col, col_b=edge_col)
    nt.links.new(mr_col.outputs["Result"], fac_in)

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = noise_scale
    noise.inputs["Detail"].default_value = 8.0
    noise.inputs["Roughness"].default_value = 0.65
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    _, _, gn_a, gn_b, gn_out = add_rgba_mix(nt, "MULTIPLY", 0.18, col_b=(0.82, 0.68, 0.48, 1.0))
    nt.links.new(col_out, gn_a)
    nt.links.new(noise.outputs["Color"], gn_b)
    nt.links.new(gn_out, bsdf.inputs["Base Color"])
    nt.links.new(gn_out, bsdf.inputs["Emission Color"])

    mr_str = nt.nodes.new("ShaderNodeMapRange")
    mr_str.inputs["From Min"].default_value = 0.05
    mr_str.inputs["From Max"].default_value = 0.58
    mr_str.inputs["To Min"].default_value = max_strength
    mr_str.inputs["To Max"].default_value = max_strength * 0.36
    nt.links.new(vlen.outputs["Value"], mr_str.inputs["Value"])
    nt.links.new(mr_str.outputs["Result"], bsdf.inputs["Emission Strength"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_str
    bump.inputs["Distance"].default_value = 0.005
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


MAT_GLASS_WIN = bpy.data.materials.new("Mat_WindowArchGlass")
wg_nt = MAT_GLASS_WIN.node_tree
wg_nt.nodes.clear()
wg_out = wg_nt.nodes.new("ShaderNodeOutputMaterial")
wg_tr = wg_nt.nodes.new("ShaderNodeBsdfTransparent")
wg_tr.inputs["Color"].default_value = (0.94, 0.96, 1.0, 1.0)
wg_nt.links.new(wg_tr.outputs["BSDF"], wg_out.inputs["Surface"])

MAT_WALL = make_pbr_mat("Mat_WallPlaster", "painted_plaster_wall", tint=(0.17, 0.148, 0.126, 1.0), tint_fac=0.88, roughness=0.92, specular=0.10, scale=(3.4, 3.4, 1.0), normal_strength=0.38, hsv_sat=0.45, hsv_val=0.82)
MAT_CEIL = make_pbr_mat("Mat_Ceiling", "painted_plaster_wall", tint=(0.22, 0.188, 0.155, 1.0), tint_fac=0.86, roughness=0.92, specular=0.10, scale=(3.2, 3.2, 1.0), normal_strength=0.25, hsv_sat=0.45, hsv_val=0.85)
MAT_FLOOR = make_pbr_mat("Mat_WalnutFloor", "wood_floor", tint=(0.18, 0.120, 0.075, 1.0), tint_fac=0.84, roughness=0.48, specular=0.26, scale=(2.8, 2.8, 1.0), normal_strength=0.40, hsv_sat=0.42, hsv_val=0.78)
MAT_WALNUT = make_pbr_mat("Mat_WalnutH", "dark_wood", tint=(0.35, 0.245, 0.160, 1.0), tint_fac=0.78, roughness=0.56, specular=0.20, scale=(1.2, 1.2, 1.0), normal_strength=0.32, hsv_sat=0.36, hsv_val=0.74)
MAT_WALNUT_V = make_pbr_mat("Mat_WalnutV", "dark_wood", tint=(0.35, 0.245, 0.160, 1.0), tint_fac=0.78, roughness=0.56, specular=0.20, scale=(1.2, 1.2, 1.0), normal_strength=0.32, uv_rot_z=math.radians(90), hsv_sat=0.36, hsv_val=0.74)
MAT_WALNUT_DARK = make_pbr_mat("Mat_WalnutDarkH", "dark_wood", tint=(0.25, 0.172, 0.112, 1.0), tint_fac=0.82, roughness=0.58, specular=0.18, scale=(1.2, 1.2, 1.0), normal_strength=0.32, hsv_sat=0.34, hsv_val=0.70)
MAT_WALNUT_DARK_V = make_pbr_mat("Mat_WalnutDarkV", "dark_wood", tint=(0.25, 0.172, 0.112, 1.0), tint_fac=0.82, roughness=0.58, specular=0.18, scale=(1.2, 1.2, 1.0), normal_strength=0.32, uv_rot_z=math.radians(90), hsv_sat=0.34, hsv_val=0.70)

MAT_RUG = bpy.data.materials.new("Mat_JuteRug")
rnt = MAT_RUG.node_tree
rbsdf = rnt.nodes["Principled BSDF"]
rbsdf.inputs["Roughness"].default_value = 0.95
if "Sheen Weight" in rbsdf.inputs:
    rbsdf.inputs["Sheen Weight"].default_value = 0.40
if "Specular IOR Level" in rbsdf.inputs:
    rbsdf.inputs["Specular IOR Level"].default_value = 0.10
rtc = rnt.nodes.new("ShaderNodeTexCoord")
rwave = rnt.nodes.new("ShaderNodeTexWave")
rwave.wave_type = "RINGS"
rwave.rings_direction = "Z"
rwave.inputs["Scale"].default_value = 28.0
rwave.inputs["Distortion"].default_value = 4.5
rwave.inputs["Detail"].default_value = 8.0
rnt.links.new(rtc.outputs["Object"], rwave.inputs["Vector"])
rnoise = rnt.nodes.new("ShaderNodeTexNoise")
rnoise.inputs["Scale"].default_value = 150.0
rnoise.inputs["Detail"].default_value = 6.0
rnt.links.new(rtc.outputs["Object"], rnoise.inputs["Vector"])
_, rfac_in, _, _, rcol_out = add_rgba_mix(rnt, "MIX", 0.5, col_a=(0.18, 0.122, 0.072, 1.0), col_b=(0.34, 0.245, 0.148, 1.0))
rnt.links.new(rwave.outputs["Fac"], rfac_in)
_, _, rtex_a, rtex_b, rtex_out = add_rgba_mix(rnt, "MULTIPLY", 0.28, col_b=(0.80, 0.70, 0.56, 1.0))
rnt.links.new(rcol_out, rtex_a)
rnt.links.new(rnoise.outputs["Color"], rtex_b)
rnt.links.new(rtex_out, rbsdf.inputs["Base Color"])
rbump = rnt.nodes.new("ShaderNodeBump")
rbump.inputs["Strength"].default_value = 0.52
rbump.inputs["Distance"].default_value = 0.015
rnt.links.new(rwave.outputs["Fac"], rbump.inputs["Height"])
rnt.links.new(rbump.outputs["Normal"], rbsdf.inputs["Normal"])

MAT_BRASS = make_pbr_mat("Mat_Brass", None, tint=(0.64, 0.45, 0.18, 1.0), roughness=0.30, metallic=0.90)
MAT_GOLD_ACCENT = make_pbr_mat("Mat_GoldAccent", None, tint=(0.76, 0.56, 0.22, 1.0), roughness=0.22, metallic=0.94)
MAT_AMBER_BOTTLE = make_clear_amber_glass("Mat_DarkroomAmberBottle", (0.56, 0.18, 0.02, 1.0), (0.32, 0.08, 0.008, 1.0), 0.06, (0.75, 0.24, 0.02, 1.0), 0.04, 0.45)
MAT_AMBER_JAR_GLASS = make_clear_amber_glass("Mat_AmberJarGlass", (0.94, 0.64, 0.08, 1.0), (0.68, 0.36, 0.02, 1.0), 0.04, (0.96, 0.58, 0.05, 1.0), 0.06, 0.72)
MAT_LAMP_AMBER_DOME = make_clear_amber_glass("Mat_LampAmberDome", (0.96, 0.64, 0.06, 1.0), (0.72, 0.38, 0.02, 1.0), 0.10, (1.0, 0.62, 0.05, 1.0), 0.26, 0.64)


def make_emissive_core(name, base_col, em_col, em_str, roughness=0.35):
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = base_col
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Emission Color"].default_value = em_col
    bsdf.inputs["Emission Strength"].default_value = em_str
    return mat


MAT_CANDLE_WAX = make_emissive_core("Mat_CandleWax", (0.98, 0.72, 0.20, 1.0), (1.0, 0.68, 0.10, 1.0), 0.68, 0.42)
MAT_CANDLE_FLAME = make_emissive_core("Mat_CandleFlame", (1.0, 0.88, 0.38, 1.0), (1.0, 0.82, 0.24, 1.0), 1.45, 0.15)
MAT_BULB_CORE = make_emissive_core("Mat_BulbCore", (1.0, 0.84, 0.32, 1.0), (1.0, 0.76, 0.18, 1.0), 0.95, 0.20)
MAT_TRANSOM = make_frosted_vignette_shade("Mat_FrostedTransom", (0.98, 0.64, 0.22, 1.0), (0.56, 0.24, 0.04, 1.0), 0.46, 110.0, 0.36)
MAT_SCONCE_GLOW = make_frosted_vignette_shade("Mat_SconceGlow", (1.0, 0.66, 0.24, 1.0), (0.62, 0.28, 0.06, 1.0), 0.54, 85.0, 0.28)
MAT_NIGHTLIGHT = make_frosted_vignette_shade("Mat_Nightlight", (1.0, 0.60, 0.18, 1.0), (0.64, 0.24, 0.04, 1.0), 0.60, 90.0, 0.25)
MAT_CERAMIC_MUG = make_pbr_mat("Mat_CeramicMug", "painted_plaster_wall", tint=(0.38, 0.31, 0.24, 1.0), tint_fac=0.86, roughness=0.54, specular=0.26, scale=(8.0, 8.0, 1.0), normal_strength=0.12)
MAT_COFFEE = make_pbr_mat("Mat_DarkCoffee", None, tint=(0.04, 0.020, 0.010, 1.0), roughness=0.08, specular=0.48)
MAT_PAPER = make_pbr_mat("Mat_WarmPaper", "painted_plaster_wall", tint=(0.66, 0.57, 0.44, 1.0), tint_fac=0.86, roughness=0.88, specular=0.08, scale=(6.0, 6.0, 1.0), normal_strength=0.08)
MAT_POLAROID_CARD = make_pbr_mat("Mat_PolaroidBorder", None, tint=(0.74, 0.67, 0.56, 1.0), roughness=0.78, specular=0.12)
MAT_LEATHER = make_pbr_mat("Mat_LeatherDiary", "dark_wood", tint=(0.24, 0.12, 0.07, 1.0), tint_fac=0.86, roughness=0.52, specular=0.24, scale=(3.0, 3.0, 1.0), normal_strength=0.20)
MAT_TWINE = make_pbr_mat("Mat_Twine", None, tint=(0.50, 0.38, 0.24, 1.0), roughness=0.94, specular=0.10)
MAT_OAT_BOX = make_pbr_mat("Mat_OatBox", "fabric_pattern_07", tint=(0.46, 0.39, 0.31, 1.0), tint_fac=0.84, roughness=0.92, specular=0.12, scale=(6.0, 6.0, 1.0))
MAT_DARK_BOX = make_pbr_mat("Mat_DarkBox", "fabric_pattern_07", tint=(0.18, 0.17, 0.16, 1.0), tint_fac=0.88, roughness=0.92, specular=0.12, scale=(6.0, 6.0, 1.0))


def make_box(name, size, loc, rot=(0, 0, 0), mat=None, col=COL_ARCH, bevel=0.005, segments=2):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, min(size) * 0.22),
                        segments=segments, affect="EDGES", clamp_overlap=True)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    obj.rotation_euler = rot
    uv_layer = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        n = poly.normal
        for loop_idx in poly.loop_indices:
            v = mesh.vertices[mesh.loops[loop_idx].vertex_index].co
            if abs(n.z) > 0.7:
                uv = (v.x, v.y)
            elif abs(n.x) > 0.7:
                uv = (v.y, v.z)
            else:
                uv = (v.x, v.z)
            uv_layer.data[loop_idx].uv = uv
    if mat:
        obj.data.materials.append(mat)
    for p in mesh.polygons:
        p.use_smooth = True
    return obj


def import_glb_exact(name, gltf_path: Path, target_loc, target_rot=(0, 0, 0),
                     target_max_dim=None, target_dims=None, col=COL_FURN,
                     roughness_add=0.0, override_mat=None):
    if not gltf_path.exists():
        print(f"MISSING_ASSET: {gltf_path}", flush=True)
        return None
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(gltf_path))
    imported = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in imported if o.type == "MESH"]
    if not meshes:
        return None
    parent = bpy.data.objects.new(name, None)
    col.objects.link(parent)
    for o in imported:
        link_obj(o, col)
        if o.parent is None:
            o.parent = parent
    bpy.context.view_layer.update()
    pts = [m.matrix_world @ Vector(c) for m in meshes for c in m.bound_box]
    min_v = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    max_v = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    dims = max_v - min_v
    center_xy = Vector(((min_v.x + max_v.x) * 0.5, (min_v.y + max_v.y) * 0.5, min_v.z))
    for o in imported:
        if o.parent == parent:
            o.location = o.location - center_xy
    if target_dims is not None:
        parent.scale = Vector((target_dims[0]/max(dims.x, 1e-4), target_dims[1]/max(dims.y, 1e-4), target_dims[2]/max(dims.z, 1e-4)))
    elif target_max_dim is not None:
        s = target_max_dim / max(dims.x, dims.y, dims.z, 1e-4)
        parent.scale = Vector((s, s, s))
    parent.rotation_euler = target_rot
    parent.location = target_loc
    for m in meshes:
        for p in m.data.polygons:
            p.use_smooth = True
        if override_mat is not None:
            m.data.materials.clear()
            m.data.materials.append(override_mat)
        elif roughness_add != 0.0:
            for mat in m.data.materials:
                if mat and mat.node_tree:
                    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
                    if bsdf and not bsdf.inputs["Roughness"].is_linked:
                        bsdf.inputs["Roughness"].default_value = min(0.98, max(0.08, bsdf.inputs["Roughness"].default_value + roughness_add))
    return parent


# ---------------------------------------------------------------------------
# 2. Room Architecture + Window Mullions
# ---------------------------------------------------------------------------
W, D, H = 4.60, 4.20, 2.95
WALL_T = 0.14

make_box("Floor_Walnut", (W + 0.1, D + 0.1, 0.08), (0, 0, -0.04), mat=MAT_FLOOR, col=COL_ARCH, bevel=0.0)
make_box("Wall_North_L", (1.30, WALL_T, H), (-1.65, D/2 + WALL_T/2, H/2), mat=MAT_WALL, col=COL_ARCH, bevel=0.003)
make_box("Wall_North_R", (2.00, WALL_T, H), (1.30, D/2 + WALL_T/2, H/2), mat=MAT_WALL, col=COL_ARCH, bevel=0.003)
make_box("Wall_North_Bot", (1.30, WALL_T, 0.90), (-0.35, D/2 + WALL_T/2, 0.45), mat=MAT_WALL, col=COL_ARCH, bevel=0.003)
make_box("Wall_North_Top", (1.30, WALL_T, H - 2.46), (-0.35, D/2 + WALL_T/2, 2.46 + (H - 2.46)/2), mat=MAT_WALL, col=COL_ARCH, bevel=0.003)
make_box("Wall_West", (WALL_T, D + WALL_T*2, H), (-W/2 - WALL_T/2, 0, H/2), mat=MAT_WALL, col=COL_ARCH, bevel=0.003)
make_box("Wall_East", (WALL_T, D + WALL_T*2, H), (W/2 + WALL_T/2, 0, H/2), mat=MAT_WALL, col=COL_ARCH, bevel=0.003)
WALL_SOUTH = make_box("Wall_South", (W + WALL_T*2, WALL_T, H), (0, -D/2 - WALL_T/2, H/2), mat=MAT_WALL, col=COL_ARCH, bevel=0.003)
CEILING = make_box("Ceiling_Slab", (W + WALL_T*2, D + WALL_T*2, 0.08), (0, 0, H + 0.04), mat=MAT_CEIL, col=COL_ARCH, bevel=0.0)

for bx in (-1.80, -0.60, 0.60, 1.80):
    make_box(f"CeilingBeam_{bx:.2f}", (0.15, D + 0.04, 0.18), (bx, 0, H - 0.09), mat=MAT_WALNUT, col=COL_ARCH, bevel=0.006)
make_box("Baseboard_North", (W, 0.025, 0.09), (0, D/2 - 0.012, 0.045), mat=MAT_WALNUT_DARK, col=COL_ARCH, bevel=0.002)
make_box("Baseboard_West", (0.025, D, 0.09), (-W/2 + 0.012, 0, 0.045), mat=MAT_WALNUT_DARK, col=COL_ARCH, bevel=0.002)
make_box("Baseboard_East", (0.025, D, 0.09), (W/2 - 0.012, 0, 0.045), mat=MAT_WALNUT_DARK, col=COL_ARCH, bevel=0.002)

WX, WY, WZ = -0.35, D/2 + 0.03, 1.68
WW, WH = 1.30, 1.56
make_box("WinFrame_Top", (WW + 0.08, 0.12, 0.06), (WX, WY, WZ + WH/2), mat=MAT_WALNUT, col=COL_ARCH, bevel=0.003)
make_box("WinFrame_BotSill", (WW + 0.18, 0.26, 0.042), (WX, WY - 0.08, WZ - WH/2 - 0.01), mat=MAT_WALNUT, col=COL_ARCH, bevel=0.004)
make_box("WinFrame_L", (0.06, 0.12, WH), (WX - WW/2, WY, WZ), mat=MAT_WALNUT_V, col=COL_ARCH, bevel=0.003)
make_box("WinFrame_R", (0.06, 0.12, WH), (WX + WW/2, WY, WZ), mat=MAT_WALNUT_V, col=COL_ARCH, bevel=0.003)
make_box("WinMullion_Center", (0.050, 0.07, WH - 0.06), (WX, WY, WZ), mat=MAT_WALNUT_V, col=COL_ARCH, bevel=0.002)
for mx in (WX - WW * 0.25, WX + WW * 0.25):
    make_box(f"WinMullion_V_{mx:.2f}", (0.024, 0.045, WH - 0.08), (mx, WY, WZ), mat=MAT_WALNUT_V, col=COL_ARCH, bevel=0.0015)
for mz in (WZ - WH * 0.17, WZ + WH * 0.17):
    make_box(f"WinMullion_H_{mz:.2f}", (WW - 0.06, 0.045, 0.024), (WX, WY, mz), mat=MAT_WALNUT, col=COL_ARCH, bevel=0.0015)
make_box("WinLatch_L", (0.010, 0.028, 0.065), (WX - 0.018, WY - 0.038, WZ - 0.05), mat=MAT_BRASS, col=COL_ARCH, bevel=0.002)
make_box("WinLatch_R", (0.010, 0.028, 0.065), (WX + 0.018, WY - 0.038, WZ - 0.05), mat=MAT_BRASS, col=COL_ARCH, bevel=0.002)
win_glass = make_box("WinGlass", (WW - 0.08, 0.006, WH - 0.08), (WX, WY + 0.015, WZ), mat=MAT_GLASS_WIN, col=COL_ARCH, bevel=0.0)
win_glass.visible_shadow = False


# ---------------------------------------------------------------------------
# 3. GATE A OVERHAUL #3: Dual-Layer Curved Cylindrical Panorama (f/2.2 DoF!)
# ---------------------------------------------------------------------------
def build_panorama_arc(name, center_xy, radius, height, center_z, span_deg=41.0, segs=28, mat=None):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    COL_ARCH.objects.link(obj)
    bm = bmesh.new()
    cx, cy = center_xy
    half_rad = math.radians(span_deg)
    z0, z1 = center_z - height * 0.5, center_z + height * 0.5
    cols_v = []
    for i in range(segs + 1):
        u = i / float(segs)
        theta = -half_rad + u * (2.0 * half_rad)
        # theta = 0 points along +Y; negative theta = -X (left), positive theta = +X (right)
        vx = cx + radius * math.sin(theta)
        vy = cy + radius * math.cos(theta)
        vb = bm.verts.new((vx, vy, z0))
        vt = bm.verts.new((vx, vy, z1))
        cols_v.append((vb, vt, u))
    uv_lay = bm.loops.layers.uv.new("UVMap")
    for i in range(segs):
        vb0, vt0, u0 = cols_v[i]
        vb1, vt1, u1 = cols_v[i + 1]
        f = bm.faces.new((vb0, vb1, vt1, vt0))
        f.loops[0][uv_lay].uv = (u0, 0.0)
        f.loops[1][uv_lay].uv = (u1, 0.0)
        f.loops[2][uv_lay].uv = (u1, 1.0)
        f.loops[3][uv_lay].uv = (u0, 1.0)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    if mat:
        obj.data.materials.append(mat)
    obj.visible_shadow = False
    return obj


PAN_CENTER = (WX, 0.70)
FOV_HALF_TAN = 40.0 / 48.0  # Matches 80mm sensor / 48mm lens from render_window_exterior_dof.py

# Far Layer: Optical-Bokeh Night Sky (apex at y = 0.70 + 4.20 = 4.90m -> 2.77m outside window)
MAT_SKY_BOKEH = bpy.data.materials.new("Mat_WindowSkyBokeh")
nt_sb = MAT_SKY_BOKEH.node_tree
nt_sb.nodes.clear()
sb_out = nt_sb.nodes.new("ShaderNodeOutputMaterial")
sb_em = nt_sb.nodes.new("ShaderNodeEmission")
sb_em.inputs["Strength"].default_value = 0.92
sb_img = nt_sb.nodes.new("ShaderNodeTexImage")
sb_img.image = load_image_safe(BAKED_AI / "tex_window_sky_bokeh.png", "sRGB")
sb_img.extension = "EXTEND"
nt_sb.links.new(sb_img.outputs["Color"], sb_em.inputs["Color"])
nt_sb.links.new(sb_em.outputs["Emission"], sb_out.inputs["Surface"])

R_SKY = 4.20
sky_arc = build_panorama_arc(
    "Outside_NightBackdrop", PAN_CENTER, R_SKY,
    height=2.0 * R_SKY * FOV_HALF_TAN, center_z=1.605, span_deg=41.5, segs=28, mat=MAT_SKY_BOKEH
)

# Near Layer: Nocturnal f/2.2 Soft-Focus Tree Canopy Alpha Arc (apex at y = 0.70 + 2.28 = 2.98m -> 0.85m outside window)
MAT_TREE_ARC = bpy.data.materials.new("Mat_WindowTreeCanopyArc")
nt_ta = MAT_TREE_ARC.node_tree
nt_ta.nodes.clear()
ta_out = nt_ta.nodes.new("ShaderNodeOutputMaterial")
ta_tr = nt_ta.nodes.new("ShaderNodeBsdfTransparent")
ta_tr.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
ta_em = nt_ta.nodes.new("ShaderNodeEmission")
ta_em.inputs["Strength"].default_value = 1.15
ta_img = nt_ta.nodes.new("ShaderNodeTexImage")
ta_img.image = load_image_safe(BAKED_AI / "tex_window_trees_dof_rgba.png", "sRGB")
ta_img.extension = "CLIP"
ta_mix = nt_ta.nodes.new("ShaderNodeMixShader")
nt_ta.links.new(ta_img.outputs["Alpha"], ta_mix.inputs["Fac"])
nt_ta.links.new(ta_tr.outputs["BSDF"], ta_mix.inputs[1])
nt_ta.links.new(ta_em.outputs["Emission"], ta_mix.inputs[2])
nt_ta.links.new(ta_img.outputs["Color"], ta_em.inputs["Color"])
nt_ta.links.new(ta_mix.outputs["Shader"], ta_out.inputs["Surface"])

R_TREE = 2.28
tree_arc = build_panorama_arc(
    "Outside_TreeCanopyArc", PAN_CENTER, R_TREE,
    height=2.0 * R_TREE * FOV_HALF_TAN, center_z=1.585, span_deg=41.5, segs=24, mat=MAT_TREE_ARC
)

# ---------------------------------------------------------------------------
# 4. East Door, Desk, Bookshelf, Sideboard, Nightstand, Sconce, Polaroids
# ---------------------------------------------------------------------------
DX, DY = W/2 - 0.02, 0.96
DW, DH = 0.86, 2.02
make_box("DoorFrame_L", (0.075, 0.065, 2.50), (DX - 0.005, DY - DW/2 - 0.030, 1.25), mat=MAT_WALNUT_DARK_V, col=COL_ARCH, bevel=0.005)
make_box("DoorFrame_R", (0.075, 0.065, 2.50), (DX - 0.005, DY + DW/2 + 0.030, 1.25), mat=MAT_WALNUT_DARK_V, col=COL_ARCH, bevel=0.005)
make_box("DoorFrame_Top", (0.075, DW + 0.14, 0.065), (DX - 0.005, DY, 2.49), mat=MAT_WALNUT_DARK, col=COL_ARCH, bevel=0.005)
make_box("DoorFrame_Mid", (0.070, DW + 0.04, 0.052), (DX - 0.002, DY, DH + 0.026), mat=MAT_WALNUT_DARK, col=COL_ARCH, bevel=0.004)
make_box("Door_RecessCore", (0.024, DW - 0.01, DH), (DX + 0.016, DY, DH/2), mat=MAT_WALNUT_DARK_V, col=COL_ARCH, bevel=0.002)
STILE_W = 0.115
make_box("Door_Stile_L", (0.042, STILE_W, DH), (DX - 0.002, DY - DW/2 + STILE_W/2, DH/2), mat=MAT_WALNUT_V, col=COL_ARCH, bevel=0.004)
make_box("Door_Stile_R", (0.042, STILE_W, DH), (DX - 0.002, DY + DW/2 - STILE_W/2, DH/2), mat=MAT_WALNUT_V, col=COL_ARCH, bevel=0.004)
make_box("Door_Rail_Top", (0.042, DW - STILE_W*2 + 0.01, 0.115), (DX - 0.002, DY, DH - 0.0575), mat=MAT_WALNUT, col=COL_ARCH, bevel=0.004)
make_box("Door_Rail_Mid", (0.042, DW - STILE_W*2 + 0.01, 0.145), (DX - 0.002, DY, 0.88), mat=MAT_WALNUT, col=COL_ARCH, bevel=0.004)
make_box("Door_Rail_Bot", (0.042, DW - STILE_W*2 + 0.01, 0.175), (DX - 0.002, DY, 0.0875), mat=MAT_WALNUT, col=COL_ARCH, bevel=0.004)
for p_name, z0, z1 in [("Upper", 0.9525, 1.905), ("Lower", 0.175, 0.8075)]:
    pz, ph, pw, mw = (z0 + z1) * 0.5, z1 - z0, DW - STILE_W * 2, 0.024
    make_box(f"DoorMold_{p_name}_L", (0.026, mw, ph), (DX - 0.001, DY - pw/2 + mw/2, pz), mat=MAT_WALNUT_DARK_V, col=COL_ARCH, bevel=0.005)
    make_box(f"DoorMold_{p_name}_R", (0.026, mw, ph), (DX - 0.001, DY + pw/2 - mw/2, pz), mat=MAT_WALNUT_DARK_V, col=COL_ARCH, bevel=0.005)
    make_box(f"DoorMold_{p_name}_T", (0.026, pw - mw*2, mw), (DX - 0.001, DY, z1 - mw/2), mat=MAT_WALNUT_DARK, col=COL_ARCH, bevel=0.005)
    make_box(f"DoorMold_{p_name}_B", (0.026, pw - mw*2, mw), (DX - 0.001, DY, z0 + mw/2), mat=MAT_WALNUT_DARK, col=COL_ARCH, bevel=0.005)
    make_box(f"DoorField_{p_name}", (0.022, pw - mw*2 - 0.048, ph - mw*2 - 0.048), (DX + 0.001, DY, pz), mat=MAT_WALNUT_V, col=COL_ARCH, bevel=0.009, segments=3)
make_box("Door_TransomGlow", (0.026, DW - 0.04, 0.39), (DX + 0.008, DY, 2.255), mat=MAT_TRANSOM, col=COL_ARCH, bevel=0.002)
bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.021, depth=0.010, location=(DX - 0.025, DY - DW/2 + 0.062, 0.95), rotation=(0, math.radians(90), 0))
rose = bpy.context.active_object
rose.data.materials.append(MAT_BRASS)
link_obj(rose, COL_ARCH)
make_box("Door_HandleStem", (0.045, 0.016, 0.016), (DX - 0.044, DY - DW/2 + 0.062, 0.95), mat=MAT_BRASS, col=COL_ARCH, bevel=0.004)
make_box("Door_HandleLever", (0.016, 0.115, 0.016), (DX - 0.060, DY - DW/2 + 0.108, 0.95), mat=MAT_BRASS, col=COL_ARCH, bevel=0.005)

DESK_X, DESK_Y, DESK_H = -0.32, 1.62, 0.76
DESK_W, DESK_D = 1.48, 0.74
make_box("Desk_Top", (DESK_W, DESK_D, 0.042), (DESK_X, DESK_Y, DESK_H - 0.021), mat=MAT_WALNUT, col=COL_FURN, bevel=0.005)
make_box("Desk_Apron", (DESK_W - 0.12, DESK_D - 0.10, 0.08), (DESK_X, DESK_Y, DESK_H - 0.08), mat=MAT_WALNUT_DARK, col=COL_FURN, bevel=0.003)
for ly in (DESK_Y - DESK_D/2 + 0.06, DESK_Y + DESK_D/2 - 0.06):
    make_box(f"Desk_LegL_{ly:.2f}", (0.055, 0.055, DESK_H - 0.04), (DESK_X - DESK_W/2 + 0.07, ly, (DESK_H - 0.04)/2), mat=MAT_WALNUT_DARK_V, col=COL_FURN, bevel=0.004)
PED_X = DESK_X + DESK_W/2 - 0.24
make_box("Desk_Pedestal", (0.42, DESK_D - 0.08, DESK_H - 0.04), (PED_X, DESK_Y, (DESK_H - 0.04)/2), mat=MAT_WALNUT_DARK_V, col=COL_FURN, bevel=0.004)
for dz in (0.24, 0.52):
    make_box(f"Desk_Drawer_{dz:.2f}", (0.36, 0.022, 0.22), (PED_X, DESK_Y - (DESK_D - 0.08)/2 - 0.01, dz), mat=MAT_WALNUT, col=COL_FURN, bevel=0.004)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.015, location=(PED_X, DESK_Y - (DESK_D - 0.08)/2 - 0.030, dz))
    k = bpy.context.active_object
    k.data.materials.append(MAT_WALNUT_DARK)
    link_obj(k, COL_FURN)

BS_X, BS_Y = 1.24, 1.88
BS_W, BS_D, BS_H = 0.92, 0.36, 2.12
make_box("Bookshelf_Back", (BS_W, 0.025, BS_H), (BS_X, BS_Y + BS_D/2 - 0.012, BS_H/2), mat=MAT_WALNUT_DARK_V, col=COL_FURN, bevel=0.002)
make_box("Bookshelf_SideL", (0.035, BS_D, BS_H), (BS_X - BS_W/2 + 0.017, BS_Y, BS_H/2), mat=MAT_WALNUT_V, col=COL_FURN, bevel=0.004)
make_box("Bookshelf_SideR", (0.035, BS_D, BS_H), (BS_X + BS_W/2 - 0.017, BS_Y, BS_H/2), mat=MAT_WALNUT_V, col=COL_FURN, bevel=0.004)
make_box("Bookshelf_Top", (BS_W + 0.04, BS_D + 0.03, 0.04), (BS_X, BS_Y, BS_H - 0.02), mat=MAT_WALNUT, col=COL_FURN, bevel=0.005)
for sz in (0.04, 0.68, 1.06, 1.44, 1.78):
    make_box(f"Bookshelf_Shelf_{sz:.2f}", (BS_W - 0.06, BS_D - 0.03, 0.028), (BS_X, BS_Y, sz), mat=MAT_WALNUT, col=COL_FURN, bevel=0.003)
for side in (-1, 1):
    make_box(f"Bookshelf_Door_{side}", (BS_W/2 - 0.05, 0.024, 0.60), (BS_X + side * (BS_W/4 - 0.01), BS_Y - BS_D/2 + 0.01, 0.36), mat=MAT_WALNUT_V, col=COL_FURN, bevel=0.004)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.014, location=(BS_X + side * 0.045, BS_Y - BS_D/2 - 0.018, 0.44))
    k = bpy.context.active_object
    k.data.materials.append(MAT_WALNUT_DARK)
    link_obj(k, COL_FURN)

# Populate books concisely on shelves (matching build_room_master.py)
def populate_books_quick():
    book_gltf = RAW_CC0 / "book_encyclopedia_set_01" / "book_encyclopedia_set_01_1k.gltf"
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(book_gltf))
    imp = [o for o in bpy.data.objects if o not in before]
    src_books = sorted([o for o in imp if o.type == "MESH"], key=lambda o: o.name)
    bpy.context.view_layer.update()
    palette = [(0.76, 0.30, 0.18), (0.54, 0.18, 0.18), (0.34, 0.44, 0.28), (0.80, 0.56, 0.20),
               (0.58, 0.34, 0.18), (0.78, 0.68, 0.52), (0.28, 0.36, 0.46), (0.36, 0.24, 0.16)]
    base_mat = src_books[0].data.materials[0]
    tinted_mats = []
    for idx, rgb in enumerate(palette):
        m_copy = base_mat.copy()
        nt = m_copy.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf and bsdf.inputs["Base Color"].is_linked:
            src_s = bsdf.inputs["Base Color"].links[0].from_socket
            hsv = nt.nodes.new("ShaderNodeHueSaturation")
            hsv.inputs["Saturation"].default_value = 0.28
            hsv.inputs["Value"].default_value = 1.45
            nt.links.new(src_s, hsv.inputs["Color"])
            _, _, sa, _, sres = add_rgba_mix(nt, "MULTIPLY", 0.85, col_b=(*rgb, 1.0))
            nt.links.new(hsv.outputs["Color"], sa)
            nt.links.new(sres, bsdf.inputs["Base Color"])
            bsdf.inputs["Roughness"].default_value = 0.62
        tinted_mats.append(m_copy)

    templates = []
    for src in src_books:
        mdata = src.data.copy()
        rot_m = src.matrix_world.to_3x3().to_4x4()
        bm = bmesh.new()
        bm.from_mesh(mdata)
        bmesh.ops.transform(bm, matrix=rot_m, verts=bm.verts)
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=__import__("mathutils").Matrix.Rotation(math.pi, 4, "Z"), verts=bm.verts)
        xs, ys, zs = [v.co.x for v in bm.verts], [v.co.y for v in bm.verts], [v.co.z for v in bm.verts]
        cx, cy, mz = (min(xs)+max(xs))*0.5, (min(ys)+max(ys))*0.5, min(zs)
        bmesh.ops.translate(bm, vec=(-cx, -cy, -mz), verts=bm.verts)
        bm.to_mesh(mdata)
        bm.free()
        templates.append((mdata, max(xs)-min(xs), max(ys)-min(ys), max(zs)-min(zs)))

    def place_b(b_idx, loc, scale_xyz=(1, 1, 1), rot_xyz=(0, 0, 0), p_idx=0, prefix="Book"):
        md = templates[b_idx % len(templates)][0].copy()
        md.materials.clear()
        md.materials.append(tinted_mats[p_idx % len(tinted_mats)])
        o = bpy.data.objects.new(f"{prefix}_{b_idx}_{p_idx}", md)
        o.scale, o.rotation_euler, o.location = scale_xyz, rot_xyz, loc
        COL_DECO.objects.link(o)
        return o

    def add_vc(start_x, shelf_z, specs, dir_sign=1):
        cx = start_x
        for k, (bi, ws, hs, yj, ld, pi) in enumerate(specs):
            lr = math.radians(ld)
            o = place_b(
                bi,
                (0.0, BS_Y - 0.05 + yj, shelf_z),
                (ws, 1.04, hs),
                (0.0, lr, math.radians((k % 3 - 1) * 1.5)),
                pi,
                prefix="BookV",
            )
            bpy.context.view_layer.update()
            pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
            min_x = min(p.x for p in pts)
            max_x = max(p.x for p in pts)
            min_z = min(p.z for p in pts)
            if dir_sign < 0:
                o.location.x = cx - max_x
                cx = cx - (max_x - min_x) - 0.006
            else:
                o.location.x = cx - min_x
                cx = cx + (max_x - min_x) + 0.006
            o.location.z = shelf_z + (shelf_z - min_z)

    def add_fs(cx, shelf_z, specs):
        cz = shelf_z
        for bi, ts, ls, yd, pi in specs:
            _, bw0, _, _ = templates[bi % len(templates)]
            th = bw0 * ts
            place_b(bi, (cx, BS_Y - 0.05, cz + th*0.5), (ts, 1.05, ls), (0, math.radians(90), math.radians(yd)), pi, prefix="BookFlat")
            cz += th + 0.001
        return cz

    # Bay 4 (Top open shelf z=1.794)
    add_vc(BS_X + 0.41, 1.794, [
        (0, 1.15, 1.08, 0.000, 0, 0),
        (2, 1.05, 0.82, -0.012, 0, 5),
        (4, 1.20, 1.02, 0.006, 0, 2),
        (1, 1.10, 1.12, -0.006, 0, 1),
        (6, 1.15, 0.76, 0.010, 0, 3),
        (3, 1.05, 0.96, -0.008, 0, 4),
        (7, 1.20, 1.05, 0.002, 0, 6),
        (5, 1.15, 0.88, -0.006, 10, 0),
        (8, 1.10, 0.94, 0.004, 15, 3),
    ], -1)
    # Bay 3 (Diary shelf z=1.454)
    add_vc(BS_X + 0.41, 1.454, [
        (9, 1.20, 1.08, -0.004, 0, 1),
        (10, 1.10, 0.80, 0.010, 0, 3),
        (11, 1.25, 1.02, -0.008, 0, 2),
        (12, 1.05, 0.75, 0.006, 0, 5),
        (13, 1.20, 1.06, -0.005, 0, 0),
        (14, 1.15, 0.92, 0.000, 11, 4),
    ], -1)
    top_b3 = add_fs(BS_X - 0.08, 1.454, [
        (0, 1.10, 0.86, 3.0, 7),
        (2, 1.15, 0.80, -4.0, 0),
        (4, 1.05, 0.74, 2.0, 5),
    ])
    # Bay 2 (MaMai niche z=1.074)
    add_vc(BS_X - 0.41, 1.074, [
        (15, 1.20, 1.12, 0.000, 0, 2),
        (16, 1.10, 0.86, -0.010, 0, 0),
        (17, 1.25, 1.04, 0.006, 0, 3),
        (18, 1.05, 0.78, -0.006, 0, 1),
        (19, 1.20, 0.98, 0.004, 0, 5),
        (1, 1.15, 0.92, -0.010, -13, 4),
    ], 1)
    top_mm = add_fs(BS_X + 0.19, 1.074, [
        (0, 1.05, 0.90, 2.0, 4),
        (3, 1.10, 0.84, -4.0, 5),
    ])
    # Bay 1 (Lower open shelf z=0.694)
    add_vc(BS_X - 0.41, 0.694, [
        (1, 1.25, 1.10, 0.000, 0, 4),
        (4, 1.10, 0.84, -0.008, 0, 0),
        (6, 1.20, 1.04, 0.005, 0, 6),
        (8, 1.05, 0.78, -0.006, 0, 2),
        (10, 1.20, 0.96, -0.012, -13, 3),
    ], 1)
    add_fs(BS_X + 0.01, 0.694, [
        (0, 1.15, 0.86, -2.0, 1),
        (1, 1.10, 0.80, 4.0, 5),
        (3, 1.05, 0.74, -3.0, 2),
    ])
    add_vc(BS_X + 0.41, 0.694, [
        (3, 1.20, 1.08, 0.000, 0, 7),
        (5, 1.10, 0.86, -0.006, 0, 3),
        (7, 1.20, 1.00, 0.004, 0, 0),
        (9, 1.10, 0.90, -0.004, 11, 2),
    ], -1)
    for o in imp:
        bpy.data.objects.remove(o, do_unlink=True)
    return top_b3, top_mm


TOP_STACK_B3, TOP_STACK_MAIMAI = populate_books_quick()
import_glb_exact(
    "LIB05_AlarmClock", RAW_CC0 / "alarm_clock_01" / "alarm_clock_01_1k.gltf",
    target_loc=(BS_X - 0.08, BS_Y - 0.06, TOP_STACK_B3), target_rot=(0, 0, math.radians(-16)),
    target_max_dim=0.095, col=COL_DECO
)
make_box("Bookshelf_LinenBox", (0.30, 0.24, 0.11), (BS_X + 0.20, BS_Y, BS_H + 0.055), mat=MAT_OAT_BOX, col=COL_DECO, bevel=0.005)
make_box("Bookshelf_LinenBoxLid", (0.315, 0.255, 0.032), (BS_X + 0.20, BS_Y, BS_H + 0.105), mat=MAT_OAT_BOX, col=COL_DECO, bevel=0.004)
make_box("Shelf_DiaryBook", (0.042, 0.20, 0.245), (BS_X - 0.31, BS_Y - 0.06, 1.454 + 0.122), rot=(0, math.radians(-8), math.radians(6)), mat=MAT_LEATHER, col=COL_HERO, bevel=0.004)

SB_X, SB_Y = -2.02, 0.28
SB_W, SB_D, SB_H = 0.48, 1.46, 0.74
make_box("Sideboard_Body", (SB_W, SB_D, SB_H - 0.10), (SB_X, SB_Y, 0.10 + (SB_H - 0.10)/2), mat=MAT_WALNUT_DARK, col=COL_FURN, bevel=0.004)
make_box("Sideboard_Top", (SB_W + 0.04, SB_D + 0.04, 0.035), (SB_X, SB_Y, SB_H - 0.017), mat=MAT_WALNUT, col=COL_FURN, bevel=0.005)
for ly in (SB_Y - SB_D/2 + 0.06, SB_Y + SB_D/2 - 0.06):
    for lx in (SB_X - SB_W/2 + 0.06, SB_X + SB_W/2 - 0.06):
        make_box(f"SB_Leg_{lx:.2f}_{ly:.2f}", (0.04, 0.04, 0.12), (lx, ly, 0.06), mat=MAT_WALNUT_DARK_V, col=COL_FURN, bevel=0.003)
make_box("Darkroom_PhotoBox1", (0.24, 0.30, 0.10), (SB_X + 0.02, SB_Y - 0.48, SB_H + 0.05), rot=(0, 0, math.radians(4)), mat=MAT_DARK_BOX, col=COL_DECO, bevel=0.004)
make_box("Darkroom_PhotoBox2", (0.18, 0.22, 0.06), (SB_X + 0.01, SB_Y - 0.46, SB_H + 0.13), rot=(0, 0, math.radians(-8)), mat=MAT_OAT_BOX, col=COL_DECO, bevel=0.003)
bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.046, depth=0.020, location=(SB_X + 0.04, SB_Y + 0.56, SB_H + 0.010))
nl_base = bpy.context.active_object
nl_base.data.materials.append(MAT_WALNUT_DARK)
link_obj(nl_base, COL_DECO)
bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.042, depth=0.098, location=(SB_X + 0.04, SB_Y + 0.56, SB_H + 0.068))
nl = bpy.context.active_object
nl.data.materials.append(MAT_NIGHTLIGHT)
link_obj(nl, COL_DECO)

NS_X, NS_Y = W/2 - 0.24, 0.22
make_box("Nightstand_Body", (0.40, 0.38, 0.48), (NS_X, NS_Y, 0.24), mat=MAT_WALNUT_DARK_V, col=COL_FURN, bevel=0.004)
make_box("Nightstand_Top", (0.44, 0.42, 0.03), (NS_X, NS_Y, 0.495), mat=MAT_WALNUT, col=COL_FURN, bevel=0.005)
make_box("Nightstand_Drawer", (0.02, 0.30, 0.16), (NS_X - 0.20, NS_Y, 0.36), mat=MAT_WALNUT, col=COL_FURN, bevel=0.004)
make_box("Nightstand_Book", (0.16, 0.22, 0.03), (NS_X - 0.02, NS_Y, 0.525), rot=(0, 0, math.radians(12)), mat=MAT_LEATHER, col=COL_DECO, bevel=0.003)

bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.046, depth=0.014, location=(W/2 - 0.007, NS_Y, 1.40), rotation=(0, math.radians(90), 0))
sc_plate = bpy.context.active_object
sc_plate.data.materials.append(MAT_BRASS)
link_obj(sc_plate, COL_DECO)
make_box("Sconce_ArmH", (0.10, 0.012, 0.012), (W/2 - 0.055, NS_Y, 1.40), mat=MAT_BRASS, col=COL_DECO, bevel=0.004)
make_box("Sconce_ArmV", (0.012, 0.012, 0.08), (W/2 - 0.10, NS_Y, 1.435), mat=MAT_BRASS, col=COL_DECO, bevel=0.004)
bpy.ops.mesh.primitive_cone_add(vertices=28, radius1=0.068, radius2=0.050, depth=0.14, location=(W/2 - 0.10, NS_Y, 1.52))
sc = bpy.context.active_object
sc.data.materials.append(MAT_SCONCE_GLOW)
link_obj(sc, COL_DECO)

polaroid_imgs = [
    ROOT / "references" / "ref-01-floorplan-overview-v2.jpg",
    ROOT / "references" / "ref-02-portrait-desk-window.jpg",
    ROOT / "references" / "ref-03-portrait-sofa-cat-darkroom.jpg",
    ROOT / "references" / "ref-04-portrait-bookshelf-door-bed.jpg",
]
clip_idx = 1
for row, (z_top, sag) in enumerate([(1.96, 0.12), (1.64, 0.13), (1.32, 0.11)]):
    c_data = bpy.data.curves.new(f"TwineRow_{row}", "CURVE")
    c_data.dimensions = "3D"
    c_data.bevel_depth = 0.0032
    spline = c_data.splines.new("POLY")
    spline.points.add(17)
    y0, y1 = -0.52, 0.92
    for i in range(18):
        t = i / 17.0
        spline.points[i].co = (-W/2 + 0.026, y0 + (y1 - y0)*t, z_top - sag*4.0*t*(1.0 - t), 1.0)
    c_obj = bpy.data.objects.new(f"TwineRow_{row}", c_data)
    c_obj.data.materials.append(MAT_TWINE)
    COL_ARCH.objects.link(c_obj)
    for j, t in enumerate([0.14, 0.37, 0.61, 0.84]):
        if row == 1 and j == 3:
            continue
        yy = y0 + (y1 - y0)*t
        zz = z_top - sag*4.0*t*(1.0 - t)
        make_box(f"WoodClip_{clip_idx:02d}", (0.014, 0.012, 0.048), (-W/2 + 0.036, yy, zz + 0.008), mat=MAT_WALNUT, col=COL_DECO, bevel=0.002)
        tilt = math.radians([-7.0, 5.0, -4.5, 8.0, 6.5, -8.5, 4.0, -6.0, 7.5, -5.0, 6.0][clip_idx - 1])
        make_box(f"PolaroidCard_{clip_idx:02d}", (0.005, 0.138, 0.168), (-W/2 + 0.031, yy, zz - 0.088), rot=(tilt, 0, 0), mat=MAT_POLAROID_CARD, col=COL_DECO, bevel=0.001)
        p_mat = bpy.data.materials.new(f"Mat_PolaroidImg_{clip_idx:02d}")
        pnt = p_mat.node_tree
        bsdf = pnt.nodes["Principled BSDF"]
        p_img_path = polaroid_imgs[(clip_idx - 1) % len(polaroid_imgs)]
        if p_img_path.exists():
            t_node = pnt.nodes.new("ShaderNodeTexImage")
            t_node.image = load_image_safe(p_img_path, "sRGB")
            hsv_p = pnt.nodes.new("ShaderNodeHueSaturation")
            hsv_p.inputs["Saturation"].default_value = 0.88
            hsv_p.inputs["Value"].default_value = 1.65
            pnt.links.new(t_node.outputs["Color"], hsv_p.inputs["Color"])
            pnt.links.new(hsv_p.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.36
        make_box(f"PolaroidPhoto_{clip_idx:02d}", (0.003, 0.114, 0.118), (-W/2 + 0.036, yy, zz - 0.074), rot=(tilt, 0, 0), mat=p_mat, col=COL_DECO, bevel=0.0)
        clip_idx += 1

# ---------------------------------------------------------------------------
# 5. GATE A OVERHAUL #1 & #2: UV-Kept Fabric Sofa, Cat Contact AO, Layered Bed + Lumbar Pillow
# ---------------------------------------------------------------------------
sofa_obj = import_glb_exact(
    "LIB01_FabricSofaBlanket", BAKED_AI / "sofa_cloth_uv_kept.glb",
    target_loc=(-1.18, -0.44, 0.0), target_rot=(0, 0, math.radians(72)),
    target_max_dim=1.68, col=COL_FURN
)
bpy.context.view_layer.update()
sofa_mesh = next(c for c in sofa_obj.children if c.type == "MESH")

def raycast_obj_z(mesh_obj, x, y, fallback):
    inv = mesh_obj.matrix_world.inverted()
    hit, loc_l, _, _ = mesh_obj.ray_cast(inv @ Vector((x, y, 2.0)), (inv.to_3x3() @ Vector((0, 0, -1))).normalized())
    if hit:
        return (mesh_obj.matrix_world @ loc_l).z
    return fallback

cat_x, cat_y = -1.06, -0.66
cat_z = raycast_obj_z(sofa_mesh, cat_x, cat_y, 0.365)
print(f"RAYCAST_SOFA_CAT_Z at ({cat_x}, {cat_y}) = {cat_z:.4f}", flush=True)

import_glb_exact(
    "Hero_AI01_SleepingCat", RAW_AI / "ai01_sleeping_cat_real.glb",
    target_loc=(cat_x, cat_y, cat_z + 0.001), target_rot=(0, 0, math.radians(52)),
    target_max_dim=0.42, col=COL_HERO, roughness_add=0.18
)

# Subtle soft radial contact shadow decal beneath cat on sofa seat
mat_cat_shadow = bpy.data.materials.new("Mat_CatContactDecal")
nt_cs = mat_cat_shadow.node_tree
nt_cs.nodes.clear()
cs_out = nt_cs.nodes.new("ShaderNodeOutputMaterial")
cs_tr = nt_cs.nodes.new("ShaderNodeBsdfTransparent")
cs_tr.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
cs_dk = nt_cs.nodes.new("ShaderNodeBsdfDiffuse")
cs_dk.inputs["Color"].default_value = (0.04, 0.025, 0.015, 1.0)
cs_tc = nt_cs.nodes.new("ShaderNodeTexCoord")
cs_grad = nt_cs.nodes.new("ShaderNodeTexGradient")
cs_grad.gradient_type = "QUADRATIC_SPHERE"
cs_mp = nt_cs.nodes.new("ShaderNodeMapping")
cs_mp.inputs["Location"].default_value = (-1.0, -1.0, 0.0)
cs_mp.inputs["Scale"].default_value = (2.0, 2.0, 1.0)
nt_cs.links.new(cs_tc.outputs["UV"], cs_mp.inputs["Vector"])
nt_cs.links.new(cs_mp.outputs["Vector"], cs_grad.inputs["Vector"])
cs_mul = nt_cs.nodes.new("ShaderNodeMath")
cs_mul.operation = "MULTIPLY"
cs_mul.inputs[1].default_value = 0.52
nt_cs.links.new(cs_grad.outputs["Fac"], cs_mul.inputs[0])
cs_mix = nt_cs.nodes.new("ShaderNodeMixShader")
nt_cs.links.new(cs_mul.outputs["Value"], cs_mix.inputs["Fac"])
nt_cs.links.new(cs_tr.outputs["BSDF"], cs_mix.inputs[1])
nt_cs.links.new(cs_dk.outputs["BSDF"], cs_mix.inputs[2])
nt_cs.links.new(cs_mix.outputs["Shader"], cs_out.inputs["Surface"])

bpy.ops.mesh.primitive_plane_add(size=1.0, location=(cat_x, cat_y, cat_z + 0.002), rotation=(0, 0, math.radians(52)))
cat_decal = bpy.context.active_object
cat_decal.name = "Hero_AI01_CatContactShadow"
cat_decal.scale = (0.36, 0.28, 1.0)
cat_decal.visible_shadow = False
cat_decal.data.materials.append(mat_cat_shadow)
link_obj(cat_decal, COL_HERO)

# UV-Kept Layered Bed + Terracotta Lumbar Pillow
bed_obj = import_glb_exact(
    "LIB02_LayeredBed", BAKED_AI / "bed_layered_uv_kept.glb",
    target_loc=(1.34, -0.86, 0.0), target_rot=(0, 0, -math.pi / 2),
    target_max_dim=2.04, col=COL_FURN
)
bpy.context.view_layer.update()
bed_mesh = next(c for c in bed_obj.children if c.type == "MESH")

# Probe bed geometry across both main sleeping pillows, filtering out duvet folds (<1.75) and headboard (>2.15)!
mattress_z = raycast_obj_z(bed_mesh, 1.56, -0.86, 0.48)
inv_b = bed_mesh.matrix_world.inverted()
pillow_xs = []
for py_probe in (-0.86 - 0.34, -0.86 - 0.22, -0.86 + 0.22, -0.86 + 0.34):
    hit_p, loc_p, _, _ = bed_mesh.ray_cast(
        inv_b @ Vector((1.20, py_probe, mattress_z + 0.08)),
        (inv_b.to_3x3() @ Vector((1.0, 0.0, 0.0))).normalized(),
    )
    if hit_p:
        pillow_xs.append((bed_mesh.matrix_world @ loc_p).x)
valid_pillow_xs = [x for x in pillow_xs if 1.75 < x < 2.15]
pillow_front_x = min(valid_pillow_xs) if valid_pillow_xs else 1.93
print(f"RAYCAST_BED_MATTRESS_Z={mattress_z:.4f} PILLOW_FRONT_X={pillow_front_x:.4f} valid={valid_pillow_xs} raw={pillow_xs}", flush=True)

lumbar_obj = import_glb_exact(
    "LIB02_TerracottaLumbarPillow", BAKED_AI / "bed_terracotta_lumbar_pillow.glb",
    target_loc=(pillow_front_x - 0.045, -0.86, mattress_z),
    target_rot=(0.0, math.radians(-28.0), math.pi),
    col=COL_FURN,
)
bpy.context.view_layer.update()
lumbar_mesh = next(c for c in lumbar_obj.children if c.type == "MESH")
l_pts = [lumbar_mesh.matrix_world @ Vector(c) for c in lumbar_mesh.bound_box]
l_max_x = max(p.x for p in l_pts)
if l_max_x > pillow_front_x + 0.055:
    lumbar_obj.location.x -= (l_max_x - (pillow_front_x + 0.055))
    bpy.context.view_layer.update()
lx, ly = lumbar_obj.location.x, lumbar_obj.location.y
min_surf_z = min(
    raycast_obj_z(bed_mesh, px, ly, mattress_z)
    for px in (lx, lx - 0.05, lx + 0.05)
)
l_pts2 = [lumbar_mesh.matrix_world @ Vector(c) for c in lumbar_mesh.bound_box]
l_min_z = min(p.z for p in l_pts2)
lumbar_obj.location.z += (min_surf_z - 0.015 - l_min_z)
print(f"LUMBAR_PLACED at {tuple(round(v, 4) for v in lumbar_obj.location)} min_surf_z={min_surf_z:.4f}", flush=True)

# ---------------------------------------------------------------------------
# 6. Desk Hero Props, Coffee Table, Sideboard Props & Plants
# ---------------------------------------------------------------------------
lamp_obj = import_glb_exact(
    "Hero_AI02_GooseneckLamp", RAW_AI / "ai02_gooseneck_lamp.glb",
    target_loc=(DESK_X + 0.44, DESK_Y + 0.04, DESK_H), target_rot=(0, 0, math.radians(-78)),
    target_max_dim=0.48, col=COL_HERO, roughness_add=0.08
)
bpy.context.view_layer.update()
lamp_inv = lamp_obj.matrix_world.inverted()
for m in lamp_obj.children:
    if m.type == "MESH":
        dome_slot = len(m.data.materials)
        m.data.materials.append(MAT_LAMP_AMBER_DOME)
        rel_mat = lamp_inv @ m.matrix_world
        for poly in m.data.polygons:
            lp = rel_mat @ poly.center
            if 0.535 <= lp.z <= 0.835 and lp.y < 0.12:
                poly.material_index = dome_slot

bulb_world = lamp_obj.matrix_world @ Vector((0.0, -0.208, 0.665))
bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=14, radius=0.036, location=tuple(bulb_world))
bulb_core = bpy.context.active_object
bulb_core.data.materials.append(MAT_BULB_CORE)
link_obj(bulb_core, COL_HERO)
add_socket("Socket_Lamp_Bulb", (bulb_world.x, bulb_world.y, bulb_world.z - 0.03))

import_glb_exact("Hero_AI03_VinylPlayer", RAW_AI / "ai03_vinyl_player.glb", (WX - 0.38, WY - 0.07, WZ - WH/2 + 0.012), (0, 0, math.radians(10)), 0.34, col=COL_HERO)
import_glb_exact("Hero_AI04_MaMai", RAW_AI / "ai04_maimai.glb", (BS_X + 0.19, BS_Y - 0.04, TOP_STACK_MAIMAI), (0, 0, math.radians(-28)), 0.20, col=COL_HERO, roughness_add=0.10)
import_glb_exact("Hero_AI05_FilmCanister", RAW_AI / "ai05_film_canister.glb", (DESK_X - 0.48, DESK_Y - 0.04, DESK_H), (0, 0, math.radians(18)), 0.11, col=COL_HERO)


def verify_bookshelf_no_clipping():
    bpy.context.view_layer.update()
    bays = [
        ("Bay1", 0.694, 1.046),
        ("Bay2", 1.074, 1.426),
        ("Bay3", 1.454, 1.766),
        ("Bay4", 1.794, 2.080),
    ]
    x_min_lim = BS_X - BS_W * 0.5 + 0.035
    x_max_lim = BS_X + BS_W * 0.5 - 0.035
    y_max_lim = BS_Y + BS_D * 0.5 - 0.025
    y_min_lim = BS_Y - BS_D * 0.5 - 0.020

    def _world_aabb(obj):
        if obj.type == "MESH":
            pts = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
        else:
            pts = [
                ch.matrix_world @ Vector(c)
                for ch in obj.children_recursive
                if ch.type == "MESH"
                for c in ch.bound_box
            ]
        return (
            min(p.x for p in pts), max(p.x for p in pts),
            min(p.y for p in pts), max(p.y for p in pts),
            min(p.z for p in pts), max(p.z for p in pts),
        )

    items = []
    for o in bpy.data.objects:
        if o.name.startswith("BookV_") or o.name.startswith("BookFlat_") or o.name in ("Shelf_DiaryBook", "LIB05_AlarmClock", "Hero_AI04_MaMai"):
            if o.parent is not None and o.parent.name in ("LIB05_AlarmClock", "Hero_AI04_MaMai"):
                continue
            bx0, bx1, by0, by1, bz0, bz1 = _world_aabb(o)
            bay_name = next((bn for bn, z0, z1 in bays if z0 - 0.03 <= bz0 <= z1), "Unknown")
            items.append((o.name, bay_name, (bx0, bx1, by0, by1, bz0, bz1)))

    violations = []
    for name, bn, (x0, x1, y0, y1, z0, z1) in items:
        if x0 < x_min_lim - 0.003 or x1 > x_max_lim + 0.003:
            violations.append(f"X_BOUND {name} ({bn}): [{x0:.3f},{x1:.3f}] vs [{x_min_lim:.3f},{x_max_lim:.3f}]")
        if y1 > y_max_lim + 0.003 or y0 < y_min_lim - 0.003:
            violations.append(f"Y_BOUND {name} ({bn}): [{y0:.3f},{y1:.3f}] vs [{y_min_lim:.3f},{y_max_lim:.3f}]")
        for b_n, bz0, bz1 in bays:
            if bn == b_n and (z0 < bz0 - 0.003 or z1 > bz1 + 0.003):
                violations.append(f"Z_BOUND {name} ({bn}): [{z0:.3f},{z1:.3f}] vs [{bz0:.3f},{bz1:.3f}]")

    overlaps = []
    for i in range(len(items)):
        n1, b1, a1 = items[i]
        for j in range(i + 1, len(items)):
            n2, b2, a2 = items[j]
            if b1 != b2:
                continue
            dx = min(a1[1], a2[1]) - max(a1[0], a2[0])
            dy = min(a1[3], a2[3]) - max(a1[2], a2[2])
            dz = min(a1[5], a2[5]) - max(a1[4], a2[4])
            if min(dx, dy, dz) > 0.003:
                cx1, cx2 = 0.5 * (a1[0] + a1[1]), 0.5 * (a2[0] + a2[1])
                if n1.startswith("BookFlat_") and n2.startswith("BookFlat_") and abs(cx1 - cx2) < 0.05:
                    continue
                if {n1, n2} == {"LIB05_AlarmClock"} | ({n1, n2} - {"LIB05_AlarmClock"}) and (
                    (n1 == "LIB05_AlarmClock" and n2.startswith("BookFlat_") and a1[4] >= a2[5] - 0.004)
                    or (n2 == "LIB05_AlarmClock" and n1.startswith("BookFlat_") and a2[4] >= a1[5] - 0.004)
                ):
                    continue
                if {n1, n2} == {"Hero_AI04_MaMai"} | ({n1, n2} - {"Hero_AI04_MaMai"}) and (
                    (n1 == "Hero_AI04_MaMai" and n2.startswith("BookFlat_") and a1[4] >= a2[5] - 0.004)
                    or (n2 == "Hero_AI04_MaMai" and n1.startswith("BookFlat_") and a2[4] >= a1[5] - 0.004)
                ):
                    continue
                overlaps.append(f"OVERLAP {n1} vs {n2} ({b1}): dx={dx:.4f}, dy={dy:.4f}, dz={dz:.4f}")

    if not violations and not overlaps:
        print(f"BOOKSHELF_CLIP_CHECK: PASS (0 overlaps, 0 bound violations across {len(items)} items)", flush=True)
    else:
        print(f"BOOKSHELF_CLIP_CHECK: FAIL ({len(overlaps)} overlaps, {len(violations)} bound violations)", flush=True)
        for msg in violations + overlaps:
            print("  " + msg, flush=True)


verify_bookshelf_no_clipping()

# Open diary
diary_parent = bpy.data.objects.new("Hero_AI06_OpenDiary", None)
diary_parent.location = (DESK_X - 0.04, DESK_Y - 0.06, DESK_H)
diary_parent.rotation_euler = (0, 0, math.radians(10))
COL_HERO.objects.link(diary_parent)
cov = make_box("Diary_Cover", (0.42, 0.29, 0.012), (0, 0, 0.006), mat=MAT_LEATHER, col=COL_HERO, bevel=0.004)
cov.parent = diary_parent
for side in (-1, 1):
    pg = make_box(f"Diary_Page_{side}", (0.195, 0.27, 0.018), (side * 0.10, 0, 0.018), rot=(0, math.radians(-side * 4.0), 0), mat=MAT_PAPER, col=COL_HERO, bevel=0.004)
    pg.parent = diary_parent

bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.72, depth=0.014, location=(-0.36, -0.78, 0.007))
rug = bpy.context.active_object
rug.data.materials.append(MAT_RUG)
link_obj(rug, COL_FURN)

import_glb_exact("LIB03_CoffeeTable", RAW_CC0 / "coffee_table_round_01" / "coffee_table_round_01_1k.gltf", (-0.36, -0.78, 0.014), (0, 0, 0), target_dims=(0.54, 0.54, 0.44), col=COL_FURN, override_mat=MAT_WALNUT)

MUG_X, MUG_Y, TABLE_TOP_Z = -0.46, -0.72, 0.454
mug_mesh = bpy.data.meshes.new("LIB03_CeramicMugMesh")
mug = bpy.data.objects.new("LIB03_CeramicMug", mug_mesh)
COL_DECO.objects.link(mug)
bm_m = bmesh.new()
bmesh.ops.create_cone(bm_m, cap_ends=True, cap_tris=False, segments=32, radius1=0.039, radius2=0.042, depth=0.090)
bmesh.ops.delete(bm_m, geom=[f for f in bm_m.faces if f.normal.z > 0.8], context="FACES")
bm_m.to_mesh(mug_mesh)
bm_m.free()
mug.location = (MUG_X, MUG_Y, TABLE_TOP_Z + 0.045)
sol_m = mug.modifiers.new("Solidify", "SOLIDIFY")
sol_m.thickness = 0.005
sol_m.offset = -1.0
mug.data.materials.append(MAT_CERAMIC_MUG)
for p in mug.data.polygons:
    p.use_smooth = True
bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.036, depth=0.004, location=(MUG_X, MUG_Y, TABLE_TOP_Z + 0.078))
cof = bpy.context.active_object
cof.data.materials.append(MAT_COFFEE)
link_obj(cof, COL_DECO)

JAR_X, JAR_Y = -0.26, -0.80
jar_mesh = bpy.data.meshes.new("LIB03_AmberCapsuleJarMesh")
jar = bpy.data.objects.new("LIB03_AmberCapsuleJar", jar_mesh)
COL_DECO.objects.link(jar)
bm_j = bmesh.new()
bmesh.ops.create_cone(bm_j, cap_ends=True, cap_tris=False, segments=36, radius1=0.047, radius2=0.049, depth=0.106)
bmesh.ops.delete(bm_j, geom=[f for f in bm_j.faces if f.normal.z > 0.8], context="FACES")
bm_j.to_mesh(jar_mesh)
bm_j.free()
jar.location = (JAR_X, JAR_Y, TABLE_TOP_Z + 0.053)
sol_j = jar.modifiers.new("Solidify", "SOLIDIFY")
sol_j.thickness = 0.0045
sol_j.offset = -1.0
jar.data.materials.append(MAT_AMBER_JAR_GLASS)
for p in jar.data.polygons:
    p.use_smooth = True
bpy.ops.mesh.primitive_torus_add(major_radius=0.045, minor_radius=0.0042, location=(JAR_X, JAR_Y, TABLE_TOP_Z + 0.106))
jar_lip = bpy.context.active_object
jar_lip.data.materials.append(MAT_AMBER_JAR_GLASS)
link_obj(jar_lip, COL_DECO)
bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.024, depth=0.046, location=(JAR_X, JAR_Y, TABLE_TOP_Z + 0.029))
cwax = bpy.context.active_object
cwax.data.materials.append(MAT_CANDLE_WAX)
link_obj(cwax, COL_DECO)
bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.0085, location=(JAR_X, JAR_Y, TABLE_TOP_Z + 0.062))
cfl = bpy.context.active_object
cfl.scale = (0.80, 0.80, 1.75)
cfl.data.materials.append(MAT_CANDLE_FLAME)
link_obj(cfl, COL_DECO)

import_glb_exact("LIB04_AmberBottles", RAW_CC0 / "wine_bottles_01" / "wine_bottles_01_1k.gltf", (SB_X + 0.02, SB_Y + 0.20, SB_H), (0, 0, math.radians(20)), 0.35, col=COL_DECO, override_mat=MAT_AMBER_BOTTLE)
import_glb_exact("LIB04_VintageCamera", RAW_CC0 / "Camera_01" / "Camera_01_1k.gltf", (SB_X + 0.05, SB_Y - 0.14, SB_H), (0, 0, math.radians(65)), 0.25, col=COL_DECO)
import_glb_exact("LIB05_PlantTop", RAW_CC0 / "potted_plant_02" / "potted_plant_02_1k.gltf", (BS_X - 0.26, BS_Y - 0.02, BS_H), (0, 0, 0), 0.44, col=COL_DECO)

# ---------------------------------------------------------------------------
# 7. Exact Gate 3 Lighting & Halation Post-Processing
# ---------------------------------------------------------------------------
def add_light(name, ltype, loc, energy, color, radius=0.12, rot=(0, 0, 0), size=0.4):
    ld = bpy.data.lights.new(name, type=ltype)
    ld.energy, ld.color = energy, color
    if ltype == "POINT":
        ld.shadow_soft_size = radius
    elif ltype == "AREA":
        ld.size = size
    lo = bpy.data.objects.new(name, ld)
    lo.location, lo.rotation_euler = loc, rot
    lo.visible_camera = False
    lo.visible_glossy = False
    lo.visible_transmission = False
    COL_LIGHTS.objects.link(lo)
    return lo


bulb_pos = bpy.data.objects["Socket_Lamp_Bulb"].location
add_light("Light_DeskLamp_Core", "POINT", (bulb_pos.x - 0.03, bulb_pos.y - 0.02, bulb_pos.z - 0.05), 42.0, (1.0, 0.52, 0.14), radius=0.11)
add_light("Light_Desk_WarmPool", "AREA", (DESK_X + 0.18, DESK_Y - 0.16, DESK_H + 0.38), 11.0, (1.0, 0.58, 0.20), rot=(math.radians(24), 0, 0), size=0.75)
add_light("Light_BedSconce", "POINT", (W/2 - 0.22, NS_Y, 1.52), 20.0, (1.0, 0.56, 0.18), radius=0.14)
add_light("Light_BedSoftSpill", "AREA", (1.28, -0.78, 1.65), 10.5, (1.0, 0.62, 0.26), rot=(math.radians(15), math.radians(20), 0), size=1.35)
add_light("Light_DoorTransom", "AREA", (W/2 - 0.16, DY, 2.25), 10.0, (1.0, 0.60, 0.22), rot=(0, math.radians(90), 0), size=0.52)
add_light("Light_DarkroomNightlight", "POINT", (SB_X + 0.16, SB_Y + 0.56, SB_H + 0.16), 20.0, (1.0, 0.56, 0.16), radius=0.12)
add_light("Light_SideboardSoftFill", "AREA", (-1.36, 0.14, 1.44), 15.0, (1.0, 0.64, 0.30), rot=(0, math.radians(-68), 0), size=1.25)
add_light("Light_CoffeeJar", "POINT", (JAR_X, JAR_Y, TABLE_TOP_Z + 0.09), 19.0, (1.0, 0.58, 0.14), radius=0.07)
add_light("Light_SofaCatWarmKiss", "AREA", (-0.58, -0.48, 1.32), 12.0, (1.0, 0.66, 0.32), rot=(math.radians(28), math.radians(-35), 0), size=1.10)
add_light("Light_BookshelfFrontGraze", "AREA", (BS_X, BS_Y - 0.48, 1.46), 14.5, (1.0, 0.64, 0.28), rot=(math.radians(-78), 0, 0), size=0.90)
add_light("Light_MaMaiUnderHat", "POINT", (BS_X + 0.18, BS_Y - 0.12, TOP_STACK_MAIMAI + 0.15), 3.0, (1.0, 0.62, 0.20), radius=0.09)
add_light("Light_WindowMoonFill", "AREA", (WX, D/2 + 0.45, 1.75), 6.0, (0.38, 0.52, 0.88), rot=(math.radians(72), 0, math.radians(180)), size=1.0)
add_light("Light_WarmRoomBounce1", "AREA", (0.0, 0.0, 2.45), 5.0, (1.0, 0.60, 0.26), rot=(0, 0, 0), size=2.8)
add_light("Light_WarmCeilingRafters", "AREA", (0.0, 0.30, 2.15), 3.8, (1.0, 0.58, 0.22), rot=(math.radians(180), 0, 0), size=2.8)


def _blur1d(arr, sigma, axis):
    radius = max(1, int(round(sigma * 2.6)))
    x = np.arange(-radius, radius + 1, dtype=np.float32)
    kernel = np.exp(-0.5 * (x / max(sigma, 1e-3)) ** 2)
    kernel /= kernel.sum()
    pad_w = [(0, 0)] * arr.ndim
    pad_w[axis] = (radius, radius)
    padded = np.pad(arr, pad_w, mode="edge")
    out = np.zeros_like(arr)
    n = arr.shape[axis]
    for i, w_k in enumerate(kernel):
        sl = [slice(None)] * arr.ndim
        sl[axis] = slice(i, i + n)
        out += w_k * padded[tuple(sl)]
    return out


def apply_golden_halation(png_path: Path):
    img = bpy.data.images.load(str(png_path), check_existing=False)
    w, h = img.size
    buf = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
    rgb = np.clip(buf[..., :3], 0.0, 1.0)
    lum = 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]
    mask = np.clip((lum - 0.52) / 0.48, 0.0, 1.0) ** 1.65
    warm_src = lum[..., None] * mask[..., None] * np.array([1.0, 0.56, 0.14], dtype=np.float32)
    mdim = float(min(w, h))
    g1 = _blur1d(_blur1d(warm_src, mdim * 0.012, 0), mdim * 0.012, 1)
    g2 = _blur1d(_blur1d(warm_src, mdim * 0.032, 0), mdim * 0.032, 1)
    g3 = _blur1d(_blur1d(warm_src, mdim * 0.072, 0), mdim * 0.072, 1)
    bloom = 0.40 * g1 + 0.36 * g2 + 0.24 * g3
    blended = 1.0 - (1.0 - rgb) * (1.0 - np.clip(bloom * 0.26, 0.0, 0.45))
    yy, xx = np.meshgrid(np.linspace(-1.0, 1.0, h, dtype=np.float32), np.linspace(-1.0, 1.0, w, dtype=np.float32), indexing="ij")
    vig = (1.0 - 0.06 * ((0.5 * (xx*xx + yy*yy)) ** 1.4))[..., None]
    out_rgb = np.clip(blended * vig, 0.0, 1.0)
    img.pixels[:] = np.concatenate([out_rgb, buf[..., 3:4]], axis=-1).ravel().tolist()
    img.filepath_raw = str(png_path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def aim_camera(name, loc, target, lens=26.0):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens
    co = bpy.data.objects.new(name, cd)
    co.location = loc
    co.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    COL_CAMS.objects.link(co)
    return co


# ---------------------------------------------------------------------------
# 8. Render 6 Gate A Verification Cameras (3 Close-Ups + 3 Gate 3 Benchmark Views)
# ---------------------------------------------------------------------------
CAM_SPECS = [
    ("gateA_01_sofa_closeup.png", (960, 720), (0.12, -1.36, 1.04), (-1.14, -0.50, 0.46), 34.0),
    ("gateA_02_west_sofa_cam.png", (648, 1152), (0.94, -1.06, 1.44), (-1.22, -0.14, 0.92), 20.0),
    ("gateA_03_bed_closeup.png", (960, 720), (0.04, -1.62, 1.24), (1.42, -0.86, 0.56), 35.0),
    ("gateA_04_east_bed_cam.png", (648, 1152), (-0.98, -0.78, 1.42), (1.42, 0.56, 1.18), 20.0),
    ("gateA_05_window_closeup.png", (960, 720), (-0.68, 0.78, 1.50), (-0.30, 2.25, 1.66), 30.0),
    ("gateA_06_north_desk_cam.png", (648, 1152), (-0.98, 0.52, 1.40), (-0.12, 1.72, 1.20), 21.0),
]

WALL_SOUTH.hide_render = False
CEILING.hide_render = False

only_cams_env = [c.strip() for c in os.environ.get("GATE_A_ONLY_CAMS", "").split(",") if c.strip()]
selected_cams = (
    [spec for spec in CAM_SPECS if any(tag in spec[0] for tag in only_cams_env)]
    if only_cams_env
    else CAM_SPECS
)

for fname, (rx, ry), loc, tgt, lens in selected_cams:
    cam = aim_camera(f"Cam_{fname}", loc, tgt, lens=lens)
    scene.camera = cam
    scene.render.resolution_x = rx
    scene.render.resolution_y = ry
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    out_p = OUT_RENDERS / fname
    scene.render.filepath = str(out_p)
    bpy.ops.render.render(write_still=True)
    apply_golden_halation(out_p)
    print(f"GATE_A_RENDER_OK: {out_p}", flush=True)

print("ALL_GATE_A_RENDERS_COMPLETE", flush=True)
