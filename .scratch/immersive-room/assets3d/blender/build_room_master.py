import math
from pathlib import Path
import numpy as np
import bpy
import bmesh
from mathutils import Vector

ROOT = Path(r"c:\Users\junwen\Documents\ChatGPT\TimeMate-Antigravity-2026-11-20\TimeMate-Antigravity-Workspace\.scratch\immersive-room")
ASSETS = ROOT / "assets3d"
RAW_AI = ASSETS / "raw_ai"
NORM_DIR = ASSETS / "normalized"
RAW_CC0 = ASSETS / "raw_cc0"
TEX_CC0 = ASSETS / "textures_cc0"
BLENDER_DIR = ASSETS / "blender"
RENDERS_DIR = ASSETS / "renders"
RENDERS_DIR.mkdir(parents=True, exist_ok=True)
BLENDER_DIR.mkdir(parents=True, exist_ok=True)

# ---------------------------------------------------------------------------
# 1. Reset Scene & Configure Cycles (AgX Medium-High Contrast, Intimate "微醺" Warm-Amber)
# ---------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 96
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 8
scene.cycles.diffuse_bounces = 5
scene.cycles.glossy_bounces = 4
scene.cycles.transmission_bounces = 8
scene.cycles.transparent_max_bounces = 8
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

# ---------------------------------------------------------------------------
# 2. Refined PBR & AgX-Safe Amber Glass Materials (Zero White Clipping!)
# ---------------------------------------------------------------------------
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
    """AgX-safe rich cognac/honey glass: clear tinted center + Fresnel amber rim refraction, never milky white!"""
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
    mr.inputs["From Min"].default_value = 0.0
    mr.inputs["From Max"].default_value = 1.0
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
    """Warm honey-amber frosted glass / linen lamp shade with edge vignette & texture grain (never flat #FFFFFF!)."""
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.65
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = 0.15

    tc = nt.nodes.new("ShaderNodeTexCoord")
    # Center-to-edge falloff in Generated [0..1]^3 space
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
    mr_col.inputs["To Min"].default_value = 0.0
    mr_col.inputs["To Max"].default_value = 1.0
    nt.links.new(vlen.outputs["Value"], mr_col.inputs["Value"])

    _, fac_in, _, _, col_out = add_rgba_mix(nt, "MIX", 0.5, col_a=center_col, col_b=edge_col)
    nt.links.new(mr_col.outputs["Result"], fac_in)

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = noise_scale
    noise.inputs["Detail"].default_value = 8.0
    noise.inputs["Roughness"].default_value = 0.65
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    # Subtle mottled frosted variation in color too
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

# Glare-free transparent window glass
MAT_GLASS_WIN = bpy.data.materials.new("Mat_WindowArchGlass")
wg_nt = MAT_GLASS_WIN.node_tree
wg_nt.nodes.clear()
wg_out = wg_nt.nodes.new("ShaderNodeOutputMaterial")
wg_tr = wg_nt.nodes.new("ShaderNodeBsdfTransparent")
wg_tr.inputs["Color"].default_value = (0.94, 0.96, 1.0, 1.0)
wg_nt.links.new(wg_tr.outputs["BSDF"], wg_out.inputs["Surface"])

# Deep charcoal-taupe plaster walls & calmer matte-satin espresso walnut (no streaky orange-red stripes!)
MAT_WALL = make_pbr_mat("Mat_WallPlaster", "painted_plaster_wall", tint=(0.17, 0.148, 0.126, 1.0), tint_fac=0.88, roughness=0.92, specular=0.10, scale=(3.4, 3.4, 1.0), normal_strength=0.38, hsv_sat=0.45, hsv_val=0.82)
MAT_CEIL = make_pbr_mat("Mat_Ceiling", "painted_plaster_wall", tint=(0.22, 0.188, 0.155, 1.0), tint_fac=0.86, roughness=0.92, specular=0.10, scale=(3.2, 3.2, 1.0), normal_strength=0.25, hsv_sat=0.45, hsv_val=0.85)
MAT_FLOOR = make_pbr_mat("Mat_WalnutFloor", "wood_floor", tint=(0.18, 0.120, 0.075, 1.0), tint_fac=0.84, roughness=0.48, specular=0.26, scale=(2.8, 2.8, 1.0), normal_strength=0.40, hsv_sat=0.42, hsv_val=0.78)
MAT_WALNUT = make_pbr_mat("Mat_WalnutH", "dark_wood", tint=(0.35, 0.245, 0.160, 1.0), tint_fac=0.78, roughness=0.56, specular=0.20, scale=(1.2, 1.2, 1.0), normal_strength=0.32, hsv_sat=0.36, hsv_val=0.74)
MAT_WALNUT_V = make_pbr_mat("Mat_WalnutV", "dark_wood", tint=(0.35, 0.245, 0.160, 1.0), tint_fac=0.78, roughness=0.56, specular=0.20, scale=(1.2, 1.2, 1.0), normal_strength=0.32, uv_rot_z=math.radians(90), hsv_sat=0.36, hsv_val=0.74)
MAT_WALNUT_DARK = make_pbr_mat("Mat_WalnutDarkH", "dark_wood", tint=(0.25, 0.172, 0.112, 1.0), tint_fac=0.82, roughness=0.58, specular=0.18, scale=(1.2, 1.2, 1.0), normal_strength=0.32, hsv_sat=0.34, hsv_val=0.70)
MAT_WALNUT_DARK_V = make_pbr_mat("Mat_WalnutDarkV", "dark_wood", tint=(0.25, 0.172, 0.112, 1.0), tint_fac=0.82, roughness=0.58, specular=0.18, scale=(1.2, 1.2, 1.0), normal_strength=0.32, uv_rot_z=math.radians(90), hsv_sat=0.34, hsv_val=0.70)

# Warm Woven Braided Jute Rug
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
_, rfac_in, _, _, rcol_out = add_rgba_mix(
    rnt, "MIX", 0.5,
    col_a=(0.18, 0.122, 0.072, 1.0),
    col_b=(0.34, 0.245, 0.148, 1.0),
)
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

# Crystal-clear dark cognac & honey-amber glass shaders (AgX-calibrated: NEVER blows out to white!)
MAT_AMBER_BOTTLE = make_clear_amber_glass(
    "Mat_DarkroomAmberBottle",
    center_trans_col=(0.56, 0.18, 0.02, 1.0),
    rim_glass_col=(0.32, 0.08, 0.008, 1.0),
    roughness=0.06, emission_col=(0.75, 0.24, 0.02, 1.0), emission_str=0.04, trans_fac=0.45
)
MAT_AMBER_JAR_GLASS = make_clear_amber_glass(
    "Mat_AmberJarGlass",
    center_trans_col=(0.94, 0.64, 0.08, 1.0),
    rim_glass_col=(0.68, 0.36, 0.02, 1.0),
    roughness=0.04, emission_col=(0.96, 0.58, 0.05, 1.0), emission_str=0.06, trans_fac=0.72
)
MAT_LAMP_AMBER_DOME = make_clear_amber_glass(
    "Mat_LampAmberDome",
    center_trans_col=(0.96, 0.64, 0.06, 1.0),
    rim_glass_col=(0.72, 0.38, 0.02, 1.0),
    roughness=0.10, emission_col=(1.0, 0.62, 0.05, 1.0), emission_str=0.26, trans_fac=0.64
)

# AgX-safe warm golden candle wax, flame & lamp bulb (below 1.0 linear white-clip ceiling!)
def make_emissive_core(name, base_col, em_col, em_str, roughness=0.35):
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = base_col
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Emission Color"].default_value = em_col
    bsdf.inputs["Emission Strength"].default_value = em_str
    return mat

MAT_CANDLE_WAX = make_emissive_core("Mat_CandleWax", (0.98, 0.72, 0.20, 1.0), (1.0, 0.68, 0.10, 1.0), 0.68, roughness=0.42)
MAT_CANDLE_FLAME = make_emissive_core("Mat_CandleFlame", (1.0, 0.88, 0.38, 1.0), (1.0, 0.82, 0.24, 1.0), 1.45, roughness=0.15)
MAT_BULB_CORE = make_emissive_core("Mat_BulbCore", (1.0, 0.84, 0.32, 1.0), (1.0, 0.76, 0.18, 1.0), 0.95, roughness=0.20)

# Frosted / Linen Edge-Vignetted Warm Amber Shades (rich honey-gold with edge falloff, zero flat white!)
MAT_TRANSOM = make_frosted_vignette_shade(
    "Mat_FrostedTransom",
    center_col=(0.98, 0.64, 0.22, 1.0),
    edge_col=(0.56, 0.24, 0.04, 1.0),
    max_strength=0.46, noise_scale=110.0, bump_str=0.36
)
MAT_SCONCE_GLOW = make_frosted_vignette_shade(
    "Mat_SconceGlow",
    center_col=(1.0, 0.66, 0.24, 1.0),
    edge_col=(0.62, 0.28, 0.06, 1.0),
    max_strength=0.54, noise_scale=85.0, bump_str=0.28
)
MAT_NIGHTLIGHT = make_frosted_vignette_shade(
    "Mat_Nightlight",
    center_col=(1.0, 0.60, 0.18, 1.0),
    edge_col=(0.64, 0.24, 0.04, 1.0),
    max_strength=0.60, noise_scale=90.0, bump_str=0.25
)

MAT_CERAMIC_MUG = make_pbr_mat("Mat_CeramicMug", "painted_plaster_wall", tint=(0.38, 0.31, 0.24, 1.0), tint_fac=0.86, roughness=0.54, specular=0.26, scale=(8.0, 8.0, 1.0), normal_strength=0.12)
MAT_COFFEE = make_pbr_mat("Mat_DarkCoffee", None, tint=(0.04, 0.020, 0.010, 1.0), roughness=0.08, specular=0.48)
MAT_PAPER = make_pbr_mat("Mat_WarmPaper", "painted_plaster_wall", tint=(0.66, 0.57, 0.44, 1.0), tint_fac=0.86, roughness=0.88, specular=0.08, scale=(6.0, 6.0, 1.0), normal_strength=0.08)
MAT_POLAROID_CARD = make_pbr_mat("Mat_PolaroidBorder", None, tint=(0.74, 0.67, 0.56, 1.0), roughness=0.78, specular=0.12)
MAT_LEATHER = make_pbr_mat("Mat_LeatherDiary", "dark_wood", tint=(0.24, 0.12, 0.07, 1.0), tint_fac=0.86, roughness=0.52, specular=0.24, scale=(3.0, 3.0, 1.0), normal_strength=0.20)
MAT_TWINE = make_pbr_mat("Mat_Twine", None, tint=(0.50, 0.38, 0.24, 1.0), roughness=0.94, specular=0.10)
MAT_OAT_BOX = make_pbr_mat("Mat_OatBox", "fabric_pattern_07", tint=(0.46, 0.39, 0.31, 1.0), tint_fac=0.84, roughness=0.92, specular=0.12, scale=(6.0, 6.0, 1.0))
MAT_DARK_BOX = make_pbr_mat("Mat_DarkBox", "fabric_pattern_07", tint=(0.18, 0.17, 0.16, 1.0), tint_fac=0.88, roughness=0.92, specular=0.12, scale=(6.0, 6.0, 1.0))

# ---------------------------------------------------------------------------
# 3. Architectural Geometry & Real Asset Import Helpers
# ---------------------------------------------------------------------------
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

def tint_material_copy(orig_mat, suffix, tint_rgb, tint_fac=0.45, roughness_add=0.0):
    mat = orig_mat.copy()
    mat.name = f"{orig_mat.name}_{suffix}"
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        if tint_rgb is not None:
            inp = bsdf.inputs["Base Color"]
            if inp.is_linked:
                src_sock = inp.links[0].from_socket
                _, _, sock_a, _, sock_res = add_rgba_mix(
                    nt, "MULTIPLY", tint_fac, col_b=(*tint_rgb, 1.0)
                )
                nt.links.new(src_sock, sock_a)
                nt.links.new(sock_res, inp)
            else:
                c = inp.default_value
                inp.default_value = (
                    c[0] * (1 - tint_fac + tint_fac * tint_rgb[0]),
                    c[1] * (1 - tint_fac + tint_fac * tint_rgb[1]),
                    c[2] * (1 - tint_fac + tint_fac * tint_rgb[2]),
                    1.0,
                )
        if roughness_add != 0.0 and not bsdf.inputs["Roughness"].is_linked:
            bsdf.inputs["Roughness"].default_value = min(0.98, max(0.08, bsdf.inputs["Roughness"].default_value + roughness_add))
    return mat

def import_glb_exact(name, gltf_path: Path, target_loc, target_rot=(0, 0, 0),
                     target_max_dim=None, target_dims=None, col=COL_FURN,
                     tint_rgb=None, tint_fac=0.40, roughness_add=0.0,
                     override_mat=None):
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

    mat_cache = {}
    for m in meshes:
        for p in m.data.polygons:
            p.use_smooth = True
        if override_mat is not None:
            m.data.materials.clear()
            m.data.materials.append(override_mat)
        elif tint_rgb is not None or roughness_add != 0.0:
            for idx, mat in enumerate(m.data.materials):
                if mat:
                    if mat.name not in mat_cache:
                        mat_cache[mat.name] = tint_material_copy(mat, name, tint_rgb, tint_fac, roughness_add)
                    m.data.materials[idx] = mat_cache[mat.name]
    return parent

# ---------------------------------------------------------------------------
# 4. BLD-01: Room Shell (4.60m x 4.20m x 2.95m) + Attic Beams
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

# ---------------------------------------------------------------------------
# 5. BLD-02: Tall Wooden Mullioned Window + Starry Night Bokeh Backdrop
# ---------------------------------------------------------------------------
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

MAT_NIGHT_TEX = bpy.data.materials.new("Mat_NightSkyTex")
nt_n = MAT_NIGHT_TEX.node_tree
n_bsdf = nt_n.nodes["Principled BSDF"]
n_img = nt_n.nodes.new("ShaderNodeTexImage")
n_img.image = load_image_safe(TEX_CC0 / "night_window_backdrop.png", "sRGB")
nt_n.links.new(n_img.outputs["Color"], n_bsdf.inputs["Base Color"])
nt_n.links.new(n_img.outputs["Color"], n_bsdf.inputs["Emission Color"])
n_bsdf.inputs["Emission Strength"].default_value = 1.65
n_bsdf.inputs["Roughness"].default_value = 1.0
bpy.ops.mesh.primitive_plane_add(size=1.0, location=(WX, D/2 + 1.85, 1.68), rotation=(math.radians(90), 0, math.radians(180)))
sky_plane = bpy.context.active_object
sky_plane.name = "Outside_NightBackdrop"
sky_plane.scale = (3.4, 2.8, 1.0)
sky_plane.data.materials.append(MAT_NIGHT_TEX)
link_obj(sky_plane, COL_ARCH)

# ---------------------------------------------------------------------------
# 6. BLD-03: East Wall Solid Walnut Entry Door (Stepped Moldings + Vignetted Frosted Transom)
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
    pz = (z0 + z1) * 0.5
    ph = z1 - z0
    pw = DW - STILE_W * 2
    mw = 0.024
    make_box(f"DoorMold_{p_name}_L", (0.026, mw, ph), (DX - 0.001, DY - pw/2 + mw/2, pz), mat=MAT_WALNUT_DARK_V, col=COL_ARCH, bevel=0.005)
    make_box(f"DoorMold_{p_name}_R", (0.026, mw, ph), (DX - 0.001, DY + pw/2 - mw/2, pz), mat=MAT_WALNUT_DARK_V, col=COL_ARCH, bevel=0.005)
    make_box(f"DoorMold_{p_name}_T", (0.026, pw - mw*2, mw), (DX - 0.001, DY, z1 - mw/2), mat=MAT_WALNUT_DARK, col=COL_ARCH, bevel=0.005)
    make_box(f"DoorMold_{p_name}_B", (0.026, pw - mw*2, mw), (DX - 0.001, DY, z0 + mw/2), mat=MAT_WALNUT_DARK, col=COL_ARCH, bevel=0.005)
    make_box(f"DoorField_{p_name}", (0.022, pw - mw*2 - 0.048, ph - mw*2 - 0.048), (DX + 0.001, DY, pz), mat=MAT_WALNUT_V, col=COL_ARCH, bevel=0.009, segments=3)

make_box("Door_TransomGlow", (0.026, DW - 0.04, 0.39), (DX + 0.008, DY, 2.255), mat=MAT_TRANSOM, col=COL_ARCH, bevel=0.002)
for hz in (0.38, 1.68):
    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.006, depth=0.085, location=(DX - 0.024, DY + DW/2 - 0.004, hz))
    hg = bpy.context.active_object
    hg.name = f"Door_Hinge_{hz:.2f}"
    hg.data.materials.append(MAT_BRASS)
    link_obj(hg, COL_ARCH)
bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.021, depth=0.010, location=(DX - 0.025, DY - DW/2 + 0.062, 0.95), rotation=(0, math.radians(90), 0))
rose = bpy.context.active_object
rose.data.materials.append(MAT_BRASS)
link_obj(rose, COL_ARCH)
make_box("Door_HandleStem", (0.045, 0.016, 0.016), (DX - 0.044, DY - DW/2 + 0.062, 0.95), mat=MAT_BRASS, col=COL_ARCH, bevel=0.004)
make_box("Door_HandleLever", (0.016, 0.115, 0.016), (DX - 0.060, DY - DW/2 + 0.108, 0.95), mat=MAT_BRASS, col=COL_ARCH, bevel=0.005)
make_box("Door_KeyEscutcheon", (0.009, 0.022, 0.040), (DX - 0.025, DY - DW/2 + 0.062, 0.875), mat=MAT_BRASS, col=COL_ARCH, bevel=0.006)

# ---------------------------------------------------------------------------
# 7. BLD-04: Walnut Study Desk (North Wall)
# ---------------------------------------------------------------------------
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

add_socket("Socket_Desk_DiarySpot", (DESK_X - 0.04, DESK_Y - 0.06, DESK_H))
add_socket("Socket_Desk_FilmCanister", (DESK_X - 0.48, DESK_Y - 0.04, DESK_H))

# ---------------------------------------------------------------------------
# 8. BLD-05: Tall 4-Tier Walnut Bookshelf + Properly Z-Up Embossed CC0 Spines + Authentic MaMai
# ---------------------------------------------------------------------------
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

def populate_bookshelf_cc0():
    book_gltf = RAW_CC0 / "book_encyclopedia_set_01" / "book_encyclopedia_set_01_1k.gltf"
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(book_gltf))
    imp = [o for o in bpy.data.objects if o not in before]
    src_books = sorted([o for o in imp if o.type == "MESH"], key=lambda o: o.name)
    bpy.context.view_layer.update()

    # Rich vintage spine palette (terracotta, burgundy, deep olive, ochre, cognac, espresso, cream linen, slate)
    palette = [
        (0.76, 0.30, 0.18),  # warm terracotta
        (0.54, 0.18, 0.18),  # vintage burgundy
        (0.34, 0.44, 0.28),  # deep olive-sage
        (0.80, 0.56, 0.20),  # warm ochre-gold
        (0.58, 0.34, 0.18),  # cognac leather
        (0.78, 0.68, 0.52),  # aged cream linen
        (0.28, 0.36, 0.46),  # dusty navy-slate
        (0.36, 0.24, 0.16),  # dark espresso leather
    ]
    base_mat = src_books[0].data.materials[0] if src_books and src_books[0].data.materials else None
    tinted_mats = []
    if base_mat:
        for idx, rgb in enumerate(palette):
            m_copy = base_mat.copy()
            m_copy.name = f"Mat_VintageBook_{idx}"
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

    # Bake glTF rotation into clean Z-up mesh templates (curved embossed spine at +Y -> rotated pi around Z so spine faces -Y into room!)
    templates = []
    for src in src_books:
        mdata = src.data.copy()
        rot_m = src.matrix_world.to_3x3().to_4x4()
        bm = bmesh.new()
        bm.from_mesh(mdata)
        bmesh.ops.transform(bm, matrix=rot_m, verts=bm.verts)
        # Rotate 180 deg around Z so the dark leather embossed spine (+Y) faces -Y (into room), NOT the tan paper fore-edge!
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Vector((0, 0, 1)) and bmesh.types.BMesh and __import__("mathutils").Matrix.Rotation(math.pi, 4, "Z"), verts=bm.verts)
        xs = [v.co.x for v in bm.verts]
        ys = [v.co.y for v in bm.verts]
        zs = [v.co.z for v in bm.verts]
        cx, cy, mz = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, min(zs)
        bw, bd, bh = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)
        bmesh.ops.translate(bm, vec=(-cx, -cy, -mz), verts=bm.verts)
        bm.to_mesh(mdata)
        bm.free()
        templates.append((mdata, bw, bd, bh))

    def place_book(b_idx, loc, scale_xyz=(1.0, 1.0, 1.0), rot_xyz=(0.0, 0.0, 0.0), p_idx=0):
        mdata_src, _, _, _ = templates[b_idx % len(templates)]
        mdata = mdata_src.copy()
        if tinted_mats:
            mdata.materials.clear()
            mdata.materials.append(tinted_mats[p_idx % len(tinted_mats)])
        obj = bpy.data.objects.new(f"Book_CC0_{b_idx}_{p_idx}", mdata)
        obj.scale = scale_xyz
        obj.rotation_euler = rot_xyz
        obj.location = loc
        COL_DECO.objects.link(obj)
        return obj

    def add_vertical_cluster(start_x, shelf_z, specs, dir_sign=1):
        cur_x = start_x
        for k, (b_i, w_sc, h_sc, y_jit, lean_deg, pal_i) in enumerate(specs):
            _, bw0, _, bh0 = templates[b_i % len(templates)]
            bw = bw0 * w_sc
            bh = bh0 * h_sc
            lean_rad = math.radians(lean_deg)
            # Extra horizontal clearance when tilted so books lean naturally without interpenetrating
            tilt_span = abs(math.sin(lean_rad)) * bh * 0.72
            bx = cur_x + dir_sign * (bw * 0.5 + tilt_span * 0.45)
            place_book(
                b_i,
                (bx, BS_Y - 0.05 + y_jit, shelf_z + abs(math.sin(lean_rad)) * bw * 0.45),
                scale_xyz=(w_sc, 1.04, h_sc),
                rot_xyz=(0.0, lean_rad, math.radians((k % 3 - 1) * 2.0)),
                p_idx=pal_i,
            )
            cur_x += dir_sign * (bw + 0.003 + tilt_span * 0.85)

    def add_flat_stack(center_x, shelf_z, stack_specs):
        """Lay real hardcover books flat horizontally with curved embossed spines facing -Y into room!"""
        cur_z = shelf_z
        for b_i, thick_sc, len_sc, yaw_deg, pal_i in stack_specs:
            _, bw0, _, _ = templates[b_i % len(templates)]
            thick = bw0 * thick_sc
            # Rotating +90 deg around Y maps local +Z (height) -> +X (width) and local +X (thickness) -> -Z, keeping -Y spine facing -Y!
            place_book(
                b_i,
                (center_x, BS_Y - 0.05, cur_z + thick * 0.5),
                scale_xyz=(thick_sc, 1.05, len_sc),
                rot_xyz=(0.0, math.radians(90), math.radians(yaw_deg)),
                p_idx=pal_i,
            )
            cur_z += thick + 0.001
        return cur_z

    # Bay 4 (Top open shelf z=1.794): staggered heights (0.74x..1.10x), terracotta/olive/ochre/burgundy + 2 leaning books
    add_vertical_cluster(BS_X + 0.40, 1.794, [
        (0, 1.15, 1.08, 0.000, 0, 0),
        (2, 1.05, 0.82, -0.012, 0, 5),
        (4, 1.20, 1.02, 0.006, 0, 2),
        (1, 1.10, 1.12, -0.006, 0, 1),
        (6, 1.15, 0.76, 0.010, 0, 3),
        (3, 1.05, 0.96, -0.008, 0, 4),
        (7, 1.20, 1.05, 0.002, 0, 6),
        (5, 1.15, 0.88, -0.006, 12, 0),
        (8, 1.10, 0.94, 0.004, 18, 3),
    ], dir_sign=-1)

    # Bay 3 (Diary shelf z=1.454): right staggered books + center 3-book horizontal stack under vintage clock
    add_vertical_cluster(BS_X + 0.40, 1.454, [
        (9, 1.20, 1.08, -0.004, 0, 1),
        (10, 1.10, 0.80, 0.010, 0, 3),
        (11, 1.25, 1.02, -0.008, 0, 2),
        (12, 1.05, 0.75, 0.006, 0, 5),
        (13, 1.20, 1.06, -0.005, 0, 0),
        (14, 1.15, 0.92, 0.000, 15, 4),
    ], dir_sign=-1)
    top_stack_b3 = add_flat_stack(BS_X - 0.03, 1.454, [
        (0, 1.10, 0.92, 3.0, 7),
        (2, 1.15, 0.85, -4.0, 0),
        (4, 1.05, 0.78, 2.0, 5),
    ])

    # Bay 2 (MaMai warm niche z=1.074): left staggered vintage books + 2 flat pedestal books under MaMai on right
    add_vertical_cluster(BS_X - 0.41, 1.074, [
        (15, 1.20, 1.12, 0.000, 0, 2),
        (16, 1.10, 0.86, -0.010, 0, 0),
        (17, 1.25, 1.04, 0.006, 0, 3),
        (18, 1.05, 0.78, -0.006, 0, 1),
        (19, 1.20, 0.98, 0.004, 0, 5),
        (1, 1.15, 0.92, -0.010, -16, 4),
    ], dir_sign=1)
    top_stack_maimai = add_flat_stack(BS_X + 0.22, 1.074, [
        (0, 1.05, 0.94, 2.0, 4),
        (3, 1.10, 0.86, -5.0, 5),
    ])

    # Bay 1 (Lower open shelf z=0.694): left staggered cluster + center 3-book horizontal stack + right cluster
    add_vertical_cluster(BS_X - 0.41, 0.694, [
        (1, 1.25, 1.10, 0.000, 0, 4),
        (4, 1.10, 0.84, -0.008, 0, 0),
        (6, 1.20, 1.04, 0.005, 0, 6),
        (8, 1.05, 0.78, -0.006, 0, 2),
        (10, 1.20, 0.96, -0.012, -17, 3),
    ], dir_sign=1)
    add_flat_stack(BS_X + 0.02, 0.694, [
        (0, 1.15, 0.96, -2.0, 1),
        (1, 1.10, 0.88, 5.0, 5),
        (3, 1.05, 0.80, -3.0, 2),
    ])
    add_vertical_cluster(BS_X + 0.40, 0.694, [
        (3, 1.20, 1.08, 0.000, 0, 7),
        (5, 1.10, 0.86, -0.006, 0, 3),
        (7, 1.20, 1.00, 0.004, 0, 0),
        (9, 1.10, 0.90, -0.004, 13, 2),
    ], dir_sign=-1)

    for o in imp:
        bpy.data.objects.remove(o, do_unlink=True)
    return top_stack_b3, top_stack_maimai

TOP_STACK_B3, TOP_STACK_MAIMAI = populate_bookshelf_cc0()

import_glb_exact(
    "LIB05_AlarmClock", RAW_CC0 / "alarm_clock_01" / "alarm_clock_01_1k.gltf",
    target_loc=(BS_X - 0.03, BS_Y - 0.06, TOP_STACK_B3), target_rot=(0, 0, math.radians(-16)),
    target_max_dim=0.095, col=COL_DECO
)

make_box("Bookshelf_LinenBox", (0.30, 0.24, 0.11), (BS_X + 0.20, BS_Y, BS_H + 0.055), mat=MAT_OAT_BOX, col=COL_DECO, bevel=0.005)
make_box("Bookshelf_LinenBoxLid", (0.315, 0.255, 0.032), (BS_X + 0.20, BS_Y, BS_H + 0.105), mat=MAT_OAT_BOX, col=COL_DECO, bevel=0.004)
# Private Leather Diary on Shelf Bay 3 Left (no stray vertical sliver!)
make_box("Shelf_DiaryBook", (0.042, 0.20, 0.245), (BS_X - 0.31, BS_Y - 0.06, 1.454 + 0.122), rot=(0, math.radians(-8), math.radians(6)), mat=MAT_LEATHER, col=COL_HERO, bevel=0.004)
add_socket("Socket_Shelf_DiarySlot", (BS_X - 0.31, BS_Y - 0.04, 1.454))
add_socket("Socket_Shelf_MaMai", (BS_X + 0.22, BS_Y - 0.03, TOP_STACK_MAIMAI))

# ---------------------------------------------------------------------------
# 9. BLD-06: West Darkroom Sideboard + East Nightstand + Brass-Arm Wall Sconce
# ---------------------------------------------------------------------------
SB_X, SB_Y = -2.02, 0.28
SB_W, SB_D, SB_H = 0.48, 1.46, 0.74
make_box("Sideboard_Body", (SB_W, SB_D, SB_H - 0.10), (SB_X, SB_Y, 0.10 + (SB_H - 0.10)/2), mat=MAT_WALNUT_DARK, col=COL_FURN, bevel=0.004)
make_box("Sideboard_Top", (SB_W + 0.04, SB_D + 0.04, 0.035), (SB_X, SB_Y, SB_H - 0.017), mat=MAT_WALNUT, col=COL_FURN, bevel=0.005)
for ly in (SB_Y - SB_D/2 + 0.06, SB_Y + SB_D/2 - 0.06):
    for lx in (SB_X - SB_W/2 + 0.06, SB_X + SB_W/2 - 0.06):
        make_box(f"SB_Leg_{lx:.2f}_{ly:.2f}", (0.04, 0.04, 0.12), (lx, ly, 0.06), mat=MAT_WALNUT_DARK_V, col=COL_FURN, bevel=0.003)
for dy_off in (-0.44, 0.0, 0.44):
    make_box(f"SB_Panel_{dy_off:.2f}", (0.022, 0.36, 0.50), (SB_X + SB_W/2 + 0.005, SB_Y + dy_off, 0.42), mat=MAT_WALNUT_V, col=COL_FURN, bevel=0.004)

make_box("Darkroom_PhotoBox1", (0.24, 0.30, 0.10), (SB_X + 0.02, SB_Y - 0.48, SB_H + 0.05), rot=(0, 0, math.radians(4)), mat=MAT_DARK_BOX, col=COL_DECO, bevel=0.004)
make_box("Darkroom_PhotoBox2", (0.18, 0.22, 0.06), (SB_X + 0.01, SB_Y - 0.46, SB_H + 0.13), rot=(0, 0, math.radians(-8)), mat=MAT_OAT_BOX, col=COL_DECO, bevel=0.003)
bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.046, depth=0.020, location=(SB_X + 0.04, SB_Y + 0.56, SB_H + 0.010))
nl_base = bpy.context.active_object
nl_base.data.materials.append(MAT_WALNUT_DARK)
link_obj(nl_base, COL_DECO)
bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.042, depth=0.098, location=(SB_X + 0.04, SB_Y + 0.56, SB_H + 0.068))
nl = bpy.context.active_object
nl.name = "Darkroom_MiniNightlight"
nl.data.materials.append(MAT_NIGHTLIGHT)
link_obj(nl, COL_DECO)

NS_X, NS_Y = W/2 - 0.24, 0.22
make_box("Nightstand_Body", (0.40, 0.38, 0.48), (NS_X, NS_Y, 0.24), mat=MAT_WALNUT_DARK_V, col=COL_FURN, bevel=0.004)
make_box("Nightstand_Top", (0.44, 0.42, 0.03), (NS_X, NS_Y, 0.495), mat=MAT_WALNUT, col=COL_FURN, bevel=0.005)
make_box("Nightstand_Drawer", (0.02, 0.30, 0.16), (NS_X - 0.20, NS_Y, 0.36), mat=MAT_WALNUT, col=COL_FURN, bevel=0.004)
bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.013, location=(NS_X - 0.22, NS_Y, 0.36))
nsk = bpy.context.active_object
nsk.data.materials.append(MAT_WALNUT_DARK)
link_obj(nsk, COL_FURN)
make_box("Nightstand_Book", (0.16, 0.22, 0.03), (NS_X - 0.02, NS_Y, 0.525), rot=(0, 0, math.radians(12)), mat=MAT_LEATHER, col=COL_DECO, bevel=0.003)

bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.046, depth=0.014, location=(W/2 - 0.007, NS_Y, 1.40), rotation=(0, math.radians(90), 0))
sc_plate = bpy.context.active_object
sc_plate.name = "Sconce_Backplate"
sc_plate.data.materials.append(MAT_BRASS)
link_obj(sc_plate, COL_DECO)
make_box("Sconce_ArmH", (0.10, 0.012, 0.012), (W/2 - 0.055, NS_Y, 1.40), mat=MAT_BRASS, col=COL_DECO, bevel=0.004)
make_box("Sconce_ArmV", (0.012, 0.012, 0.08), (W/2 - 0.10, NS_Y, 1.435), mat=MAT_BRASS, col=COL_DECO, bevel=0.004)
bpy.ops.mesh.primitive_cone_add(vertices=28, radius1=0.068, radius2=0.050, depth=0.14, location=(W/2 - 0.10, NS_Y, 1.52))
sc = bpy.context.active_object
sc.name = "Bedside_WallSconce"
sc.data.materials.append(MAT_SCONCE_GLOW)
link_obj(sc, COL_DECO)

# ---------------------------------------------------------------------------
# 10. BLD-07: West Wall 3-Tier Draped Twine + Polaroids + Empty Clips Swag
# ---------------------------------------------------------------------------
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
    n_pts = 18
    spline.points.add(n_pts - 1)
    y0, y1 = -0.52, 0.92
    for i in range(n_pts):
        t = i / (n_pts - 1)
        yy = y0 + (y1 - y0) * t
        zz = z_top - sag * 4.0 * t * (1.0 - t)
        spline.points[i].co = (-W/2 + 0.026, yy, zz, 1.0)
    c_obj = bpy.data.objects.new(f"TwineRow_{row}", c_data)
    c_obj.data.materials.append(MAT_TWINE)
    COL_ARCH.objects.link(c_obj)

    for j, t in enumerate([0.14, 0.37, 0.61, 0.84]):
        if row == 1 and j == 3:
            continue
        yy = y0 + (y1 - y0) * t
        zz = z_top - sag * 4.0 * t * (1.0 - t)
        add_socket(f"Socket_Wall_Clip_{clip_idx:02d}", (-W/2 + 0.032, yy, zz))
        make_box(f"WoodClip_{clip_idx:02d}", (0.014, 0.012, 0.048), (-W/2 + 0.036, yy, zz + 0.008), mat=MAT_WALNUT, col=COL_DECO, bevel=0.002)
        tilt = math.radians([-7.0, 5.0, -4.5, 8.0, 6.5, -8.5, 4.0, -6.0, 7.5, -5.0, 6.0][clip_idx - 1])
        make_box(f"PolaroidCard_{clip_idx:02d}", (0.005, 0.138, 0.168), (-W/2 + 0.031, yy, zz - 0.088), rot=(tilt, 0, 0), mat=MAT_POLAROID_CARD, col=COL_DECO, bevel=0.001)
        p_mat = bpy.data.materials.new(f"Mat_PolaroidImg_{clip_idx:02d}")
        pnt = p_mat.node_tree
        bsdf = pnt.nodes["Principled BSDF"]
        p_img_path = polaroid_imgs[(clip_idx - 1) % len(polaroid_imgs)]
        if p_img_path.exists():
            tc_p = pnt.nodes.new("ShaderNodeTexCoord")
            mp_p = pnt.nodes.new("ShaderNodeMapping")
            mp_p.inputs["Scale"].default_value = (1.3, 1.3, 1.0)
            mp_p.inputs["Location"].default_value = ((clip_idx * 0.17) % 0.5, (clip_idx * 0.23) % 0.5, 0.0)
            pnt.links.new(tc_p.outputs["UV"], mp_p.inputs["Vector"])
            t_node = pnt.nodes.new("ShaderNodeTexImage")
            t_node.image = load_image_safe(p_img_path, "sRGB")
            pnt.links.new(mp_p.outputs["Vector"], t_node.inputs["Vector"])
            hsv_p = pnt.nodes.new("ShaderNodeHueSaturation")
            hsv_p.inputs["Saturation"].default_value = 0.88
            hsv_p.inputs["Value"].default_value = 1.65
            pnt.links.new(t_node.outputs["Color"], hsv_p.inputs["Color"])
            pnt.links.new(hsv_p.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.36
        make_box(f"PolaroidPhoto_{clip_idx:02d}", (0.003, 0.114, 0.118), (-W/2 + 0.036, yy, zz - 0.074), rot=(tilt, 0, 0), mat=p_mat, col=COL_DECO, bevel=0.0)
        clip_idx += 1

    c2 = bpy.data.curves.new(f"TwineSwagR_{row}", "CURVE")
    c2.dimensions = "3D"
    c2.bevel_depth = 0.0028
    sp2 = c2.splines.new("POLY")
    sp2.points.add(13)
    yr0, yr1 = 0.92, 1.84
    z_r0 = z_top - 0.02
    for i in range(14):
        t = i / 13.0
        yy = yr0 + (yr1 - yr0) * t
        zz = z_r0 + 0.04 * t - (sag * 0.85) * 4.0 * t * (1.0 - t)
        sp2.points[i].co = (-W/2 + 0.026, yy, zz, 1.0)
    c2_obj = bpy.data.objects.new(f"TwineSwagR_{row}", c2)
    c2_obj.data.materials.append(MAT_TWINE)
    COL_ARCH.objects.link(c2_obj)
    for tc_pos in (0.28, 0.58, 0.84):
        yy = yr0 + (yr1 - yr0) * tc_pos
        zz = z_r0 + 0.04 * tc_pos - (sag * 0.85) * 4.0 * tc_pos * (1.0 - tc_pos)
        make_box(f"SpareClip_{row}_{tc_pos:.2f}", (0.012, 0.010, 0.042), (-W/2 + 0.034, yy, zz - 0.004), rot=(math.radians(8), 0, 0), mat=MAT_WALNUT, col=COL_DECO, bevel=0.002)

# ---------------------------------------------------------------------------
# 11. UN-CRUSHED RAW_AI TEXTURED GLB HERO PROPS & FURNITURE
# ---------------------------------------------------------------------------
# AI-07: Hunyuan 3D Modern Loveseat Sofa + 2 Pillows + Chunky Knit Throw (warm cocoa-taupe tint, zero speckles!)
import_glb_exact(
    "LIB01_AI_SofaBlanket", RAW_AI / "ai07_sofa_blanket.glb",
    target_loc=(-1.18, -0.44, 0.0), target_rot=(0, 0, math.radians(72)),
    target_max_dim=1.68, col=COL_FURN, tint_rgb=(0.68, 0.57, 0.46), tint_fac=0.52,
    roughness_add=0.24
)

# AI-01: Hunyuan 3D Fluffy Sleeping Cat
import_glb_exact(
    "Hero_AI01_SleepingCat", RAW_AI / "ai01_sleeping_cat_real.glb",
    target_loc=(-1.06, -0.66, 0.365), target_rot=(0, 0, math.radians(52)),
    target_max_dim=0.42, col=COL_HERO, roughness_add=0.18
)

# AI-08: Hunyuan 3D Restrained Neutral Walnut Bed (dark walnut frame + oat duvet + charcoal throw)
import_glb_exact(
    "LIB02_AI_NeutralBed", RAW_AI / "ai08_neutral_bed.glb",
    target_loc=(1.34, -0.86, 0.0), target_rot=(0, 0, -math.pi / 2),
    target_max_dim=2.04, col=COL_FURN, roughness_add=0.18
)

# AI-02: Hunyuan 3D Curved Gooseneck Antique Brass & Translucent Honey-Amber Glass Lamp!
lamp_obj = import_glb_exact(
    "Hero_AI02_GooseneckLamp", RAW_AI / "ai02_gooseneck_lamp.glb",
    target_loc=(DESK_X + 0.44, DESK_Y + 0.04, DESK_H), target_rot=(0, 0, math.radians(-78)),
    target_max_dim=0.48, col=COL_HERO, tint_rgb=(0.56, 0.38, 0.14), tint_fac=0.60, roughness_add=0.08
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

# Warm golden filament bulb inside the translucent honey-amber glass dome (never clips white!)
bulb_world = lamp_obj.matrix_world @ Vector((0.0, -0.208, 0.665))
bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=14, radius=0.036, location=tuple(bulb_world))
bulb_core = bpy.context.active_object
bulb_core.name = "Lamp_GlowingBulbCore"
bulb_core.data.materials.append(MAT_BULB_CORE)
link_obj(bulb_core, COL_HERO)
add_socket("Socket_Lamp_Bulb", (bulb_world.x, bulb_world.y, bulb_world.z - 0.03))

# AI-03: Tripo3D Vintage Suitcase Vinyl Player on Left Windowsill
import_glb_exact(
    "Hero_AI03_VinylPlayer", RAW_AI / "ai03_vinyl_player.glb",
    target_loc=(WX - 0.38, WY - 0.07, WZ - WH/2 + 0.012), target_rot=(0, 0, math.radians(10)),
    target_max_dim=0.34, col=COL_HERO
)

# AI-04: Hunyuan 3D Authentic MaMai Figurine on Bookshelf Bay 2 Pedestal (100% pure PBR face/eyes/hat, ZERO white blowout!)
import_glb_exact(
    "Hero_AI04_MaMai", RAW_AI / "ai04_maimai.glb",
    target_loc=(BS_X + 0.22, BS_Y - 0.04, TOP_STACK_MAIMAI), target_rot=(0, 0, math.radians(-28)),
    target_max_dim=0.20, col=COL_HERO, roughness_add=0.10
)

# AI-05: Tripo3D 35mm Film Canister on Desk Left
import_glb_exact(
    "Hero_AI05_FilmCanister", RAW_AI / "ai05_film_canister.glb",
    target_loc=(DESK_X - 0.48, DESK_Y - 0.04, DESK_H), target_rot=(0, 0, math.radians(18)),
    target_max_dim=0.11, col=COL_HERO
)

def build_open_diary_and_pen(loc):
    parent = bpy.data.objects.new("Hero_AI06_OpenDiary", None)
    parent.location = loc
    parent.rotation_euler = (0, 0, math.radians(10))
    COL_HERO.objects.link(parent)
    cov = make_box("Diary_Cover", (0.42, 0.29, 0.012), (0, 0, 0.006), mat=MAT_LEATHER, col=COL_HERO, bevel=0.004)
    cov.parent = parent
    for side in (-1, 1):
        pg = make_box(f"Diary_Page_{side}", (0.195, 0.27, 0.018), (side * 0.10, 0, 0.018), rot=(0, math.radians(-side * 4.0), 0), mat=MAT_PAPER, col=COL_HERO, bevel=0.004)
        pg.parent = parent
    MAT_PEN = make_pbr_mat("Mat_PenBody", "dark_wood", tint=(0.14, 0.08, 0.05, 1.0), tint_fac=0.85, roughness=0.22, metallic=0.15)
    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.0062, depth=0.155, location=(0.08, -0.02, 0.034), rotation=(math.radians(90), 0, math.radians(-62)))
    pen = bpy.context.active_object
    pen.data.materials.append(MAT_PEN)
    pen.parent = parent
    link_obj(pen, COL_HERO)
    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.0068, depth=0.010, location=(0.08, -0.02, 0.034), rotation=(math.radians(90), 0, math.radians(-62)))
    p_ring = bpy.context.active_object
    p_ring.data.materials.append(MAT_GOLD_ACCENT)
    p_ring.parent = parent
    link_obj(p_ring, COL_HERO)
    bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=0.0055, radius2=0.0008, depth=0.024, location=(0.005, 0.020, 0.033), rotation=(math.radians(-90), 0, math.radians(118)))
    p_nib = bpy.context.active_object
    p_nib.data.materials.append(MAT_GOLD_ACCENT)
    p_nib.parent = parent
    link_obj(p_nib, COL_HERO)
    return parent

build_open_diary_and_pen((DESK_X - 0.04, DESK_Y - 0.06, DESK_H))

# ---------------------------------------------------------------------------
# 12. LIB-03..05: Woven Jute Rug, Coffee Table, Stoneware Mug, Crystal-Clear Cognac Candle Jar
# ---------------------------------------------------------------------------
bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.72, depth=0.014, location=(-0.36, -0.78, 0.007))
rug = bpy.context.active_object
rug.name = "LIB03_BraidedJuteRug"
rug.data.materials.append(MAT_RUG)
link_obj(rug, COL_FURN)

import_glb_exact(
    "LIB03_CoffeeTable", RAW_CC0 / "coffee_table_round_01" / "coffee_table_round_01_1k.gltf",
    target_loc=(-0.36, -0.78, 0.014), target_rot=(0, 0, 0),
    target_dims=(0.54, 0.54, 0.44), col=COL_FURN, override_mat=MAT_WALNUT
)

MUG_X, MUG_Y, TABLE_TOP_Z = -0.46, -0.72, 0.454
mug_mesh = bpy.data.meshes.new("LIB03_CeramicMugMesh")
mug = bpy.data.objects.new("LIB03_CeramicMug", mug_mesh)
COL_DECO.objects.link(mug)
bm_m = bmesh.new()
bmesh.ops.create_cone(bm_m, cap_ends=True, cap_tris=False, segments=32, radius1=0.039, radius2=0.042, depth=0.090)
top_faces_m = [f for f in bm_m.faces if f.normal.z > 0.8]
bmesh.ops.delete(bm_m, geom=top_faces_m, context="FACES")
bm_m.to_mesh(mug_mesh)
bm_m.free()
mug.location = (MUG_X, MUG_Y, TABLE_TOP_Z + 0.045)
sol_m = mug.modifiers.new("Solidify", "SOLIDIFY")
sol_m.thickness = 0.005
sol_m.offset = -1.0
mug.data.materials.append(MAT_CERAMIC_MUG)
for p in mug.data.polygons:
    p.use_smooth = True
bpy.ops.mesh.primitive_torus_add(major_radius=0.025, minor_radius=0.0055, location=(MUG_X - 0.042, MUG_Y, TABLE_TOP_Z + 0.048), rotation=(math.radians(90), 0, math.radians(-25)))
mh = bpy.context.active_object
mh.data.materials.append(MAT_CERAMIC_MUG)
link_obj(mh, COL_DECO)
bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.036, depth=0.004, location=(MUG_X, MUG_Y, TABLE_TOP_Z + 0.078))
cof = bpy.context.active_object
cof.data.materials.append(MAT_COFFEE)
link_obj(cof, COL_DECO)

# LIB03_AmberCapsuleJar: Crystal-clear cognac-amber open-top glass jar + distinct warm golden wax candle & crisp flame!
JAR_X, JAR_Y = -0.26, -0.80
jar_mesh = bpy.data.meshes.new("LIB03_AmberCapsuleJarMesh")
jar = bpy.data.objects.new("LIB03_AmberCapsuleJar", jar_mesh)
COL_DECO.objects.link(jar)
bm_j = bmesh.new()
bmesh.ops.create_cone(bm_j, cap_ends=True, cap_tris=False, segments=36, radius1=0.047, radius2=0.049, depth=0.106)
top_faces_j = [f for f in bm_j.faces if f.normal.z > 0.8]
bmesh.ops.delete(bm_j, geom=top_faces_j, context="FACES")
bm_j.to_mesh(jar_mesh)
bm_j.free()
jar.location = (JAR_X, JAR_Y, TABLE_TOP_Z + 0.053)
sol_j = jar.modifiers.new("Solidify", "SOLIDIFY")
sol_j.thickness = 0.0045
sol_j.offset = -1.0
sol_j.use_even_offset = True
bev_j = jar.modifiers.new("Bevel", "BEVEL")
bev_j.width = 0.0012
bev_j.segments = 2
jar.data.materials.append(MAT_AMBER_JAR_GLASS)
for p in jar.data.polygons:
    p.use_smooth = True

bpy.ops.mesh.primitive_torus_add(major_radius=0.045, minor_radius=0.0042, location=(JAR_X, JAR_Y, TABLE_TOP_Z + 0.106))
jar_lip = bpy.context.active_object
jar_lip.name = "LIB03_AmberJarRim"
jar_lip.data.materials.append(MAT_AMBER_JAR_GLASS)
link_obj(jar_lip, COL_DECO)

bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.024, depth=0.046, location=(JAR_X, JAR_Y, TABLE_TOP_Z + 0.029))
cwax = bpy.context.active_object
cwax.name = "LIB03_InnerCandleWax"
cwax.data.materials.append(MAT_CANDLE_WAX)
link_obj(cwax, COL_DECO)

bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.0085, location=(JAR_X, JAR_Y, TABLE_TOP_Z + 0.062))
cfl = bpy.context.active_object
cfl.name = "LIB03_InnerCandleFlame"
cfl.scale = (0.80, 0.80, 1.75)
cfl.data.materials.append(MAT_CANDLE_FLAME)
link_obj(cfl, COL_DECO)

# Well-proportioned Darkroom Sideboard Props (readable apothecary bottles & vintage camera!)
import_glb_exact(
    "LIB04_AmberBottles", RAW_CC0 / "wine_bottles_01" / "wine_bottles_01_1k.gltf",
    target_loc=(SB_X + 0.02, SB_Y + 0.20, SB_H), target_rot=(0, 0, math.radians(20)),
    target_max_dim=0.35, col=COL_DECO, override_mat=MAT_AMBER_BOTTLE
)
import_glb_exact(
    "LIB04_VintageCamera", RAW_CC0 / "Camera_01" / "Camera_01_1k.gltf",
    target_loc=(SB_X + 0.05, SB_Y - 0.14, SB_H), target_rot=(0, 0, math.radians(65)),
    target_max_dim=0.25, col=COL_DECO
)
import_glb_exact(
    "LIB05_PlantTop", RAW_CC0 / "potted_plant_02" / "potted_plant_02_1k.gltf",
    target_loc=(BS_X - 0.26, BS_Y - 0.02, BS_H), target_rot=(0, 0, 0),
    target_max_dim=0.44, col=COL_DECO
)
import_glb_exact(
    "LIB05_PlantShelf", RAW_CC0 / "potted_plant_01" / "potted_plant_01_1k.gltf",
    target_loc=(BS_X - 0.26, BS_Y - 0.03, 1.794), target_rot=(0, 0, 0),
    target_max_dim=0.20, col=COL_DECO
)
import_glb_exact(
    "LIB05_PlantShelfNiche", RAW_CC0 / "potted_plant_01" / "potted_plant_01_1k.gltf",
    target_loc=(BS_X + 0.04, BS_Y - 0.05, 1.074), target_rot=(0, 0, math.radians(45)),
    target_max_dim=0.14, col=COL_DECO
)

# ---------------------------------------------------------------------------
# 13. "微醺 (Tipsy Warm-Amber)" Lights — Decoupled from Glass Camera/Transmission Rays!
# ---------------------------------------------------------------------------
def add_light(name, ltype, loc, energy, color, radius=0.12, rot=(0, 0, 0), size=0.4):
    ld = bpy.data.lights.new(name, type=ltype)
    ld.energy = energy
    ld.color = color
    if ltype == "POINT":
        ld.shadow_soft_size = radius
    elif ltype == "AREA":
        ld.size = size
    lo = bpy.data.objects.new(name, ld)
    lo.location = loc
    lo.rotation_euler = rot
    # Always hide light primitives from direct camera/glossy/transmission rays so glass fixtures NEVER blow out white!
    lo.visible_camera = False
    lo.visible_glossy = False
    lo.visible_transmission = False
    COL_LIGHTS.objects.link(lo)
    return lo

# 1. Primary Hero Desk Lamp Pool (rich 2400K golden-amber, placed just below dome rim so stem stays rich bronze!)
bulb_pos = bpy.data.objects["Socket_Lamp_Bulb"].location
add_light("Light_DeskLamp_Core", "POINT", (bulb_pos.x - 0.03, bulb_pos.y - 0.02, bulb_pos.z - 0.05), 42.0, (1.0, 0.52, 0.14), radius=0.11)
add_light("Light_Desk_WarmPool", "AREA", (DESK_X + 0.18, DESK_Y - 0.16, DESK_H + 0.38), 11.0, (1.0, 0.58, 0.20), rot=(math.radians(24), 0, 0), size=0.75)

# 2. Bedside Wall Sconce + Frosted Transom + Soft Bed Reading Spill
add_light("Light_BedSconce", "POINT", (W/2 - 0.22, NS_Y, 1.52), 20.0, (1.0, 0.56, 0.18), radius=0.14)
add_light("Light_BedSoftSpill", "AREA", (1.28, -0.78, 1.65), 10.5, (1.0, 0.62, 0.26), rot=(math.radians(15), math.radians(20), 0), size=1.35)
add_light("Light_DoorTransom", "AREA", (W/2 - 0.16, DY, 2.25), 10.0, (1.0, 0.60, 0.22), rot=(0, math.radians(90), 0), size=0.52)

# 3. Darkroom Sideboard Mini Nightlight + Polaroid Wall Grazing Warmth
add_light("Light_DarkroomNightlight", "POINT", (SB_X + 0.16, SB_Y + 0.56, SB_H + 0.16), 20.0, (1.0, 0.56, 0.16), radius=0.12)
add_light("Light_SideboardSoftFill", "AREA", (-1.36, 0.14, 1.44), 15.0, (1.0, 0.64, 0.30), rot=(0, math.radians(-68), 0), size=1.25)

# 4. Coffee Table Open-Top Amber Candle Jar + Cozy Sofa/Cat Kiss
add_light("Light_CoffeeJar", "POINT", (JAR_X, JAR_Y, TABLE_TOP_Z + 0.09), 19.0, (1.0, 0.58, 0.14), radius=0.07)
add_light("Light_SofaCatWarmKiss", "AREA", (-0.58, -0.48, 1.32), 12.0, (1.0, 0.66, 0.32), rot=(math.radians(28), math.radians(-35), 0), size=1.10)

# 5. Bookshelf Gentle Grazing Fill + Subtle MaMai Hat-Rim Glow (NEVER overexposes MaMai!)
add_light("Light_BookshelfFrontGraze", "AREA", (BS_X, BS_Y - 0.48, 1.46), 14.5, (1.0, 0.64, 0.28), rot=(math.radians(-78), 0, 0), size=0.90)
add_light("Light_MaMaiUnderHat", "POINT", (BS_X + 0.18, BS_Y - 0.12, TOP_STACK_MAIMAI + 0.15), 3.0, (1.0, 0.62, 0.20), radius=0.09)

# 6. Subtle cool moonlight kiss from North Window + Gentle Warm Ceiling/Rafter Kiss
add_light("Light_WindowMoonFill", "AREA", (WX, D/2 + 0.45, 1.75), 6.0, (0.38, 0.52, 0.88), rot=(math.radians(72), 0, math.radians(180)), size=1.0)
add_light("Light_WarmRoomBounce1", "AREA", (0.0, 0.0, 2.45), 5.0, (1.0, 0.60, 0.26), rot=(0, 0, 0), size=2.8)
add_light("Light_WarmCeilingRafters", "AREA", (0.0, 0.30, 2.15), 3.8, (1.0, 0.58, 0.22), rot=(math.radians(180), 0, 0), size=2.8)

# ---------------------------------------------------------------------------
# 14. Restrained 2400K Golden Fog-Glow / Halation (Rich Amber, Zero Milky Pink!)
# ---------------------------------------------------------------------------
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
    # Weight strictly by warm orange-gold tint so bloom NEVER looks milky or pinkish!
    warm_src = lum[..., None] * mask[..., None] * np.array([1.0, 0.56, 0.14], dtype=np.float32)

    mdim = float(min(w, h))
    g1 = _blur1d(_blur1d(warm_src, mdim * 0.012, 0), mdim * 0.012, 1)
    g2 = _blur1d(_blur1d(warm_src, mdim * 0.032, 0), mdim * 0.032, 1)
    g3 = _blur1d(_blur1d(warm_src, mdim * 0.072, 0), mdim * 0.072, 1)
    bloom = 0.40 * g1 + 0.36 * g2 + 0.24 * g3

    blended = 1.0 - (1.0 - rgb) * (1.0 - np.clip(bloom * 0.26, 0.0, 0.45))
    yy, xx = np.meshgrid(np.linspace(-1.0, 1.0, h, dtype=np.float32), np.linspace(-1.0, 1.0, w, dtype=np.float32), indexing="ij")
    r2 = 0.5 * (xx * xx + yy * yy)
    vig = (1.0 - 0.06 * (r2 ** 1.4))[..., None]
    out_rgb = np.clip(blended * vig, 0.0, 1.0)

    out_buf = np.concatenate([out_rgb, buf[..., 3:4]], axis=-1)
    img.pixels[:] = out_buf.ravel().tolist()
    img.filepath_raw = str(png_path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)

# ---------------------------------------------------------------------------
# 15. Save Master .blend & Render All 4 Verification Cameras
# ---------------------------------------------------------------------------
blend_path = BLENDER_DIR / "room_master.blend"
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))

def aim_camera(name, loc, target, lens=26.0):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens
    co = bpy.data.objects.new(name, cd)
    co.location = loc
    co.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    COL_CAMS.objects.link(co)
    return co

CAM_SPECS = [
    ("render_01_overview.png", (1280, 720), (-0.25, -4.25, 3.02), (0.05, 0.35, 0.98), 28.0, True),
    ("render_02_north_desk.png", (648, 1152), (-0.98, 0.52, 1.40), (-0.12, 1.72, 1.20), 21.0, False),
    ("render_03_west_sofa_darkroom.png", (648, 1152), (0.94, -1.06, 1.44), (-1.22, -0.14, 0.92), 20.0, False),
    ("render_04_east_bookshelf_door_bed.png", (648, 1152), (-0.98, -0.78, 1.42), (1.42, 0.56, 1.18), 20.0, False),
]

for fname, (rx, ry), loc, tgt, lens, cutaway in CAM_SPECS:
    WALL_SOUTH.hide_render = cutaway
    CEILING.hide_render = cutaway
    cam = aim_camera(f"Cam_{fname}", loc, tgt, lens=lens)
    scene.camera = cam
    scene.render.resolution_x = rx
    scene.render.resolution_y = ry
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    out_p = RENDERS_DIR / fname
    scene.render.filepath = str(out_p)
    bpy.ops.render.render(write_still=True)
    apply_golden_halation(out_p)
    print(f"RENDER_PASS6B_OK: {out_p}", flush=True)

WALL_SOUTH.hide_render = False
CEILING.hide_render = False
bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
print("ALL_RENDERS_PASS6B_COMPLETE", flush=True)
