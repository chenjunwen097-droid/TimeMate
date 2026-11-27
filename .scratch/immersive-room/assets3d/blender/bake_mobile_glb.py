import math
from pathlib import Path
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix

WORKSPACE = Path(r"c:\Users\junwen\Documents\ChatGPT\TimeMate-Antigravity-2026-11-20\TimeMate-Antigravity-Workspace")
ROOT = WORKSPACE / ".scratch" / "immersive-room"
ASSETS = ROOT / "assets3d"
RAW_AI = ASSETS / "raw_ai"
RAW_CC0 = ASSETS / "raw_cc0"
TEX_CC0 = ASSETS / "textures_cc0"
BLENDER_DIR = ASSETS / "blender"
BAKED_AI_DIR = ASSETS / "baked_mobile_ai"
MOBILE_ROOM_ASSETS = WORKSPACE / "apps" / "mobile" / "assets" / "room"

BAKED_AI_DIR.mkdir(parents=True, exist_ok=True)
MOBILE_ROOM_ASSETS.mkdir(parents=True, exist_ok=True)

# ---------------------------------------------------------------------------
# Helpers: Color-Space & Procedural Texture Pre-Baking for 100% Native glTF 2.0
# ---------------------------------------------------------------------------
def add_rgba_mix(nt, blend_type="MIX", factor=0.5, col_a=(1, 1, 1, 1), col_b=(1, 1, 1, 1)):
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = blend_type
    mix.inputs[0].default_value = factor
    mix.inputs[6].default_value = col_a
    mix.inputs[7].default_value = col_b
    return mix, mix.inputs[0], mix.inputs[6], mix.inputs[7], mix.outputs[2]

def _resize_nn_or_bilinear(arr, out_h, out_w):
    in_h, in_w, c = arr.shape
    if in_h == out_h and in_w == out_w:
        return arr
    ys = np.linspace(0, in_h - 1, out_h, dtype=np.float32)
    xs = np.linspace(0, in_w - 1, out_w, dtype=np.float32)
    y0 = np.floor(ys).astype(np.int32)
    x0 = np.floor(xs).astype(np.int32)
    y1 = np.minimum(y0 + 1, in_h - 1)
    x1 = np.minimum(x0 + 1, in_w - 1)
    wy = (ys - y0)[:, None, None]
    wx = (xs - x0)[None, :, None]
    top = arr[y0][:, x0] * (1.0 - wx) + arr[y0][:, x1] * wx
    bot = arr[y1][:, x0] * (1.0 - wx) + arr[y1][:, x1] * wx
    return top * (1.0 - wy) + bot * wy

def save_numpy_png(arr_rgba_srgb, out_path: Path, colorspace="sRGB"):
    h, w, _ = arr_rgba_srgb.shape
    img = bpy.data.images.new(out_path.stem, width=w, height=h, alpha=True)
    img.pixels[:] = np.clip(arr_rgba_srgb, 0.0, 1.0).astype(np.float32).ravel().tolist()
    img.filepath_raw = str(out_path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    loaded = bpy.data.images.load(str(out_path), check_existing=True)
    try:
        loaded.colorspace_settings.name = colorspace
    except Exception:
        pass
    return loaded

def prebake_pbr_albedo(out_name, slug, tint_rgba, tint_fac=0.78, sat=0.38, val=0.75, size=512):
    out_p = BAKED_AI_DIR / f"{out_name}.png"
    diff_p = None
    for ext in ("jpg", "png"):
        cand = TEX_CC0 / slug / f"{slug}_Diffuse.{ext}"
        if cand.exists():
            diff_p = cand
            break
    if diff_p is None:
        arr = np.ones((64, 64, 4), dtype=np.float32) * np.array(tint_rgba, dtype=np.float32)
        return save_numpy_png(arr, out_p, "sRGB")

    src = bpy.data.images.load(str(diff_p), check_existing=False)
    sw, sh = src.size
    buf = np.array(src.pixels[:], dtype=np.float32).reshape((sh, sw, 4))
    bpy.data.images.remove(src)
    buf = _resize_nn_or_bilinear(buf, size, size)
    rgb = buf[..., :3]
    # Approximate HSV saturation & value adjustment in sRGB
    lum = (0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2])[..., None]
    rgb_sat = np.clip((lum + (rgb - lum) * sat) * val, 0.0, 1.0)
    tint_rgb = np.array(tint_rgba[:3], dtype=np.float32)
    mixed = rgb_sat * ((1.0 - tint_fac) + tint_fac * tint_rgb)
    rgba = np.concatenate([np.clip(mixed, 0.0, 1.0), np.ones((size, size, 1), dtype=np.float32)], axis=-1)
    return save_numpy_png(rgba, out_p, "sRGB")

def prebake_normal_map(out_name, slug, size=512):
    out_p = BAKED_AI_DIR / f"{out_name}_nor.png"
    nor_p = None
    for ext in ("jpg", "png"):
        cand = TEX_CC0 / slug / f"{slug}_nor_gl.{ext}"
        if cand.exists():
            nor_p = cand
            break
    if nor_p is None:
        return None
    src = bpy.data.images.load(str(nor_p), check_existing=False)
    sw, sh = src.size
    buf = np.array(src.pixels[:], dtype=np.float32).reshape((sh, sw, 4))
    bpy.data.images.remove(src)
    buf = _resize_nn_or_bilinear(buf, size, size)
    return save_numpy_png(buf, out_p, "Non-Color")

def prebake_jute_rug_tex(size=512):
    out_p = BAKED_AI_DIR / "tex_jute_rug.png"
    yy, xx = np.meshgrid(np.linspace(-1.0, 1.0, size, dtype=np.float32), np.linspace(-1.0, 1.0, size, dtype=np.float32), indexing="ij")
    r = np.sqrt(xx * xx + yy * yy)
    ang = np.arctan2(yy, xx)
    wobble = 0.025 * np.sin(ang * 7.0) + 0.015 * np.cos(ang * 13.0 + r * 18.0)
    rings = 0.5 + 0.5 * np.sin((r + wobble) * 34.0 * math.pi)
    braid = 0.85 + 0.15 * np.sin(ang * 90.0 + r * 120.0)
    col_a = np.array([0.24, 0.165, 0.098], dtype=np.float32)
    col_b = np.array([0.44, 0.325, 0.198], dtype=np.float32)
    rgb = (col_a * (1.0 - rings[..., None]) + col_b * rings[..., None]) * braid[..., None]
    rgba = np.concatenate([np.clip(rgb, 0.0, 1.0), np.ones((size, size, 1), dtype=np.float32)], axis=-1)
    return save_numpy_png(rgba, out_p, "sRGB")

def prebake_frosted_vignette_tex(out_name, center_rgb, edge_rgb, size=256):
    out_p = BAKED_AI_DIR / f"{out_name}.png"
    yy, xx = np.meshgrid(np.linspace(-1.0, 1.0, size, dtype=np.float32), np.linspace(-1.0, 1.0, size, dtype=np.float32), indexing="ij")
    dist = np.clip(np.sqrt(xx * xx * 0.85 + yy * yy * 0.85), 0.0, 1.0) ** 1.35
    rng = np.random.default_rng(42)
    grain = 0.94 + 0.06 * rng.random((size, size, 1), dtype=np.float32)
    ca = np.array(center_rgb, dtype=np.float32)
    cb = np.array(edge_rgb, dtype=np.float32)
    rgb = (ca * (1.0 - dist[..., None]) + cb * dist[..., None]) * grain
    rgba = np.concatenate([np.clip(rgb, 0.0, 1.0), np.ones((size, size, 1), dtype=np.float32)], axis=-1)
    return save_numpy_png(rgba, out_p, "sRGB")

# ---------------------------------------------------------------------------
# PHASE 5.1: Decimate + Smart UV Project (margin=0.02) + Selected-to-Active AI Bake
# ---------------------------------------------------------------------------
AI_BAKE_SPECS = [
    ("ai07_sofa_blanket.glb", 4800, 1024, (0.68, 0.57, 0.46), 0.52),
    ("ai08_neutral_bed.glb", 4600, 1024, None, 0.0),
    ("ai01_sleeping_cat_real.glb", 2400, 512, None, 0.0),
    ("ai02_gooseneck_lamp.glb", 2000, 512, (0.56, 0.38, 0.14), 0.60),
    ("ai03_vinyl_player.glb", 1600, 512, None, 0.0),
    ("ai04_maimai.glb", 1800, 512, None, 0.0),
    ("ai05_film_canister.glb", 800, 256, None, 0.0),
]

for fname, target_faces, tex_sz, tint_rgb, tint_fac in AI_BAKE_SPECS:
    out_glb = BAKED_AI_DIR / fname
    out_png = BAKED_AI_DIR / f"{Path(fname).stem}_albedo.png"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scn = bpy.context.scene
    scn.render.engine = "CYCLES"
    scn.cycles.device = "CPU"
    scn.cycles.samples = 1
    scn.view_settings.view_transform = "Standard"

    bpy.ops.import_scene.gltf(filepath=str(RAW_AI / fname))
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    high = bpy.context.view_layer.objects.active
    high.name = "HighPoly_Src"
    high.parent = None
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in list(bpy.data.objects):
        if o != high:
            bpy.data.objects.remove(o, do_unlink=True)

    # Convert HighPoly materials to pure 1.0 Emission of Base Color (+ optional tint)
    for mat in high.data.materials:
        if mat and mat.node_tree:
            nt = mat.node_tree
            out_n = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
            bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if out_n and bsdf:
                em = nt.nodes.new("ShaderNodeEmission")
                em.inputs["Strength"].default_value = 1.0
                inp = bsdf.inputs["Base Color"]
                if inp.is_linked:
                    src_sock = inp.links[0].from_socket
                    if tint_rgb is not None:
                        _, _, sa, _, sres = add_rgba_mix(nt, "MULTIPLY", tint_fac, col_b=(*tint_rgb, 1.0))
                        nt.links.new(src_sock, sa)
                        nt.links.new(sres, em.inputs["Color"])
                    else:
                        nt.links.new(src_sock, em.inputs["Color"])
                else:
                    em.inputs["Color"].default_value = inp.default_value
                nt.links.new(em.outputs["Emission"], out_n.inputs["Surface"])

    # Duplicate -> Decimate -> Clean Smart UV Project (island_margin=0.02)
    low = high.copy()
    low.data = high.data.copy()
    low.name = Path(fname).stem
    scn.collection.objects.link(low)
    bpy.ops.object.select_all(action="DESELECT")
    low.select_set(True)
    bpy.context.view_layer.objects.active = low

    # Clear fragmented UV seams & weld duplicate seam vertices FIRST so Decimate hits exact low-poly target!
    while low.data.uv_layers:
        low.data.uv_layers.remove(low.data.uv_layers[0])
    bm_weld = bmesh.new()
    bm_weld.from_mesh(low.data)
    bmesh.ops.remove_doubles(bm_weld, verts=bm_weld.verts, dist=0.00025)
    bmesh.ops.triangulate(bm_weld, faces=bm_weld.faces)
    bm_weld.to_mesh(low.data)
    bm_weld.free()

    cur_faces = len(low.data.polygons)
    if cur_faces > target_faces:
        dec = low.modifiers.new("DecimateMobile", "DECIMATE")
        dec.decimate_type = "COLLAPSE"
        dec.ratio = max(0.0005, float(target_faces) / float(cur_faces))
        bpy.ops.object.modifier_apply(modifier=dec.name)

    for p in low.data.polygons:
        p.use_smooth = True

    low.data.uv_layers.new(name="UVMap")

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.02, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode="OBJECT")

    bake_img = bpy.data.images.new(f"Bake_{low.name}", width=tex_sz, height=tex_sz, alpha=False)
    low_mat = bpy.data.materials.new(f"Mat_{low.name}_Mobile")
    lnt = low_mat.node_tree
    lnt.nodes.clear()
    l_out = lnt.nodes.new("ShaderNodeOutputMaterial")
    l_bsdf = lnt.nodes.new("ShaderNodeBsdfPrincipled")
    if "lamp" in fname:
        l_bsdf.inputs["Metallic"].default_value = 0.85
        l_bsdf.inputs["Roughness"].default_value = 0.32
    elif "vinyl" in fname or "canister" in fname:
        l_bsdf.inputs["Roughness"].default_value = 0.48
    else:
        l_bsdf.inputs["Roughness"].default_value = 0.82
    l_img = lnt.nodes.new("ShaderNodeTexImage")
    l_img.image = bake_img
    l_img.select = True
    lnt.nodes.active = l_img
    lnt.links.new(l_img.outputs["Color"], l_bsdf.inputs["Base Color"])
    lnt.links.new(l_bsdf.outputs["BSDF"], l_out.inputs["Surface"])

    low.data.materials.clear()
    low.data.materials.append(low_mat)

    scn.render.bake.use_selected_to_active = True
    scn.render.bake.cage_extrusion = 0.028
    scn.render.bake.max_ray_distance = 0.075
    scn.render.bake.margin = 8
    scn.render.bake.margin_type = "EXTEND"

    bpy.ops.object.select_all(action="DESELECT")
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    bpy.ops.object.bake(type="EMIT")

    bake_img.filepath_raw = str(out_png)
    bake_img.file_format = "PNG"
    bake_img.save()

    bpy.data.objects.remove(high, do_unlink=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_glb),
        export_format="GLB",
        export_image_format="AUTO",
        export_yup=True,
    )
    print(f"BAKED_AI_OK: {fname} -> {len(low.data.polygons)} tris ({tex_sz}x{tex_sz})", flush=True)

# ---------------------------------------------------------------------------
# PHASE 5.2: Build Full Mobile Master Room + Bake 2048x2048 Cycles Lightmap -> GLB
# ---------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 64
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 6
scene.cycles.diffuse_bounces = 4
scene.cycles.glossy_bounces = 3
scene.cycles.transmission_bounces = 6
scene.cycles.transparent_max_bounces = 6
scene.cycles.sample_clamp_indirect = 7.0

world = bpy.data.worlds.new("TipsyNightWorld")
scene.world = world
bg = world.node_tree.nodes.get("Background")
if bg:
    bg.inputs["Color"].default_value = (0.010, 0.007, 0.005, 1.0)
    bg.inputs["Strength"].default_value = 0.06

def get_col(name):
    col = bpy.data.collections.new(name)
    scene.collection.children.link(col)
    return col

COL_EXPORT = get_col("RoomExport")
COL_LIGHTS = get_col("BakeLightsOnly")

def link_obj(obj, col=COL_EXPORT):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)

def add_socket(name, loc, rot=(0.0, 0.0, 0.0)):
    emp = bpy.data.objects.new(name, None)
    emp.empty_display_type = "PLAIN_AXES"
    emp.empty_display_size = 0.08
    emp.location = loc
    emp.rotation_euler = rot
    COL_EXPORT.objects.link(emp)
    return emp

def make_gltf_pbr(name, albedo_img=None, base_col=(1, 1, 1, 1), normal_img=None, normal_str=0.32,
                  roughness=0.56, metallic=0.0, emission_img=None, emission_col=None, emission_str=0.0,
                  alpha=1.0):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = base_col
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 0.999:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
    if albedo_img is not None:
        t_node = nt.nodes.new("ShaderNodeTexImage")
        t_node.image = albedo_img
        nt.links.new(t_node.outputs["Color"], bsdf.inputs["Base Color"])
    if normal_img is not None:
        n_tex = nt.nodes.new("ShaderNodeTexImage")
        n_tex.image = normal_img
        n_map = nt.nodes.new("ShaderNodeNormalMap")
        n_map.inputs["Strength"].default_value = normal_str
        nt.links.new(n_tex.outputs["Color"], n_map.inputs["Color"])
        nt.links.new(n_map.outputs["Normal"], bsdf.inputs["Normal"])
    if emission_img is not None:
        e_tex = nt.nodes.new("ShaderNodeTexImage")
        e_tex.image = emission_img
        nt.links.new(e_tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission_str
    elif emission_col is not None and emission_str > 0.0:
        bsdf.inputs["Emission Color"].default_value = emission_col
        bsdf.inputs["Emission Strength"].default_value = emission_str
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat

# Pre-bake clean 512x512 glTF-native PBR textures
IMG_WALL = prebake_pbr_albedo("tex_wall_plaster", "painted_plaster_wall", (0.19, 0.165, 0.140, 1.0), tint_fac=0.86, sat=0.45, val=0.84, size=512)
IMG_WALL_NOR = prebake_normal_map("tex_wall_plaster", "painted_plaster_wall", size=512)
IMG_CEIL = prebake_pbr_albedo("tex_ceil_plaster", "painted_plaster_wall", (0.24, 0.205, 0.170, 1.0), tint_fac=0.84, sat=0.45, val=0.86, size=256)
IMG_FLOOR = prebake_pbr_albedo("tex_walnut_floor", "wood_floor", (0.20, 0.132, 0.082, 1.0), tint_fac=0.82, sat=0.42, val=0.80, size=512)
IMG_FLOOR_NOR = prebake_normal_map("tex_walnut_floor", "wood_floor", size=512)
IMG_WALNUT = prebake_pbr_albedo("tex_walnut_light", "dark_wood", (0.37, 0.260, 0.170, 1.0), tint_fac=0.78, sat=0.36, val=0.76, size=512)
IMG_WALNUT_NOR = prebake_normal_map("tex_walnut_light", "dark_wood", size=512)
IMG_WALNUT_DARK = prebake_pbr_albedo("tex_walnut_dark", "dark_wood", (0.26, 0.180, 0.118, 1.0), tint_fac=0.82, sat=0.34, val=0.72, size=512)
IMG_LEATHER = prebake_pbr_albedo("tex_leather", "dark_wood", (0.25, 0.125, 0.072, 1.0), tint_fac=0.86, sat=0.40, val=0.74, size=256)
IMG_OAT_BOX = prebake_pbr_albedo("tex_oat_box", "fabric_pattern_07", (0.48, 0.41, 0.33, 1.0), tint_fac=0.84, sat=0.45, val=0.82, size=256)
IMG_DARK_BOX = prebake_pbr_albedo("tex_dark_box", "fabric_pattern_07", (0.19, 0.18, 0.17, 1.0), tint_fac=0.88, sat=0.35, val=0.78, size=256)
IMG_RUG = prebake_jute_rug_tex(size=512)
IMG_TRANSOM = prebake_frosted_vignette_tex("tex_frosted_transom", (0.98, 0.66, 0.24), (0.56, 0.24, 0.04), size=256)
IMG_SCONCE = prebake_frosted_vignette_tex("tex_frosted_sconce", (1.0, 0.68, 0.26), (0.62, 0.28, 0.06), size=256)
IMG_NIGHTLIGHT = prebake_frosted_vignette_tex("tex_frosted_nightlight", (1.0, 0.62, 0.20), (0.64, 0.24, 0.04), size=128)

MAT_WALL = make_gltf_pbr("Mat_WallPlaster", IMG_WALL, normal_img=IMG_WALL_NOR, normal_str=0.35, roughness=0.92)
MAT_CEIL = make_gltf_pbr("Mat_Ceiling", IMG_CEIL, roughness=0.92)
MAT_FLOOR = make_gltf_pbr("Mat_WalnutFloor", IMG_FLOOR, normal_img=IMG_FLOOR_NOR, normal_str=0.38, roughness=0.48)
MAT_WALNUT = make_gltf_pbr("Mat_Walnut", IMG_WALNUT, normal_img=IMG_WALNUT_NOR, normal_str=0.30, roughness=0.55)
MAT_WALNUT_DARK = make_gltf_pbr("Mat_WalnutDark", IMG_WALNUT_DARK, normal_img=IMG_WALNUT_NOR, normal_str=0.30, roughness=0.58)
MAT_RUG = make_gltf_pbr("Mat_JuteRug", IMG_RUG, roughness=0.94)
MAT_BRASS = make_gltf_pbr("Mat_Brass", base_col=(0.66, 0.47, 0.19, 1.0), roughness=0.28, metallic=0.90)
MAT_GOLD_ACCENT = make_gltf_pbr("Mat_GoldAccent", base_col=(0.78, 0.58, 0.23, 1.0), roughness=0.22, metallic=0.94)
MAT_CERAMIC_MUG = make_gltf_pbr("Mat_CeramicMug", base_col=(0.40, 0.33, 0.26, 1.0), roughness=0.52)
MAT_COFFEE = make_gltf_pbr("Mat_DarkCoffee", base_col=(0.04, 0.02, 0.01, 1.0), roughness=0.08)
MAT_PAPER = make_gltf_pbr("Mat_WarmPaper", base_col=(0.68, 0.59, 0.46, 1.0), roughness=0.88)
MAT_POLAROID_CARD = make_gltf_pbr("Mat_PolaroidBorder", base_col=(0.76, 0.69, 0.58, 1.0), roughness=0.78)
MAT_LEATHER = make_gltf_pbr("Mat_LeatherDiary", IMG_LEATHER, roughness=0.52)
MAT_TWINE = make_gltf_pbr("Mat_Twine", base_col=(0.50, 0.38, 0.24, 1.0), roughness=0.94)
MAT_OAT_BOX = make_gltf_pbr("Mat_OatBox", IMG_OAT_BOX, roughness=0.92)
MAT_DARK_BOX = make_gltf_pbr("Mat_DarkBox", IMG_DARK_BOX, roughness=0.92)

MAT_TRANSOM = make_gltf_pbr("Mat_FrostedTransom", IMG_TRANSOM, roughness=0.65, emission_img=IMG_TRANSOM, emission_str=0.85)
MAT_SCONCE_GLOW = make_gltf_pbr("Mat_SconceGlow", IMG_SCONCE, roughness=0.60, emission_img=IMG_SCONCE, emission_str=0.95)
MAT_NIGHTLIGHT = make_gltf_pbr("Mat_Nightlight", IMG_NIGHTLIGHT, roughness=0.55, emission_img=IMG_NIGHTLIGHT, emission_str=1.05)

# Translucent honey-amber glass materials (alphaMode=BLEND for zero-overhead 60fps mobile WebGL2!)
MAT_GLASS_WIN = make_gltf_pbr("Mat_WindowArchGlass", base_col=(0.72, 0.82, 0.96, 1.0), roughness=0.06, alpha=0.08)
MAT_GLASS_WIN.use_backface_culling = False
MAT_LAMP_AMBER_DOME = make_gltf_pbr(
    "Mat_LampAmberDome", base_col=(0.96, 0.62, 0.06, 1.0), roughness=0.12,
    emission_col=(1.0, 0.62, 0.06, 1.0), emission_str=0.45, alpha=0.64
)
MAT_AMBER_JAR_GLASS = make_gltf_pbr(
    "Mat_AmberJarGlass", base_col=(0.94, 0.60, 0.06, 1.0), roughness=0.08,
    emission_col=(0.98, 0.58, 0.05, 1.0), emission_str=0.14, alpha=0.48
)
MAT_AMBER_BOTTLE = make_gltf_pbr(
    "Mat_DarkroomAmberBottle", base_col=(0.48, 0.16, 0.02, 1.0), roughness=0.08,
    emission_col=(0.75, 0.26, 0.03, 1.0), emission_str=0.06, alpha=0.72
)
MAT_CANDLE_WAX = make_gltf_pbr("Mat_CandleWax", base_col=(0.98, 0.72, 0.20, 1.0), roughness=0.40, emission_col=(1.0, 0.68, 0.12, 1.0), emission_str=1.2)
MAT_CANDLE_FLAME = make_gltf_pbr("Mat_CandleFlame", base_col=(1.0, 0.88, 0.38, 1.0), roughness=0.15, emission_col=(1.0, 0.84, 0.28, 1.0), emission_str=2.6)
MAT_BULB_CORE = make_gltf_pbr("Mat_BulbCore", base_col=(1.0, 0.84, 0.32, 1.0), roughness=0.20, emission_col=(1.0, 0.78, 0.20, 1.0), emission_str=1.9)

LIGHTMAP_CANDIDATES = []

def make_box(name, size, loc, rot=(0, 0, 0), mat=None, bevel=0.005, segments=2,
             uv_scale=1.2, uv_rot90=False, receive_lm=True):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    COL_EXPORT.objects.link(obj)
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
                u, vv = v.x * uv_scale, v.y * uv_scale
            elif abs(n.x) > 0.7:
                u, vv = v.y * uv_scale, v.z * uv_scale
            else:
                u, vv = v.x * uv_scale, v.z * uv_scale
            uv_layer.data[loop_idx].uv = (-vv, u) if uv_rot90 else (u, vv)
    if mat:
        obj.data.materials.append(mat)
    for p in mesh.polygons:
        p.use_smooth = True
    if receive_lm:
        LIGHTMAP_CANDIDATES.append(obj)
    return obj

def import_glb_mobile(name, gltf_path: Path, target_loc, target_rot=(0, 0, 0),
                      target_max_dim=None, target_dims=None, override_mat=None,
                      max_tris=None, receive_lm=True):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(gltf_path))
    imported = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in imported if o.type == "MESH"]
    parent = bpy.data.objects.new(name, None)
    COL_EXPORT.objects.link(parent)
    for o in imported:
        link_obj(o, COL_EXPORT)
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
    bpy.context.view_layer.update()

    # Join CC0 prop sub-meshes into a single named mesh and weld+decimate cleanly to hit max_tris!
    if len(meshes) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for m in meshes:
            m.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
        meshes = [bpy.context.view_layer.objects.active]

    for m in meshes:
        m.name = f"{name}_Mesh"
        bm_c = bmesh.new()
        bm_c.from_mesh(m.data)
        bmesh.ops.remove_doubles(bm_c, verts=bm_c.verts, dist=0.0008)
        bmesh.ops.triangulate(bm_c, faces=bm_c.faces)
        bm_c.to_mesh(m.data)
        bm_c.free()
        total_f = len(m.data.polygons)
        if max_tris and total_f > max_tris:
            bpy.ops.object.select_all(action="DESELECT")
            m.select_set(True)
            bpy.context.view_layer.objects.active = m
            dec = m.modifiers.new("DecCC0", "DECIMATE")
            dec.ratio = max(0.03, float(max_tris) / float(total_f))
            bpy.ops.object.modifier_apply(modifier=dec.name)
            # Second-pass planar/vertex merge if leaf cards blocked collapse
            if len(m.data.polygons) > max_tris * 1.6:
                bm_c2 = bmesh.new()
                bm_c2.from_mesh(m.data)
                bmesh.ops.remove_doubles(bm_c2, verts=bm_c2.verts, dist=0.006)
                bm_c2.to_mesh(m.data)
                bm_c2.free()
                dec2 = m.modifiers.new("DecCC0_2", "DECIMATE")
                dec2.ratio = max(0.05, float(max_tris) / max(len(m.data.polygons), 1))
                bpy.ops.object.modifier_apply(modifier=dec2.name)
        for p in m.data.polygons:
            p.use_smooth = True
        if override_mat is not None:
            m.data.materials.clear()
            m.data.materials.append(override_mat)
        else:
            # Strip heavy 1k normal/roughness maps on tiny 20cm CC0 shelf/sideboard props & downscale diffuse to 256x256 RGBA!
            for mat in m.data.materials:
                if mat and mat.node_tree:
                    nt = mat.node_tree
                    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
                    if bsdf:
                        for sock_nm in ("Normal", "Roughness", "Metallic"):
                            if sock_nm in bsdf.inputs:
                                for lk in list(bsdf.inputs[sock_nm].links):
                                    nt.links.remove(lk)
                        # Remove KHR_materials_transmission on tiny alarm clock glass lens so mobile stays single-pass!
                        if "Transmission Weight" in bsdf.inputs:
                            bsdf.inputs["Transmission Weight"].default_value = 0.0
                    for tn in [n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image]:
                        im = tn.image
                        iw, ih = im.size
                        if iw > 256 or ih > 256 or im.channels != 4:
                            ibuf = _resize_nn_or_bilinear(np.array(im.pixels[:], dtype=np.float32).reshape((ih, iw, 4)), 256, 256)
                            tn.image = save_numpy_png(ibuf, BAKED_AI_DIR / f"cc0_256_{im.name.replace('.', '_')}.png", "sRGB")
        if receive_lm:
            LIGHTMAP_CANDIDATES.append(m)
    return parent

# --- Architecture & Furniture (Exact Gate 3 Coordinates!) ---
W, D, H = 4.60, 4.20, 2.95
WALL_T = 0.14

make_box("Floor_Walnut", (W + 0.1, D + 0.1, 0.08), (0, 0, -0.04), mat=MAT_FLOOR, bevel=0.0, uv_scale=0.65)
make_box("Wall_North_L", (1.30, WALL_T, H), (-1.65, D/2 + WALL_T/2, H/2), mat=MAT_WALL, bevel=0.003, uv_scale=0.8)
make_box("Wall_North_R", (2.00, WALL_T, H), (1.30, D/2 + WALL_T/2, H/2), mat=MAT_WALL, bevel=0.003, uv_scale=0.8)
make_box("Wall_North_Bot", (1.30, WALL_T, 0.90), (-0.35, D/2 + WALL_T/2, 0.45), mat=MAT_WALL, bevel=0.003, uv_scale=0.8)
make_box("Wall_North_Top", (1.30, WALL_T, H - 2.46), (-0.35, D/2 + WALL_T/2, 2.46 + (H - 2.46)/2), mat=MAT_WALL, bevel=0.003, uv_scale=0.8)
make_box("Wall_West", (WALL_T, D + WALL_T*2, H), (-W/2 - WALL_T/2, 0, H/2), mat=MAT_WALL, bevel=0.003, uv_scale=0.8)
make_box("Wall_East", (WALL_T, D + WALL_T*2, H), (W/2 + WALL_T/2, 0, H/2), mat=MAT_WALL, bevel=0.003, uv_scale=0.8)
make_box("Wall_South", (W + WALL_T*2, WALL_T, H), (0, -D/2 - WALL_T/2, H/2), mat=MAT_WALL, bevel=0.003, uv_scale=0.8)
make_box("Ceiling_Slab", (W + WALL_T*2, D + WALL_T*2, 0.08), (0, 0, H + 0.04), mat=MAT_CEIL, bevel=0.0, uv_scale=0.7)

for bx in (-1.80, -0.60, 0.60, 1.80):
    make_box(f"CeilingBeam_{bx:.2f}", (0.15, D + 0.04, 0.18), (bx, 0, H - 0.09), mat=MAT_WALNUT, bevel=0.006)
make_box("Baseboard_North", (W, 0.025, 0.09), (0, D/2 - 0.012, 0.045), mat=MAT_WALNUT_DARK, bevel=0.002)
make_box("Baseboard_West", (0.025, D, 0.09), (-W/2 + 0.012, 0, 0.045), mat=MAT_WALNUT_DARK, bevel=0.002)
make_box("Baseboard_East", (0.025, D, 0.09), (W/2 - 0.012, 0, 0.045), mat=MAT_WALNUT_DARK, bevel=0.002)
make_box("Baseboard_South", (W, 0.025, 0.09), (0, -D/2 + 0.012, 0.045), mat=MAT_WALNUT_DARK, bevel=0.002)

# Window + Night Backdrop
WX, WY, WZ = -0.35, D/2 + 0.03, 1.68
WW, WH = 1.30, 1.56
make_box("WinFrame_Top", (WW + 0.08, 0.12, 0.06), (WX, WY, WZ + WH/2), mat=MAT_WALNUT, bevel=0.003)
make_box("WinFrame_BotSill", (WW + 0.18, 0.26, 0.042), (WX, WY - 0.08, WZ - WH/2 - 0.01), mat=MAT_WALNUT, bevel=0.004)
make_box("WinFrame_L", (0.06, 0.12, WH), (WX - WW/2, WY, WZ), mat=MAT_WALNUT, bevel=0.003, uv_rot90=True)
make_box("WinFrame_R", (0.06, 0.12, WH), (WX + WW/2, WY, WZ), mat=MAT_WALNUT, bevel=0.003, uv_rot90=True)
make_box("WinMullion_Center", (0.050, 0.07, WH - 0.06), (WX, WY, WZ), mat=MAT_WALNUT, bevel=0.002, uv_rot90=True)
for mx in (WX - WW * 0.25, WX + WW * 0.25):
    make_box(f"WinMullion_V_{mx:.2f}", (0.024, 0.045, WH - 0.08), (mx, WY, WZ), mat=MAT_WALNUT, bevel=0.0015, uv_rot90=True)
for mz in (WZ - WH * 0.17, WZ + WH * 0.17):
    make_box(f"WinMullion_H_{mz:.2f}", (WW - 0.06, 0.045, 0.024), (WX, WY, mz), mat=MAT_WALNUT, bevel=0.0015)
make_box("WinLatch_L", (0.010, 0.028, 0.065), (WX - 0.018, WY - 0.038, WZ - 0.05), mat=MAT_BRASS, bevel=0.002, receive_lm=False)
make_box("WinLatch_R", (0.010, 0.028, 0.065), (WX + 0.018, WY - 0.038, WZ - 0.05), mat=MAT_BRASS, bevel=0.002, receive_lm=False)

win_glass = make_box("WinGlass", (WW - 0.08, 0.006, WH - 0.08), (WX, WY + 0.015, WZ), mat=MAT_GLASS_WIN, bevel=0.0, receive_lm=False)
win_glass.visible_shadow = False

# Resize night_window_backdrop to 1024x1024 for crisp yet compact WebP export
src_sky = bpy.data.images.load(str(TEX_CC0 / "night_window_backdrop.png"), check_existing=False)
sk_w, sk_h = src_sky.size
sk_buf = np.array(src_sky.pixels[:], dtype=np.float32).reshape((sk_h, sk_w, 4))
bpy.data.images.remove(src_sky)
IMG_NIGHT_SKY = save_numpy_png(_resize_nn_or_bilinear(sk_buf, 1024, 1024), BAKED_AI_DIR / "tex_night_sky_1k.png", "sRGB")
MAT_NIGHT_TEX = make_gltf_pbr("Mat_NightSkyTex", IMG_NIGHT_SKY, roughness=1.0, emission_img=IMG_NIGHT_SKY, emission_str=1.65)
bpy.ops.mesh.primitive_plane_add(size=1.0, location=(WX, D/2 + 1.85, 1.68), rotation=(math.radians(90), 0, math.radians(180)))
sky_plane = bpy.context.active_object
sky_plane.name = "Outside_NightBackdrop"
sky_plane.scale = (3.4, 2.8, 1.0)
sky_plane.data.materials.append(MAT_NIGHT_TEX)
link_obj(sky_plane, COL_EXPORT)

# East Carved Walnut Entry Door + South Welcome Coat Hook Detail
DX, DY = W/2 - 0.02, 0.96
DW, DH = 0.86, 2.02
make_box("DoorFrame_L", (0.075, 0.065, 2.50), (DX - 0.005, DY - DW/2 - 0.030, 1.25), mat=MAT_WALNUT_DARK, bevel=0.005, uv_rot90=True)
make_box("DoorFrame_R", (0.075, 0.065, 2.50), (DX - 0.005, DY + DW/2 + 0.030, 1.25), mat=MAT_WALNUT_DARK, bevel=0.005, uv_rot90=True)
make_box("DoorFrame_Top", (0.075, DW + 0.14, 0.065), (DX - 0.005, DY, 2.49), mat=MAT_WALNUT_DARK, bevel=0.005)
make_box("DoorFrame_Mid", (0.070, DW + 0.04, 0.052), (DX - 0.002, DY, DH + 0.026), mat=MAT_WALNUT_DARK, bevel=0.004)
make_box("Door_RecessCore", (0.024, DW - 0.01, DH), (DX + 0.016, DY, DH/2), mat=MAT_WALNUT_DARK, bevel=0.002, uv_rot90=True)
STILE_W = 0.115
make_box("Door_Stile_L", (0.042, STILE_W, DH), (DX - 0.002, DY - DW/2 + STILE_W/2, DH/2), mat=MAT_WALNUT, bevel=0.004, uv_rot90=True)
make_box("Door_Stile_R", (0.042, STILE_W, DH), (DX - 0.002, DY + DW/2 - STILE_W/2, DH/2), mat=MAT_WALNUT, bevel=0.004, uv_rot90=True)
make_box("Door_Rail_Top", (0.042, DW - STILE_W*2 + 0.01, 0.115), (DX - 0.002, DY, DH - 0.0575), mat=MAT_WALNUT, bevel=0.004)
make_box("Door_Rail_Mid", (0.042, DW - STILE_W*2 + 0.01, 0.145), (DX - 0.002, DY, 0.88), mat=MAT_WALNUT, bevel=0.004)
make_box("Door_Rail_Bot", (0.042, DW - STILE_W*2 + 0.01, 0.175), (DX - 0.002, DY, 0.0875), mat=MAT_WALNUT, bevel=0.004)
for p_name, z0, z1 in [("Upper", 0.9525, 1.905), ("Lower", 0.175, 0.8075)]:
    pz = (z0 + z1) * 0.5
    ph = z1 - z0
    pw = DW - STILE_W * 2
    mw = 0.024
    make_box(f"DoorMold_{p_name}_L", (0.026, mw, ph), (DX - 0.001, DY - pw/2 + mw/2, pz), mat=MAT_WALNUT_DARK, bevel=0.005, uv_rot90=True)
    make_box(f"DoorMold_{p_name}_R", (0.026, mw, ph), (DX - 0.001, DY + pw/2 - mw/2, pz), mat=MAT_WALNUT_DARK, bevel=0.005, uv_rot90=True)
    make_box(f"DoorMold_{p_name}_T", (0.026, pw - mw*2, mw), (DX - 0.001, DY, z1 - mw/2), mat=MAT_WALNUT_DARK, bevel=0.005)
    make_box(f"DoorMold_{p_name}_B", (0.026, pw - mw*2, mw), (DX - 0.001, DY, z0 + mw/2), mat=MAT_WALNUT_DARK, bevel=0.005)
    make_box(f"DoorField_{p_name}", (0.022, pw - mw*2 - 0.048, ph - mw*2 - 0.048), (DX + 0.001, DY, pz), mat=MAT_WALNUT, bevel=0.009, segments=2, uv_rot90=True)

make_box("Door_TransomGlow", (0.026, DW - 0.04, 0.39), (DX + 0.008, DY, 2.255), mat=MAT_TRANSOM, bevel=0.002, receive_lm=False)
bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.021, depth=0.010, location=(DX - 0.025, DY - DW/2 + 0.062, 0.95), rotation=(0, math.radians(90), 0))
rose = bpy.context.active_object
rose.name = "Door_HandleRose"
rose.data.materials.append(MAT_BRASS)
link_obj(rose, COL_EXPORT)
make_box("Door_HandleStem", (0.045, 0.016, 0.016), (DX - 0.044, DY - DW/2 + 0.062, 0.95), mat=MAT_BRASS, bevel=0.004, receive_lm=False)
make_box("Door_HandleLever", (0.016, 0.115, 0.016), (DX - 0.060, DY - DW/2 + 0.108, 0.95), mat=MAT_BRASS, bevel=0.005, receive_lm=False)
make_box("Door_KeyEscutcheon", (0.009, 0.022, 0.040), (DX - 0.025, DY - DW/2 + 0.062, 0.875), mat=MAT_BRASS, bevel=0.006, receive_lm=False)

# Study Desk
DESK_X, DESK_Y, DESK_H = -0.32, 1.62, 0.76
DESK_W, DESK_D = 1.48, 0.74
make_box("Desk_Top", (DESK_W, DESK_D, 0.042), (DESK_X, DESK_Y, DESK_H - 0.021), mat=MAT_WALNUT, bevel=0.005)
make_box("Desk_Apron", (DESK_W - 0.12, DESK_D - 0.10, 0.08), (DESK_X, DESK_Y, DESK_H - 0.08), mat=MAT_WALNUT_DARK, bevel=0.003)
for ly in (DESK_Y - DESK_D/2 + 0.06, DESK_Y + DESK_D/2 - 0.06):
    make_box(f"Desk_LegL_{ly:.2f}", (0.055, 0.055, DESK_H - 0.04), (DESK_X - DESK_W/2 + 0.07, ly, (DESK_H - 0.04)/2), mat=MAT_WALNUT_DARK, bevel=0.004, uv_rot90=True)
PED_X = DESK_X + DESK_W/2 - 0.24
make_box("Desk_Pedestal", (0.42, DESK_D - 0.08, DESK_H - 0.04), (PED_X, DESK_Y, (DESK_H - 0.04)/2), mat=MAT_WALNUT_DARK, bevel=0.004, uv_rot90=True)
for dz in (0.24, 0.52):
    make_box(f"Desk_Drawer_{dz:.2f}", (0.36, 0.022, 0.22), (PED_X, DESK_Y - (DESK_D - 0.08)/2 - 0.01, dz), mat=MAT_WALNUT, bevel=0.004)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=0.015, location=(PED_X, DESK_Y - (DESK_D - 0.08)/2 - 0.030, dz))
    k = bpy.context.active_object
    k.data.materials.append(MAT_WALNUT_DARK)
    link_obj(k, COL_EXPORT)

add_socket("Socket_Desk_DiarySpot", (DESK_X - 0.04, DESK_Y - 0.06, DESK_H))
add_socket("Socket_Desk_FilmCanister", (DESK_X - 0.48, DESK_Y - 0.04, DESK_H))

# Bookshelf + Merged/Baked Vintage CC0 Books
BS_X, BS_Y = 1.24, 1.88
BS_W, BS_D, BS_H = 0.92, 0.36, 2.12
make_box("Bookshelf_Back", (BS_W, 0.025, BS_H), (BS_X, BS_Y + BS_D/2 - 0.012, BS_H/2), mat=MAT_WALNUT_DARK, bevel=0.002, uv_rot90=True)
make_box("Bookshelf_SideL", (0.035, BS_D, BS_H), (BS_X - BS_W/2 + 0.017, BS_Y, BS_H/2), mat=MAT_WALNUT, bevel=0.004, uv_rot90=True)
make_box("Bookshelf_SideR", (0.035, BS_D, BS_H), (BS_X + BS_W/2 - 0.017, BS_Y, BS_H/2), mat=MAT_WALNUT, bevel=0.004, uv_rot90=True)
make_box("Bookshelf_Top", (BS_W + 0.04, BS_D + 0.03, 0.04), (BS_X, BS_Y, BS_H - 0.02), mat=MAT_WALNUT, bevel=0.005)
for sz in (0.04, 0.68, 1.06, 1.44, 1.78):
    make_box(f"Bookshelf_Shelf_{sz:.2f}", (BS_W - 0.06, BS_D - 0.03, 0.028), (BS_X, BS_Y, sz), mat=MAT_WALNUT, bevel=0.003)
for side in (-1, 1):
    make_box(f"Bookshelf_Door_{side}", (BS_W/2 - 0.05, 0.024, 0.60), (BS_X + side * (BS_W/4 - 0.01), BS_Y - BS_D/2 + 0.01, 0.36), mat=MAT_WALNUT, bevel=0.004, uv_rot90=True)

def build_merged_bookshelf_books():
    book_gltf = RAW_CC0 / "book_encyclopedia_set_01" / "book_encyclopedia_set_01_1k.gltf"
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(book_gltf))
    imp = [o for o in bpy.data.objects if o not in before]
    src_books = sorted([o for o in imp if o.type == "MESH"], key=lambda o: o.name)
    bpy.context.view_layer.update()

    palette = [
        (0.76, 0.30, 0.18), (0.54, 0.18, 0.18), (0.34, 0.44, 0.28), (0.80, 0.56, 0.20),
        (0.58, 0.34, 0.18), (0.78, 0.68, 0.52), (0.28, 0.36, 0.46), (0.36, 0.24, 0.16),
    ]
    # Pre-bake 8 small 128x128 tinted book textures -> 1 tiny 512x256 palette atlas so ALL 35 books share ONE material & ONE draw call!
    b_img_node = next(n for n in src_books[0].data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE" and n.image.colorspace_settings.name == "sRGB")
    raw_b = b_img_node.image
    bw_px, bh_px = raw_b.size
    bbuf = np.array(raw_b.pixels[:], dtype=np.float32).reshape((bh_px, bw_px, 4))
    tile_sz = 128
    bbuf_sm = _resize_nn_or_bilinear(bbuf, tile_sz, tile_sz)[..., :3]
    lum_b = (0.299 * bbuf_sm[..., 0] + 0.587 * bbuf_sm[..., 1] + 0.114 * bbuf_sm[..., 2])[..., None]
    lifted = np.clip((lum_b + (bbuf_sm - lum_b) * 0.28) * 1.45, 0.0, 1.0)
    atlas = np.ones((tile_sz * 2, tile_sz * 4, 4), dtype=np.float32)
    for idx, rgb in enumerate(palette):
        rr, cc = idx // 4, idx % 4
        tinted = np.clip(lifted * (0.15 + 0.85 * np.array(rgb, dtype=np.float32)), 0.0, 1.0)
        atlas[rr * tile_sz:(rr + 1) * tile_sz, cc * tile_sz:(cc + 1) * tile_sz, :3] = tinted
    atlas_img = save_numpy_png(atlas, BAKED_AI_DIR / "tex_books_atlas.png", "sRGB")
    books_mat = make_gltf_pbr("Mat_BookshelfAtlas", atlas_img, roughness=0.64)

    templates = []
    for src in src_books:
        mdata = src.data.copy()
        rot_m = src.matrix_world.to_3x3().to_4x4()
        bm = bmesh.new()
        bm.from_mesh(mdata)
        bmesh.ops.transform(bm, matrix=rot_m, verts=bm.verts)
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi, 4, "Z"), verts=bm.verts)
        xs, ys, zs = [v.co.x for v in bm.verts], [v.co.y for v in bm.verts], [v.co.z for v in bm.verts]
        cx, cy, mz = (min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, min(zs)
        bw, bd, bh = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)
        bmesh.ops.translate(bm, vec=(-cx, -cy, -mz), verts=bm.verts)
        bm.to_mesh(mdata)
        bm.free()
        templates.append((mdata, bw, bd, bh))

    placed_books = []
    def place_book(b_idx, loc, scale_xyz=(1.0, 1.0, 1.0), rot_xyz=(0.0, 0.0, 0.0), p_idx=0):
        mdata_src, _, _, _ = templates[b_idx % len(templates)]
        mdata = mdata_src.copy()
        # Remap UVs into the (rr, cc) sub-tile of our 4x2 atlas!
        pi = p_idx % 8
        rr, cc = pi // 4, pi % 4
        uv_l = mdata.uv_layers.active.data
        for l_uv in uv_l:
            u0 = (l_uv.uv.x % 1.0) * 0.92 + 0.04
            v0 = (l_uv.uv.y % 1.0) * 0.92 + 0.04
            l_uv.uv = ((cc + u0) * 0.25, (rr + v0) * 0.50)
        while len(mdata.uv_layers) > 1:
            mdata.uv_layers.remove(mdata.uv_layers[1])
        mdata.uv_layers[0].name = "UVMap"
        mdata.materials.clear()
        mdata.materials.append(books_mat)
        obj = bpy.data.objects.new(f"BookTmp_{len(placed_books)}", mdata)
        obj.scale = scale_xyz
        obj.rotation_euler = rot_xyz
        obj.location = loc
        COL_EXPORT.objects.link(obj)
        placed_books.append(obj)

    def add_vertical_cluster(start_x, shelf_z, specs, dir_sign=1):
        cur_x = start_x
        for k, (b_i, w_sc, h_sc, y_jit, lean_deg, pal_i) in enumerate(specs):
            _, bw0, _, bh0 = templates[b_i % len(templates)]
            bw, bh = bw0 * w_sc, bh0 * h_sc
            lean_rad = math.radians(lean_deg)
            tilt_span = abs(math.sin(lean_rad)) * bh * 0.72
            bx = cur_x + dir_sign * (bw * 0.5 + tilt_span * 0.45)
            place_book(b_i, (bx, BS_Y - 0.05 + y_jit, shelf_z + abs(math.sin(lean_rad)) * bw * 0.45),
                       (w_sc, 1.04, h_sc), (0.0, lean_rad, math.radians((k % 3 - 1) * 2.0)), pal_i)
            cur_x += dir_sign * (bw + 0.003 + tilt_span * 0.85)

    def add_flat_stack(center_x, shelf_z, stack_specs):
        cur_z = shelf_z
        for b_i, thick_sc, len_sc, yaw_deg, pal_i in stack_specs:
            _, bw0, _, _ = templates[b_i % len(templates)]
            thick = bw0 * thick_sc
            place_book(b_i, (center_x, BS_Y - 0.05, cur_z + thick * 0.5),
                       (thick_sc, 1.05, len_sc), (0.0, math.radians(90), math.radians(yaw_deg)), pal_i)
            cur_z += thick + 0.001
        return cur_z

    add_vertical_cluster(BS_X + 0.40, 1.794, [
        (0, 1.15, 1.08, 0.000, 0, 0), (2, 1.05, 0.82, -0.012, 0, 5), (4, 1.20, 1.02, 0.006, 0, 2),
        (1, 1.10, 1.12, -0.006, 0, 1), (6, 1.15, 0.76, 0.010, 0, 3), (3, 1.05, 0.96, -0.008, 0, 4),
        (7, 1.20, 1.05, 0.002, 0, 6), (5, 1.15, 0.88, -0.006, 12, 0), (8, 1.10, 0.94, 0.004, 18, 3),
    ], dir_sign=-1)
    add_vertical_cluster(BS_X + 0.40, 1.454, [
        (9, 1.20, 1.08, -0.004, 0, 1), (10, 1.10, 0.80, 0.010, 0, 3), (11, 1.25, 1.02, -0.008, 0, 2),
        (12, 1.05, 0.75, 0.006, 0, 5), (13, 1.20, 1.06, -0.005, 0, 0), (14, 1.15, 0.92, 0.000, 15, 4),
    ], dir_sign=-1)
    top_b3 = add_flat_stack(BS_X - 0.03, 1.454, [(0, 1.10, 0.92, 3.0, 7), (2, 1.15, 0.85, -4.0, 0), (4, 1.05, 0.78, 2.0, 5)])
    add_vertical_cluster(BS_X - 0.41, 1.074, [
        (15, 1.20, 1.12, 0.000, 0, 2), (16, 1.10, 0.86, -0.010, 0, 0), (17, 1.25, 1.04, 0.006, 0, 3),
        (18, 1.05, 0.78, -0.006, 0, 1), (19, 1.20, 0.98, 0.004, 0, 5), (1, 1.15, 0.92, -0.010, -16, 4),
    ], dir_sign=1)
    top_mm = add_flat_stack(BS_X + 0.22, 1.074, [(0, 1.05, 0.94, 2.0, 4), (3, 1.10, 0.86, -5.0, 5)])
    add_vertical_cluster(BS_X - 0.41, 0.694, [
        (1, 1.25, 1.10, 0.000, 0, 4), (4, 1.10, 0.84, -0.008, 0, 0), (6, 1.20, 1.04, 0.005, 0, 6),
        (8, 1.05, 0.78, -0.006, 0, 2), (10, 1.20, 0.96, -0.012, -17, 3),
    ], dir_sign=1)
    add_flat_stack(BS_X + 0.02, 0.694, [(0, 1.15, 0.96, -2.0, 1), (1, 1.10, 0.88, 5.0, 5), (3, 1.05, 0.80, -3.0, 2)])
    add_vertical_cluster(BS_X + 0.40, 0.694, [
        (3, 1.20, 1.08, 0.000, 0, 7), (5, 1.10, 0.86, -0.006, 0, 3), (7, 1.20, 1.00, 0.004, 0, 0), (9, 1.10, 0.90, -0.004, 13, 2),
    ], dir_sign=-1)

    for o in imp:
        bpy.data.objects.remove(o, do_unlink=True)

    # Join ALL 35 books into ONE single mesh (1 Draw Call!) and gentle decimate to ~2,200 tris
    bpy.ops.object.select_all(action="DESELECT")
    for b in placed_books:
        b.select_set(True)
    bpy.context.view_layer.objects.active = placed_books[0]
    bpy.ops.object.join()
    merged_books = bpy.context.view_layer.objects.active
    merged_books.name = "Deco_BookshelfBooks"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    dec_b = merged_books.modifiers.new("DecBooks", "DECIMATE")
    dec_b.ratio = min(1.0, 2400.0 / max(len(merged_books.data.polygons), 1))
    bpy.ops.object.modifier_apply(modifier=dec_b.name)
    LIGHTMAP_CANDIDATES.append(merged_books)
    return top_b3, top_mm

TOP_STACK_B3, TOP_STACK_MAIMAI = build_merged_bookshelf_books()

import_glb_mobile("LIB05_AlarmClock", RAW_CC0 / "alarm_clock_01" / "alarm_clock_01_1k.gltf",
                  (BS_X - 0.03, BS_Y - 0.06, TOP_STACK_B3), (0, 0, math.radians(-16)),
                  target_max_dim=0.095, max_tris=500, receive_lm=False)
make_box("Bookshelf_LinenBox", (0.30, 0.24, 0.11), (BS_X + 0.20, BS_Y, BS_H + 0.055), mat=MAT_OAT_BOX, bevel=0.005)
make_box("Bookshelf_LinenBoxLid", (0.315, 0.255, 0.032), (BS_X + 0.20, BS_Y, BS_H + 0.105), mat=MAT_OAT_BOX, bevel=0.004)
make_box("Shelf_DiaryBook", (0.042, 0.20, 0.245), (BS_X - 0.31, BS_Y - 0.06, 1.454 + 0.122), rot=(0, math.radians(-8), math.radians(6)), mat=MAT_LEATHER, bevel=0.004)
add_socket("Socket_Shelf_DiarySlot", (BS_X - 0.31, BS_Y - 0.04, 1.454))
add_socket("Socket_Shelf_MaMai", (BS_X + 0.22, BS_Y - 0.03, TOP_STACK_MAIMAI))

# Sideboard, Nightstand, Brass Sconce
SB_X, SB_Y = -2.02, 0.28
SB_W, SB_D, SB_H = 0.48, 1.46, 0.74
make_box("Sideboard_Body", (SB_W, SB_D, SB_H - 0.10), (SB_X, SB_Y, 0.10 + (SB_H - 0.10)/2), mat=MAT_WALNUT_DARK, bevel=0.004)
make_box("Sideboard_Top", (SB_W + 0.04, SB_D + 0.04, 0.035), (SB_X, SB_Y, SB_H - 0.017), mat=MAT_WALNUT, bevel=0.005)
for ly in (SB_Y - SB_D/2 + 0.06, SB_Y + SB_D/2 - 0.06):
    for lx in (SB_X - SB_W/2 + 0.06, SB_X + SB_W/2 - 0.06):
        make_box(f"SB_Leg_{lx:.2f}_{ly:.2f}", (0.04, 0.04, 0.12), (lx, ly, 0.06), mat=MAT_WALNUT_DARK, bevel=0.003, uv_rot90=True)
for dy_off in (-0.44, 0.0, 0.44):
    make_box(f"SB_Panel_{dy_off:.2f}", (0.022, 0.36, 0.50), (SB_X + SB_W/2 + 0.005, SB_Y + dy_off, 0.42), mat=MAT_WALNUT, bevel=0.004, uv_rot90=True)

make_box("Darkroom_PhotoBox1", (0.24, 0.30, 0.10), (SB_X + 0.02, SB_Y - 0.48, SB_H + 0.05), rot=(0, 0, math.radians(4)), mat=MAT_DARK_BOX, bevel=0.004)
make_box("Darkroom_PhotoBox2", (0.18, 0.22, 0.06), (SB_X + 0.01, SB_Y - 0.46, SB_H + 0.13), rot=(0, 0, math.radians(-8)), mat=MAT_OAT_BOX, bevel=0.003)
bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.046, depth=0.020, location=(SB_X + 0.04, SB_Y + 0.56, SB_H + 0.010))
nl_base = bpy.context.active_object
nl_base.data.materials.append(MAT_WALNUT_DARK)
link_obj(nl_base, COL_EXPORT)
bpy.ops.mesh.primitive_cylinder_add(vertices=22, radius=0.042, depth=0.098, location=(SB_X + 0.04, SB_Y + 0.56, SB_H + 0.068))
nl = bpy.context.active_object
nl.name = "Darkroom_MiniNightlight"
nl.data.materials.append(MAT_NIGHTLIGHT)
link_obj(nl, COL_EXPORT)

NS_X, NS_Y = W/2 - 0.24, 0.22
make_box("Nightstand_Body", (0.40, 0.38, 0.48), (NS_X, NS_Y, 0.24), mat=MAT_WALNUT_DARK, bevel=0.004, uv_rot90=True)
make_box("Nightstand_Top", (0.44, 0.42, 0.03), (NS_X, NS_Y, 0.495), mat=MAT_WALNUT, bevel=0.005)
make_box("Nightstand_Drawer", (0.02, 0.30, 0.16), (NS_X - 0.20, NS_Y, 0.36), mat=MAT_WALNUT, bevel=0.004)
make_box("Nightstand_Book", (0.16, 0.22, 0.03), (NS_X - 0.02, NS_Y, 0.525), rot=(0, 0, math.radians(12)), mat=MAT_LEATHER, bevel=0.003)

bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.046, depth=0.014, location=(W/2 - 0.007, NS_Y, 1.40), rotation=(0, math.radians(90), 0))
sc_plate = bpy.context.active_object
sc_plate.data.materials.append(MAT_BRASS)
link_obj(sc_plate, COL_EXPORT)
make_box("Sconce_ArmH", (0.10, 0.012, 0.012), (W/2 - 0.055, NS_Y, 1.40), mat=MAT_BRASS, bevel=0.004, receive_lm=False)
make_box("Sconce_ArmV", (0.012, 0.012, 0.08), (W/2 - 0.10, NS_Y, 1.435), mat=MAT_BRASS, bevel=0.004, receive_lm=False)
bpy.ops.mesh.primitive_cone_add(vertices=22, radius1=0.068, radius2=0.050, depth=0.14, location=(W/2 - 0.10, NS_Y, 1.52))
sc = bpy.context.active_object
sc.name = "Bedside_WallSconce"
sc.data.materials.append(MAT_SCONCE_GLOW)
link_obj(sc, COL_EXPORT)

# West Wall Twine & Polaroids (Converted Curves -> Low-Poly Meshes for glTF Export!)
polaroid_src_paths = [
    ROOT / "references" / "ref-01-floorplan-overview-v2.jpg",
    ROOT / "references" / "ref-02-portrait-desk-window.jpg",
    ROOT / "references" / "ref-03-portrait-sofa-cat-darkroom.jpg",
    ROOT / "references" / "ref-04-portrait-bookshelf-door-bed.jpg",
]
polaroid_mats = []
for pidx, pp in enumerate(polaroid_src_paths):
    sp = bpy.data.images.load(str(pp), check_existing=False)
    pw0, ph0 = sp.size
    pbuf = _resize_nn_or_bilinear(np.array(sp.pixels[:], dtype=np.float32).reshape((ph0, pw0, 4)), 256, 256)
    bpy.data.images.remove(sp)
    pbuf[..., :3] = np.clip(pbuf[..., :3] * 1.45, 0.0, 1.0)
    pimg = save_numpy_png(pbuf, BAKED_AI_DIR / f"tex_polaroid_default_{pidx}.png", "sRGB")
    polaroid_mats.append(make_gltf_pbr(f"Mat_PolaroidDefault_{pidx}", pimg, roughness=0.40))

twine_meshes = []
clip_idx = 1
for row, (z_top, sag) in enumerate([(1.96, 0.12), (1.64, 0.13), (1.32, 0.11)]):
    c_data = bpy.data.curves.new(f"TwineRow_{row}", "CURVE")
    c_data.dimensions = "3D"
    c_data.bevel_depth = 0.0032
    c_data.bevel_resolution = 1
    spline = c_data.splines.new("POLY")
    spline.points.add(15)
    y0, y1 = -0.52, 0.92
    for i in range(16):
        t = i / 15.0
        spline.points[i].co = (-W/2 + 0.026, y0 + (y1 - y0) * t, z_top - sag * 4.0 * t * (1.0 - t), 1.0)
    c_obj = bpy.data.objects.new(f"TwineRow_{row}", c_data)
    COL_EXPORT.objects.link(c_obj)
    bpy.ops.object.select_all(action="DESELECT")
    c_obj.select_set(True)
    bpy.context.view_layer.objects.active = c_obj
    bpy.ops.object.convert(target="MESH")
    c_obj.data.materials.append(MAT_TWINE)
    twine_meshes.append(c_obj)

    for j, t in enumerate([0.14, 0.37, 0.61, 0.84]):
        if row == 1 and j == 3:
            continue
        yy = y0 + (y1 - y0) * t
        zz = z_top - sag * 4.0 * t * (1.0 - t)
        sock = add_socket(f"Socket_Wall_Clip_{clip_idx:02d}", (-W/2 + 0.032, yy, zz))
        make_box(f"WoodClip_{clip_idx:02d}", (0.014, 0.012, 0.048), (-W/2 + 0.036, yy, zz + 0.008), mat=MAT_WALNUT, bevel=0.002, receive_lm=False)
        tilt = math.radians([-7.0, 5.0, -4.5, 8.0, 6.5, -8.5, 4.0, -6.0, 7.5, -5.0, 6.0][clip_idx - 1])
        card = make_box(f"PolaroidCard_{clip_idx:02d}", (0.005, 0.138, 0.168), (0.0, 0.0, -0.088), rot=(tilt, 0, 0), mat=MAT_POLAROID_CARD, bevel=0.001, receive_lm=False)
        card.parent = sock
        photo = make_box(f"PolaroidPhoto_{clip_idx:02d}", (0.003, 0.114, 0.118), (0.005, 0.0, -0.074), rot=(tilt, 0, 0), mat=polaroid_mats[(clip_idx - 1) % 4], bevel=0.0, receive_lm=False)
        # Normalize PolaroidPhoto UV to [0..1] for runtime user photo texture swap!
        p_uv = photo.data.uv_layers["UVMap"].data
        for li in p_uv:
            li.uv = ((li.uv.x / 1.2 + 0.057) / 0.114, (li.uv.y / 1.2 + 0.059) / 0.118)
        photo.parent = sock
        clip_idx += 1

    c2 = bpy.data.curves.new(f"TwineSwagR_{row}", "CURVE")
    c2.dimensions = "3D"
    c2.bevel_depth = 0.0028
    c2.bevel_resolution = 1
    sp2 = c2.splines.new("POLY")
    sp2.points.add(11)
    yr0, yr1 = 0.92, 1.84
    z_r0 = z_top - 0.02
    for i in range(12):
        t = i / 11.0
        sp2.points[i].co = (-W/2 + 0.026, yr0 + (yr1 - yr0) * t, z_r0 + 0.04 * t - (sag * 0.85) * 4.0 * t * (1.0 - t), 1.0)
    c2_obj = bpy.data.objects.new(f"TwineSwagR_{row}", c2)
    COL_EXPORT.objects.link(c2_obj)
    bpy.ops.object.select_all(action="DESELECT")
    c2_obj.select_set(True)
    bpy.context.view_layer.objects.active = c2_obj
    bpy.ops.object.convert(target="MESH")
    c2_obj.data.materials.append(MAT_TWINE)
    twine_meshes.append(c2_obj)
    for tc_pos in (0.28, 0.58, 0.84):
        yy = yr0 + (yr1 - yr0) * tc_pos
        zz = z_r0 + 0.04 * tc_pos - (sag * 0.85) * 4.0 * tc_pos * (1.0 - tc_pos)
        make_box(f"SpareClip_{row}_{tc_pos:.2f}", (0.012, 0.010, 0.042), (-W/2 + 0.034, yy, zz - 0.004), rot=(math.radians(8), 0, 0), mat=MAT_WALNUT, bevel=0.002, receive_lm=False)

# --- Clean Rebaked Low-Poly AI-3D Furniture & Hero Props ---
import_glb_mobile("LIB01_AI_SofaBlanket", BAKED_AI_DIR / "ai07_sofa_blanket.glb",
                  (-1.18, -0.44, 0.0), (0, 0, math.radians(72)), target_max_dim=1.68, receive_lm=True)
import_glb_mobile("Hero_AI01_SleepingCat", BAKED_AI_DIR / "ai01_sleeping_cat_real.glb",
                  (-1.06, -0.66, 0.365), (0, 0, math.radians(52)), target_max_dim=0.42, receive_lm=True)
import_glb_mobile("LIB02_AI_NeutralBed", BAKED_AI_DIR / "ai08_neutral_bed.glb",
                  (1.34, -0.86, 0.0), (0, 0, -math.pi / 2), target_max_dim=2.04, receive_lm=True)

lamp_obj = import_glb_mobile("Hero_AI02_GooseneckLamp", BAKED_AI_DIR / "ai02_gooseneck_lamp.glb",
                             (DESK_X + 0.44, DESK_Y + 0.04, DESK_H), (0, 0, math.radians(-78)),
                             target_max_dim=0.48, receive_lm=False)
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
bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.036, location=tuple(bulb_world))
bulb_core = bpy.context.active_object
bulb_core.name = "Lamp_GlowingBulbCore"
bulb_core.data.materials.append(MAT_BULB_CORE)
link_obj(bulb_core, COL_EXPORT)
add_socket("Socket_Lamp_Bulb", (bulb_world.x, bulb_world.y, bulb_world.z - 0.03))

import_glb_mobile("Hero_AI03_VinylPlayer", BAKED_AI_DIR / "ai03_vinyl_player.glb",
                  (WX - 0.38, WY - 0.07, WZ - WH/2 + 0.012), (0, 0, math.radians(10)), target_max_dim=0.34, receive_lm=True)
import_glb_mobile("Hero_AI04_MaMai", BAKED_AI_DIR / "ai04_maimai.glb",
                  (BS_X + 0.22, BS_Y - 0.04, TOP_STACK_MAIMAI), (0, 0, math.radians(-28)), target_max_dim=0.20, receive_lm=True)
import_glb_mobile("Hero_AI05_FilmCanister", BAKED_AI_DIR / "ai05_film_canister.glb",
                  (DESK_X - 0.48, DESK_Y - 0.04, DESK_H), (0, 0, math.radians(18)), target_max_dim=0.11, receive_lm=True)

# Open Diary & Fountain Pen
diary_parent = bpy.data.objects.new("Hero_AI06_OpenDiary", None)
diary_parent.location = (DESK_X - 0.04, DESK_Y - 0.06, DESK_H)
diary_parent.rotation_euler = (0, 0, math.radians(10))
COL_EXPORT.objects.link(diary_parent)
cov = make_box("Diary_Cover", (0.42, 0.29, 0.012), (0, 0, 0.006), mat=MAT_LEATHER, bevel=0.004)
cov.parent = diary_parent
for side in (-1, 1):
    pg = make_box(f"Diary_Page_{side}", (0.195, 0.27, 0.018), (side * 0.10, 0, 0.018), rot=(0, math.radians(-side * 4.0), 0), mat=MAT_PAPER, bevel=0.004)
    pg.parent = diary_parent
bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.0062, depth=0.155, location=(0.08, -0.02, 0.034), rotation=(math.radians(90), 0, math.radians(-62)))
pen = bpy.context.active_object
pen.name = "Diary_FountainPen"
pen.data.materials.append(MAT_WALNUT_DARK)
pen.parent = diary_parent
link_obj(pen, COL_EXPORT)
bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=0.0055, radius2=0.0008, depth=0.024, location=(0.005, 0.020, 0.033), rotation=(math.radians(-90), 0, math.radians(118)))
p_nib = bpy.context.active_object
p_nib.name = "Diary_PenNib"
p_nib.data.materials.append(MAT_GOLD_ACCENT)
p_nib.parent = diary_parent
link_obj(p_nib, COL_EXPORT)

# Rug, Coffee Table, Mug, Open-Top Amber Jar, CC0 Decor
bpy.ops.mesh.primitive_cylinder_add(vertices=56, radius=0.72, depth=0.014, location=(-0.36, -0.78, 0.007))
rug = bpy.context.active_object
rug.name = "LIB03_BraidedJuteRug"
# Clean planar UV [0..1] on rug top/bottom for concentric jute texture!
r_uv = rug.data.uv_layers.active or rug.data.uv_layers.new(name="UVMap")
r_uv.name = "UVMap"
for poly in rug.data.polygons:
    for li in poly.loop_indices:
        v = rug.data.vertices[rug.data.loops[li].vertex_index].co
        r_uv.data[li].uv = (v.x / 1.44 + 0.5, v.y / 1.44 + 0.5)
rug.data.materials.append(MAT_RUG)
link_obj(rug, COL_EXPORT)
LIGHTMAP_CANDIDATES.append(rug)

import_glb_mobile("LIB03_CoffeeTable", RAW_CC0 / "coffee_table_round_01" / "coffee_table_round_01_1k.gltf",
                  (-0.36, -0.78, 0.014), (0, 0, 0), target_dims=(0.54, 0.54, 0.44), override_mat=MAT_WALNUT, max_tris=900, receive_lm=True)

MUG_X, MUG_Y, TABLE_TOP_Z = -0.46, -0.72, 0.454
mug_mesh = bpy.data.meshes.new("LIB03_CeramicMugMesh")
mug = bpy.data.objects.new("LIB03_CeramicMug", mug_mesh)
COL_EXPORT.objects.link(mug)
bm_m = bmesh.new()
bmesh.ops.create_cone(bm_m, cap_ends=True, cap_tris=False, segments=24, radius1=0.039, radius2=0.042, depth=0.090)
bmesh.ops.delete(bm_m, geom=[f for f in bm_m.faces if f.normal.z > 0.8], context="FACES")
bm_m.to_mesh(mug_mesh)
bm_m.free()
mug.location = (MUG_X, MUG_Y, TABLE_TOP_Z + 0.045)
sol_m = mug.modifiers.new("Solidify", "SOLIDIFY")
sol_m.thickness = 0.005
sol_m.offset = -1.0
mug.data.materials.append(MAT_CERAMIC_MUG)
bpy.ops.object.select_all(action="DESELECT")
mug.select_set(True)
bpy.context.view_layer.objects.active = mug
bpy.ops.object.modifier_apply(modifier=sol_m.name)
for p in mug.data.polygons:
    p.use_smooth = True
bpy.ops.mesh.primitive_torus_add(major_segments=18, minor_segments=8, major_radius=0.025, minor_radius=0.0055, location=(MUG_X - 0.042, MUG_Y, TABLE_TOP_Z + 0.048), rotation=(math.radians(90), 0, math.radians(-25)))
mh = bpy.context.active_object
mh.data.materials.append(MAT_CERAMIC_MUG)
link_obj(mh, COL_EXPORT)
bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.036, depth=0.004, location=(MUG_X, MUG_Y, TABLE_TOP_Z + 0.078))
cof = bpy.context.active_object
cof.data.materials.append(MAT_COFFEE)
link_obj(cof, COL_EXPORT)

JAR_X, JAR_Y = -0.26, -0.80
jar_mesh = bpy.data.meshes.new("LIB03_AmberCapsuleJarMesh")
jar = bpy.data.objects.new("LIB03_AmberCapsuleJar", jar_mesh)
COL_EXPORT.objects.link(jar)
bm_j = bmesh.new()
bmesh.ops.create_cone(bm_j, cap_ends=True, cap_tris=False, segments=28, radius1=0.047, radius2=0.049, depth=0.106)
bmesh.ops.delete(bm_j, geom=[f for f in bm_j.faces if f.normal.z > 0.8], context="FACES")
bm_j.to_mesh(jar_mesh)
bm_j.free()
jar.location = (JAR_X, JAR_Y, TABLE_TOP_Z + 0.053)
sol_j = jar.modifiers.new("Solidify", "SOLIDIFY")
sol_j.thickness = 0.0045
sol_j.offset = -1.0
jar.data.materials.append(MAT_AMBER_JAR_GLASS)
bpy.ops.object.select_all(action="DESELECT")
jar.select_set(True)
bpy.context.view_layer.objects.active = jar
bpy.ops.object.modifier_apply(modifier=sol_j.name)
for p in jar.data.polygons:
    p.use_smooth = True

bpy.ops.mesh.primitive_torus_add(major_segments=22, minor_segments=8, major_radius=0.045, minor_radius=0.0042, location=(JAR_X, JAR_Y, TABLE_TOP_Z + 0.106))
jar_lip = bpy.context.active_object
jar_lip.data.materials.append(MAT_AMBER_JAR_GLASS)
link_obj(jar_lip, COL_EXPORT)

bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.024, depth=0.046, location=(JAR_X, JAR_Y, TABLE_TOP_Z + 0.029))
cwax = bpy.context.active_object
cwax.name = "LIB03_InnerCandleWax"
cwax.data.materials.append(MAT_CANDLE_WAX)
link_obj(cwax, COL_EXPORT)

bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.0085, location=(JAR_X, JAR_Y, TABLE_TOP_Z + 0.062))
cfl = bpy.context.active_object
cfl.name = "LIB03_InnerCandleFlame"
cfl.scale = (0.80, 0.80, 1.75)
cfl.data.materials.append(MAT_CANDLE_FLAME)
link_obj(cfl, COL_EXPORT)

import_glb_mobile("LIB04_AmberBottles", RAW_CC0 / "wine_bottles_01" / "wine_bottles_01_1k.gltf",
                  (SB_X + 0.02, SB_Y + 0.20, SB_H), (0, 0, math.radians(20)), target_max_dim=0.35, override_mat=MAT_AMBER_BOTTLE, max_tris=700, receive_lm=False)
import_glb_mobile("LIB04_VintageCamera", RAW_CC0 / "Camera_01" / "Camera_01_1k.gltf",
                  (SB_X + 0.05, SB_Y - 0.14, SB_H), (0, 0, math.radians(65)), target_max_dim=0.25, max_tris=900, receive_lm=False)
import_glb_mobile("LIB05_PlantTop", RAW_CC0 / "potted_plant_02" / "potted_plant_02_1k.gltf",
                  (BS_X - 0.26, BS_Y - 0.02, BS_H), (0, 0, 0), target_max_dim=0.44, max_tris=1200, receive_lm=False)
import_glb_mobile("LIB05_PlantShelf", RAW_CC0 / "potted_plant_01" / "potted_plant_01_1k.gltf",
                  (BS_X - 0.26, BS_Y - 0.03, 1.794), (0, 0, 0), target_max_dim=0.20, max_tris=700, receive_lm=False)
import_glb_mobile("LIB05_PlantShelfNiche", RAW_CC0 / "potted_plant_01" / "potted_plant_01_1k.gltf",
                  (BS_X + 0.04, BS_Y - 0.05, 1.074), (0, 0, math.radians(45)), target_max_dim=0.14, max_tris=500, receive_lm=False)

# --- Merge Static Architectural & Wooden Furniture Batches to Keep Draw Calls < 25 ---
PROTECTED_PREFIXES = (
    "Hero_", "Diary_", "Shelf_DiaryBook", "LIB01_", "LIB02_", "LIB03_", "LIB04_", "LIB05_",
    "Deco_BookshelfBooks", "Outside_", "WinGlass", "Door_", "Polaroid", "Lamp_", "Bedside_", "Darkroom_Mini"
)

def join_static_by_mat(batch_name, target_mat):
    cands = [
        o for o in list(COL_EXPORT.objects)
        if o.type == "MESH" and o.parent is None
        and not o.name.startswith(PROTECTED_PREFIXES)
        and len(o.data.materials) == 1 and o.data.materials[0] == target_mat
    ]
    if len(cands) <= 1:
        return cands[0] if cands else None
    bpy.ops.object.select_all(action="DESELECT")
    for c in cands:
        if c in LIGHTMAP_CANDIDATES:
            LIGHTMAP_CANDIDATES.remove(c)
        c.select_set(True)
    bpy.context.view_layer.objects.active = cands[0]
    bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = batch_name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    LIGHTMAP_CANDIDATES.append(joined)
    return joined

join_static_by_mat("Arch_PlasterWalls", MAT_WALL)
join_static_by_mat("Furn_WalnutLight", MAT_WALNUT)
join_static_by_mat("Furn_WalnutDark", MAT_WALNUT_DARK)
join_static_by_mat("Deco_TwineGarlands", MAT_TWINE)

# --- Add Exact Gate 3 Warm-Lamp Cycles Lights for 2048x2048 Lightmap Bake ---
def add_bake_light(name, ltype, loc, energy, color, radius=0.12, rot=(0, 0, 0), size=0.4):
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
    lo.visible_camera = False
    lo.visible_glossy = False
    lo.visible_transmission = False
    COL_LIGHTS.objects.link(lo)
    return lo

bulb_pos = bpy.data.objects["Socket_Lamp_Bulb"].location
add_bake_light("Light_DeskLamp_Core", "POINT", (bulb_pos.x - 0.03, bulb_pos.y - 0.02, bulb_pos.z - 0.05), 42.0, (1.0, 0.56, 0.16), radius=0.11)
add_bake_light("Light_Desk_WarmPool", "AREA", (DESK_X + 0.18, DESK_Y - 0.16, DESK_H + 0.38), 12.0, (1.0, 0.60, 0.22), rot=(math.radians(24), 0, 0), size=0.75)
add_bake_light("Light_BedSconce", "POINT", (W/2 - 0.22, NS_Y, 1.52), 20.0, (1.0, 0.58, 0.20), radius=0.14)
add_bake_light("Light_BedSoftSpill", "AREA", (1.28, -0.78, 1.65), 11.0, (1.0, 0.62, 0.26), rot=(math.radians(15), math.radians(20), 0), size=1.35)
add_bake_light("Light_DoorTransom", "AREA", (W/2 - 0.16, DY, 2.25), 10.5, (1.0, 0.60, 0.22), rot=(0, math.radians(90), 0), size=0.52)
add_bake_light("Light_DarkroomNightlight", "POINT", (SB_X + 0.16, SB_Y + 0.56, SB_H + 0.16), 20.0, (1.0, 0.56, 0.16), radius=0.12)
add_bake_light("Light_SideboardSoftFill", "AREA", (-1.36, 0.14, 1.44), 15.0, (1.0, 0.64, 0.30), rot=(0, math.radians(-68), 0), size=1.25)
add_bake_light("Light_CoffeeJar", "POINT", (JAR_X, JAR_Y, TABLE_TOP_Z + 0.09), 19.0, (1.0, 0.58, 0.14), radius=0.07)
add_bake_light("Light_SofaCatWarmKiss", "AREA", (-0.58, -0.48, 1.32), 12.5, (1.0, 0.66, 0.32), rot=(math.radians(28), math.radians(-35), 0), size=1.10)
add_bake_light("Light_BookshelfFrontGraze", "AREA", (BS_X, BS_Y - 0.48, 1.46), 14.5, (1.0, 0.64, 0.28), rot=(math.radians(-78), 0, 0), size=0.90)
add_bake_light("Light_MaMaiUnderHat", "POINT", (BS_X + 0.18, BS_Y - 0.12, TOP_STACK_MAIMAI + 0.15), 3.0, (1.0, 0.62, 0.20), radius=0.09)
add_bake_light("Light_WindowMoonFill", "AREA", (WX, D/2 + 0.45, 1.75), 6.0, (0.38, 0.52, 0.88), rot=(math.radians(72), 0, math.radians(180)), size=1.0)
add_bake_light("Light_WarmRoomBounce1", "AREA", (0.0, 0.0, 2.45), 6.5, (1.0, 0.62, 0.28), rot=(0, 0, 0), size=2.8)
add_bake_light("Light_WarmCeilingRafters", "AREA", (0.0, 0.30, 2.15), 4.5, (1.0, 0.58, 0.24), rot=(math.radians(180), 0, 0), size=2.8)
# South door area warm fill so full 360° look-around has cozy ambient readability on South wall too!
add_bake_light("Light_SouthWallSoftFill", "AREA", (0.0, -0.85, 1.85), 5.5, (1.0, 0.62, 0.26), rot=(math.radians(-65), 0, 0), size=1.8)

# --- Pack Non-Overlapping Second UV Channel (UVLight / TEXCOORD_1) & Bake 2048x2048 Lightmap ---
lm_objs = [o for o in LIGHTMAP_CANDIDATES if o.name in bpy.data.objects and o.type == "MESH"]
# Deduplicate list while preserving order
seen_lm = set()
lm_objs = [o for o in lm_objs if not (o.name in seen_lm or seen_lm.add(o.name))]

bpy.ops.object.select_all(action="DESELECT")
for o in lm_objs:
    if not o.data.uv_layers:
        o.data.uv_layers.new(name="UVMap")
    o.data.uv_layers[0].name = "UVMap"
    while len(o.data.uv_layers) > 1:
        o.data.uv_layers.remove(o.data.uv_layers[1])
    uv2 = o.data.uv_layers.new(name="UVLight")
    o.data.uv_layers.active = uv2
    o.select_set(True)

bpy.context.view_layer.objects.active = lm_objs[0]
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.007, scale_to_bounds=True)
bpy.ops.object.mode_set(mode="OBJECT")

# Restore UVMap as default active render UV while keeping UVLight at index 1!
for o in lm_objs:
    o.data.uv_layers[0].active_render = True
    o.data.uv_layers.active = o.data.uv_layers["UVLight"]

# Temporary 32-bit float clay bake target so Direct+Indirect irradiance never clips!
lm_float = bpy.data.images.new("Lightmap_Float32", width=2048, height=2048, alpha=False, float_buffer=True)
clay_mat = bpy.data.materials.new("Mat_ClayLightmapBake")
cnt = clay_mat.node_tree
cnt.nodes.clear()
c_out = cnt.nodes.new("ShaderNodeOutputMaterial")
c_bsdf = cnt.nodes.new("ShaderNodeBsdfPrincipled")
c_bsdf.inputs["Base Color"].default_value = (0.85, 0.85, 0.85, 1.0)
c_bsdf.inputs["Roughness"].default_value = 1.0
if "Specular IOR Level" in c_bsdf.inputs:
    c_bsdf.inputs["Specular IOR Level"].default_value = 0.0
c_uv = cnt.nodes.new("ShaderNodeUVMap")
c_uv.uv_map = "UVLight"
c_img = cnt.nodes.new("ShaderNodeTexImage")
c_img.image = lm_float
c_img.select = True
cnt.nodes.active = c_img
cnt.links.new(c_uv.outputs["UV"], c_img.inputs["Vector"])
cnt.links.new(c_bsdf.outputs["BSDF"], c_out.inputs["Surface"])

saved_mats = {}
for o in lm_objs:
    saved_mats[o.name] = list(o.data.materials)
    o.data.materials.clear()
    o.data.materials.append(clay_mat)

# Hide glass jar/dome from blocking direct shadow rays during clay bake so candle/lamp pools stay silky smooth!
jar.visible_shadow = False
jar_lip.visible_shadow = False
for m in lamp_obj.children:
    if m.type == "MESH":
        m.visible_shadow = False

scene.render.bake.use_selected_to_active = False
scene.render.bake.use_pass_direct = True
scene.render.bake.use_pass_indirect = True
scene.render.bake.use_pass_color = False
scene.render.bake.margin = 6
scene.render.bake.margin_type = "EXTEND"

bpy.ops.object.select_all(action="DESELECT")
for o in lm_objs:
    o.select_set(True)
bpy.context.view_layer.objects.active = lm_objs[0]
print(f"BAKING_2K_LIGHTMAP across {len(lm_objs)} meshes...", flush=True)
bpy.ops.object.bake(type="DIFFUSE")

# Smooth Monte Carlo grain slightly & tone-encode float irradiance (/ 2.4) to sRGB PNG
raw_lm = np.array(lm_float.pixels[:], dtype=np.float32).reshape((2048, 2048, 4))[..., :3]
def _blur_lm(arr, sigma):
    rad = max(1, int(round(sigma * 2.5)))
    xs = np.arange(-rad, rad + 1, dtype=np.float32)
    k = np.exp(-0.5 * (xs / sigma) ** 2)
    k /= k.sum()
    for ax in (0, 1):
        pw = [(0, 0)] * 3
        pw[ax] = (rad, rad)
        pad = np.pad(arr, pw, mode="edge")
        out = np.zeros_like(arr)
        n = arr.shape[ax]
        for idx_k, wk in enumerate(k):
            sl = [slice(None)] * 3
            sl[ax] = slice(idx_k, idx_k + n)
            out += wk * pad[tuple(sl)]
        arr = out
    return arr

smoothed_lm = _blur_lm(np.maximum(raw_lm, 0.0), 1.35)
# Soft highlight compression + ambient floor so shadows are warm espresso, never dead #000000 black!
warm_floor = np.array([0.022, 0.015, 0.010], dtype=np.float32)
norm_lin = (smoothed_lm + warm_floor) / 2.40
norm_lin = norm_lin / (1.0 + 0.35 * norm_lin)
srgb_lm = np.clip(norm_lin, 0.0, 1.0) ** (1.0 / 2.2)
lm_rgba = np.concatenate([srgb_lm, np.ones((2048, 2048, 1), dtype=np.float32)], axis=-1)
IMG_LIGHTMAP_SRGB = save_numpy_png(lm_rgba, BAKED_AI_DIR / "lightmap_warm_lamp_2k.png", "sRGB")
bpy.data.images.remove(lm_float)

# Create standard Blender "glTF Material Output" ("glTF Settings") group so glTF embeds UVLight + Lightmap_WarmLamp!
gltf_grp = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
gltf_grp.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")

# Restore original PBR materials & attach UVLight -> Lightmap_WarmLamp via glTF Occlusion slot!
attached_mats = set()
for o in lm_objs:
    o.data.materials.clear()
    for m in saved_mats[o.name]:
        o.data.materials.append(m)
        if m and m.name not in attached_mats:
            attached_mats.add(m.name)
            nt = m.node_tree
            uv_n = nt.nodes.new("ShaderNodeUVMap")
            uv_n.uv_map = "UVLight"
            lm_n = nt.nodes.new("ShaderNodeTexImage")
            lm_n.name = "BakedWarmLampLightmap"
            lm_n.image = IMG_LIGHTMAP_SRGB
            grp_n = nt.nodes.new("ShaderNodeGroup")
            grp_n.node_tree = gltf_grp
            nt.links.new(uv_n.outputs["UV"], lm_n.inputs["Vector"])
            nt.links.new(lm_n.outputs["Color"], grp_n.inputs["Occlusion"])
    o.data.uv_layers["UVMap"].active = True
    o.data.uv_layers["UVMap"].active_render = True

# Remove bake-only lights before exporting production GLB
for lo in list(COL_LIGHTS.objects):
    bpy.data.objects.remove(lo, do_unlink=True)
bpy.data.collections.remove(COL_LIGHTS)

out_mobile_glb = MOBILE_ROOM_ASSETS / "immersive-room.glb"
bpy.ops.export_scene.gltf(
    filepath=str(out_mobile_glb),
    export_format="GLB",
    export_image_format="WEBP",
    export_image_quality=82,
    export_texcoords=True,
    export_normals=True,
    export_yup=True,
    export_apply=True,
    export_lights=False,
)

# Print full verification telemetry
export_meshes = [o for o in COL_EXPORT.objects if o.type == "MESH"]
export_sockets = sorted([o.name for o in COL_EXPORT.objects if o.type == "EMPTY" and o.name.startswith("Socket_")])
total_tris = sum(sum(len(p.vertices) - 2 for p in m.data.polygons) for m in export_meshes)
unique_mats = {mat.name for m in export_meshes for mat in m.data.materials if mat}
size_mb = out_mobile_glb.stat().st_size / (1024 * 1024)

print(f"=== MOBILE GLB EXPORT SUMMARY ===", flush=True)
print(f"File: {out_mobile_glb}", flush=True)
print(f"Size: {size_mb:.2f} MB (Budget: < 6.00 MB)", flush=True)
print(f"Total Triangles: {total_tris} (Budget: 25,000 - 38,000)", flush=True)
print(f"Mesh Objects: {len(export_meshes)} | Unique Materials: {len(unique_mats)}", flush=True)
print(f"Sockets ({len(export_sockets)}): {export_sockets}", flush=True)
print("MOBILE_BAKE_AND_EXPORT_COMPLETE", flush=True)
