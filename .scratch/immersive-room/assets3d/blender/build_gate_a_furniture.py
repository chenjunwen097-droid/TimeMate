import math
import os
from pathlib import Path
import numpy as np
import bpy
import bmesh
from mathutils import Vector

WORKSPACE = Path(r"c:\Users\junwen\Documents\ChatGPT\TimeMate-Antigravity-2026-11-20\TimeMate-Antigravity-Workspace")
ASSETS = WORKSPACE / ".scratch" / "immersive-room" / "assets3d"
RAW_AI = ASSETS / "raw_ai"
RAW_CC0 = ASSETS / "raw_cc0"
TEX_CC0 = ASSETS / "textures_cc0"
BAKED_AI_DIR = ASSETS / "baked_mobile_ai"
SCRATCH_DIR = Path(r"C:\Users\junwen\.gemini\antigravity\brain\e5cea221-ad94-4308-985e-89a109c6c837\scratch")

BAKED_AI_DIR.mkdir(parents=True, exist_ok=True)


# ---------------------------------------------------------------------------
# Color-Space & High-Precision Area-Average Downsampling Helpers
# ---------------------------------------------------------------------------
def srgb_to_linear(c):
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(c):
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * (c ** (1.0 / 2.4)) - 0.055)


def area_downsample(arr, target_h, target_w):
    """Exact box-filter area averaging when integer factor (e.g. 4096->1024), bilinear fallback otherwise."""
    h, w, c = arr.shape
    if h == target_h and w == target_w:
        return arr.copy()
    if h % target_h == 0 and w % target_w == 0 and h >= target_h and w >= target_w:
        fy = h // target_h
        fx = w // target_w
        return arr.reshape(target_h, fy, target_w, fx, c).mean(axis=(1, 3))
    ys = np.linspace(0, h - 1, target_h, dtype=np.float32)
    xs = np.linspace(0, w - 1, target_w, dtype=np.float32)
    y0 = np.floor(ys).astype(np.int32)
    x0 = np.floor(xs).astype(np.int32)
    y1 = np.minimum(y0 + 1, h - 1)
    x1 = np.minimum(x0 + 1, w - 1)
    wy = (ys - y0)[:, None, None]
    wx = (xs - x0)[None, :, None]
    top = arr[y0][:, x0] * (1.0 - wx) + arr[y0][:, x1] * wx
    bot = arr[y1][:, x0] * (1.0 - wx) + arr[y1][:, x1] * wx
    return top * (1.0 - wy) + bot * wy


def save_numpy_png(arr_rgba, out_path: Path, colorspace="sRGB"):
    h, w, _ = arr_rgba.shape
    img = bpy.data.images.new(out_path.stem, width=w, height=h, alpha=True)
    # Must set colorspace BEFORE writing pixels and saving so Non-Color maps do NOT get gamma-encoded!
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    img.pixels[:] = np.clip(arr_rgba, 0.0, 1.0).astype(np.float32).ravel().tolist()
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


def find_cc0_tex(slug, map_key):
    for ext in ("jpg", "png"):
        p = TEX_CC0 / slug / f"{slug}_{map_key}.{ext}"
        if p.exists():
            return p
    return None


def load_image_array(path: Path, target_sz: int, colorspace="sRGB"):
    img = bpy.data.images.load(str(path), check_existing=False)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    w, h = img.size
    arr = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
    bpy.data.images.remove(img)
    return area_downsample(arr, target_sz, target_sz)


def tile_array(arr, reps: int, out_sz: int):
    tiled = np.tile(arr, (reps, reps, 1))
    return area_downsample(tiled, out_sz, out_sz)


def extract_pbr_arrays_from_glb(glb_path: Path):
    """Import raw GLB temporarily to read its embedded 4096x4096 BaseColor, Roughness, Normal arrays."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    base_arr = None
    rough_arr = None
    nor_arr = None

    for m in meshes:
        for mat in m.data.materials:
            if not mat or not mat.node_tree:
                continue
            nt = mat.node_tree
            bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not bsdf:
                continue

            def _trace_tex(sock):
                if not sock or not sock.is_linked:
                    return None
                visited = set()
                stack = [sock.links[0].from_node]
                while stack:
                    nd = stack.pop()
                    if nd in visited:
                        continue
                    visited.add(nd)
                    if nd.type == "TEX_IMAGE" and nd.image:
                        return nd.image
                    for inp in nd.inputs:
                        if inp.is_linked:
                            stack.append(inp.links[0].from_node)
                return None

            img_b = _trace_tex(bsdf.inputs.get("Base Color"))
            img_r = _trace_tex(bsdf.inputs.get("Roughness"))
            img_n = _trace_tex(bsdf.inputs.get("Normal"))

            if img_b is not None and base_arr is None:
                bw, bh = img_b.size
                base_arr = np.array(img_b.pixels[:], dtype=np.float32).reshape((bh, bw, 4))
            if img_r is not None and rough_arr is None:
                rw, rh = img_r.size
                rough_arr = np.array(img_r.pixels[:], dtype=np.float32).reshape((rh, rw, 4))
            if img_n is not None and nor_arr is None:
                nw, nh = img_n.size
                nor_arr = np.array(img_n.pixels[:], dtype=np.float32).reshape((nh, nw, 4))

    return base_arr, rough_arr, nor_arr


def load_uv_kept_mesh(glb_path: Path):
    """Import watertight meshopt-simplified GLB directly keeping welded geometry, smooth normals, and intact UVMap."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.parent = None
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in list(bpy.data.objects):
        if o != obj:
            bpy.data.objects.remove(o, do_unlink=True)
    for p in obj.data.polygons:
        p.use_smooth = True
    if obj.data.uv_layers:
        obj.data.uv_layers[0].name = "UVMap"
    print(f"MESHOPT_IMPORTED_OK: {glb_path.name} -> {len(obj.data.polygons)} polys", flush=True)
    return obj


def build_pbr_gltf_mat(name, albedo_img, nor_img, rough_img, normal_str=0.55,
                       specular=0.16):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    # Leave Sheen Weight at default 0.0 so KHR_materials_sheen does not coat whole single-material mesh in cream!

    t_alb = nt.nodes.new("ShaderNodeTexImage")
    t_alb.image = albedo_img
    nt.links.new(t_alb.outputs["Color"], bsdf.inputs["Base Color"])

    t_rgh = nt.nodes.new("ShaderNodeTexImage")
    t_rgh.image = rough_img
    nt.links.new(t_rgh.outputs["Color"], bsdf.inputs["Roughness"])

    t_nor = nt.nodes.new("ShaderNodeTexImage")
    t_nor.image = nor_img
    n_map = nt.nodes.new("ShaderNodeNormalMap")
    n_map.inputs["Strength"].default_value = normal_str
    nt.links.new(t_nor.outputs["Color"], n_map.inputs["Color"])
    nt.links.new(n_map.outputs["Normal"], bsdf.inputs["Normal"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


# Load rough_linen normal & roughness detail tile once
LINEN_NOR_PATH = find_cc0_tex("rough_linen", "nor_gl")
LINEN_DIFF_PATH = find_cc0_tex("rough_linen", "Diffuse")
LINEN_RGH_PATH = find_cc0_tex("rough_linen", "Rough")

bpy.ops.wm.read_factory_settings(use_empty=True)
LINEN_NOR_256 = load_image_array(LINEN_NOR_PATH, 256, "Non-Color")
LINEN_DIFF_256 = load_image_array(LINEN_DIFF_PATH, 256, "sRGB")
LINEN_RGH_256 = load_image_array(LINEN_RGH_PATH, 256, "Non-Color")


def blend_micro_normal(base_nor_1k, detail_weight_map, reps=10, strength=0.18):
    detail = tile_array(LINEN_NOR_256, reps, 1024)
    bn = base_nor_1k[..., :3] * 2.0 - 1.0
    dn = detail[..., :3] * 2.0 - 1.0
    nx = bn[..., 0] + dn[..., 0] * strength * detail_weight_map
    ny = bn[..., 1] + dn[..., 1] * strength * detail_weight_map
    nz = np.maximum(bn[..., 2], 0.15)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz)[..., None]
    out_n = np.stack([nx / norm[..., 0], ny / norm[..., 0], nz / norm[..., 0]], axis=-1)
    out_01 = np.clip(out_n * 0.5 + 0.5, 0.0, 1.0)
    return np.concatenate([out_01, np.ones((1024, 1024, 1), dtype=np.float32)], axis=-1)


# ===========================================================================
# 2A. Non-Leather Warm Cocoa-Oatmeal Fabric Sofa (`sofa_cloth_uv_kept.glb`)
# ===========================================================================
if os.environ.get("ONLY_LUMBAR") != "1":
    print("=== Building Gate A Fabric Sofa (UV-Kept) ===", flush=True)
    sofa_base_4k, sofa_mr_4k, sofa_nor_4k = extract_pbr_arrays_from_glb(RAW_AI / "ai07_sofa_blanket.glb")

    # Note: Blender img.pixels[:] for sRGB images is ALREADY Scene Linear!
    sofa_lin_1k = area_downsample(sofa_base_4k[..., :3], 1024, 1024)
    # Apply exact build_room_master.py warm cocoa-oatmeal multiplier: (0.48 + 0.52 * [0.68, 0.57, 0.46])
    cocoa_mul = np.array([0.48 + 0.52 * 0.68, 0.48 + 0.52 * 0.57, 0.48 + 0.52 * 0.46], dtype=np.float32)
    sofa_tinted = sofa_lin_1k * cocoa_mul[None, None, :]

    # Soft-lift ultra-dark shadow specks (< 0.005 linear luma) while preserving dark walnut wood contrast
    sofa_luma = 0.2126 * sofa_tinted[..., 0] + 0.7152 * sofa_tinted[..., 1] + 0.0722 * sofa_tinted[..., 2]
    lift_mask = sofa_luma < 0.005
    if np.any(lift_mask):
        scale_lift = np.where(sofa_luma > 1e-5, 0.006 / np.maximum(sofa_luma, 1e-5), 1.0)
        lifted_rgb = np.where(
            sofa_luma[..., None] > 1e-5,
            sofa_tinted * scale_lift[..., None],
            np.array([0.008, 0.006, 0.004], dtype=np.float32),
        )
        t_blend = np.clip((0.005 - sofa_luma) / 0.005, 0.0, 1.0)[..., None]
        sofa_tinted = sofa_tinted * (1.0 - t_blend * 0.65) + lifted_rgb * (t_blend * 0.65)

    sofa_rgba_lin = np.concatenate([np.clip(sofa_tinted, 0.0, 1.0), np.ones((1024, 1024, 1), dtype=np.float32)], axis=-1)

    # Identify fabric vs walnut wood frame pixels (wood armrests/legs are much darker: linear luma <= 0.14)
    is_fabric_1k = np.clip((sofa_luma - 0.10) / 0.08, 0.0, 1.0)
    sofa_nor_1k = area_downsample(sofa_nor_4k, 1024, 1024)
    sofa_nor_detailed = blend_micro_normal(sofa_nor_1k, detail_weight_map=0.22 + 0.78 * is_fabric_1k, reps=10, strength=0.14)

    # Matte fabric roughness (0.86-0.95) vs satin walnut wood (0.55-0.62)
    sofa_mr_512 = area_downsample(sofa_mr_4k, 512, 512)
    is_fabric_512 = area_downsample(is_fabric_1k[..., None], 512, 512)[..., 0]
    raw_r_512 = sofa_mr_512[..., 1]
    fabric_r = np.clip(0.86 + (raw_r_512 - 0.5) * 0.18, 0.86, 0.95)
    wood_r = np.clip(0.55 + (raw_r_512 - 0.5) * 0.14, 0.54, 0.62)
    final_sofa_r = fabric_r * is_fabric_512 + wood_r * (1.0 - is_fabric_512)
    sofa_rough_512 = np.stack([final_sofa_r, final_sofa_r, final_sofa_r, np.ones_like(final_sofa_r)], axis=-1)

    sofa_obj = load_uv_kept_mesh(SCRATCH_DIR / "ai07_sofa_meshopt_v2.glb")
    sofa_obj.name = "LIB01_FabricSofaBlanket"

    img_sofa_alb = save_numpy_png(sofa_rgba_lin, BAKED_AI_DIR / "sofa_cloth_uv_kept_albedo.png", "sRGB")
    img_sofa_nor = save_numpy_png(sofa_nor_detailed, BAKED_AI_DIR / "sofa_cloth_uv_kept_nor.png", "Non-Color")
    img_sofa_rgh = save_numpy_png(sofa_rough_512, BAKED_AI_DIR / "sofa_cloth_uv_kept_rough.png", "Non-Color")

    mat_sofa = build_pbr_gltf_mat(
        "Mat_SofaClothUVKept", img_sofa_alb, img_sofa_nor, img_sofa_rgh,
        normal_str=0.55, specular=0.16,
    )
    sofa_obj.data.materials.clear()
    sofa_obj.data.materials.append(mat_sofa)

    sofa_glb_out = BAKED_AI_DIR / "sofa_cloth_uv_kept.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(sofa_glb_out),
        export_format="GLB",
        export_image_format="WEBP",
        export_image_quality=90,
        export_texcoords=True,
        export_normals=True,
        export_yup=True,
    )
    print(f"SOFA_EXPORT_OK: {sofa_glb_out} | tris={len(sofa_obj.data.polygons)} | size={sofa_glb_out.stat().st_size/1024:.1f} KB", flush=True)


# ===========================================================================
# 2B. Multi-Tone Layered Bed (`bed_layered_uv_kept.glb`)
# ===========================================================================
if os.environ.get("ONLY_LUMBAR") != "1":
    print("=== Building Gate A Layered Bed (UV-Kept) ===", flush=True)
    bed_base_4k, bed_mr_4k, bed_nor_4k = extract_pbr_arrays_from_glb(RAW_AI / "ai08_neutral_bed.glb")

    # Note: Blender img.pixels[:] for sRGB images is ALREADY Scene Linear!
    bed_lin_1k = area_downsample(bed_base_4k[..., :3], 1024, 1024)
    bed_luma = 0.2126 * bed_lin_1k[..., 0] + 0.7152 * bed_lin_1k[..., 1] + 0.0722 * bed_lin_1k[..., 2]

    # Gently lift muddy ultra-dark crease pixels (< 0.005 linear luma) toward warm charcoal-espresso
    # while keeping all 3 distinct tones: walnut headboard/frame, oatmeal duvet/pillows, charcoal throw!
    dark_bed = bed_luma < 0.005
    if np.any(dark_bed):
        scale_b = np.where(bed_luma > 1e-5, 0.006 / np.maximum(bed_luma, 1e-5), 1.0)
        lifted_b = np.where(
            bed_luma[..., None] > 1e-5,
            bed_lin_1k * scale_b[..., None],
            np.array([0.008, 0.006, 0.005], dtype=np.float32),
        )
        tb = np.clip((0.005 - bed_luma) / 0.005, 0.0, 1.0)[..., None]
        bed_lin_1k = bed_lin_1k * (1.0 - tb * 0.72) + lifted_b * (tb * 0.72)

    bed_rgba_lin = np.concatenate([np.clip(bed_lin_1k, 0.0, 1.0), np.ones((1024, 1024, 1), dtype=np.float32)], axis=-1)

    # Distinguish wood headboard (warm reddish-brown hue: R > B * 1.45 and luma < 0.16) vs bedding fabric
    r_b, g_b, b_b = bed_lin_1k[..., 0], bed_lin_1k[..., 1], bed_lin_1k[..., 2]
    is_walnut_bed = (r_b > b_b * 1.45) & (bed_luma < 0.16)
    is_fabric_bed_1k = (~is_walnut_bed).astype(np.float32)

    bed_nor_1k = area_downsample(bed_nor_4k, 1024, 1024)
    bed_nor_detailed = blend_micro_normal(bed_nor_1k, detail_weight_map=0.18 + 0.82 * is_fabric_bed_1k, reps=12, strength=0.14)

    bed_mr_512 = area_downsample(bed_mr_4k, 512, 512)
    is_fabric_bed_512 = area_downsample(is_fabric_bed_1k[..., None], 512, 512)[..., 0]
    raw_bed_r = bed_mr_512[..., 1]
    bed_fab_r = np.clip(0.88 + (raw_bed_r - 0.5) * 0.14, 0.88, 0.94)
    bed_wood_r = np.clip(0.55 + (raw_bed_r - 0.5) * 0.10, 0.53, 0.60)
    final_bed_r = bed_fab_r * is_fabric_bed_512 + bed_wood_r * (1.0 - is_fabric_bed_512)
    bed_rough_512 = np.stack([final_bed_r, final_bed_r, final_bed_r, np.ones_like(final_bed_r)], axis=-1)

    bed_obj = load_uv_kept_mesh(SCRATCH_DIR / "ai08_bed_meshopt_v2.glb")
    bed_obj.name = "LIB02_LayeredBed"

    img_bed_alb = save_numpy_png(bed_rgba_lin, BAKED_AI_DIR / "bed_layered_uv_kept_albedo.png", "sRGB")
    img_bed_nor = save_numpy_png(bed_nor_detailed, BAKED_AI_DIR / "bed_layered_uv_kept_nor.png", "Non-Color")
    img_bed_rgh = save_numpy_png(bed_rough_512, BAKED_AI_DIR / "bed_layered_uv_kept_rough.png", "Non-Color")

    mat_bed = build_pbr_gltf_mat(
        "Mat_BedLayeredUVKept", img_bed_alb, img_bed_nor, img_bed_rgh,
        normal_str=0.55, specular=0.15,
    )
    bed_obj.data.materials.clear()
    bed_obj.data.materials.append(mat_bed)

    bed_glb_out = BAKED_AI_DIR / "bed_layered_uv_kept.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(bed_glb_out),
        export_format="GLB",
        export_image_format="WEBP",
        export_image_quality=90,
        export_texcoords=True,
        export_normals=True,
        export_yup=True,
    )
    print(f"BED_EXPORT_OK: {bed_glb_out} | tris={len(bed_obj.data.polygons)} | size={bed_glb_out.stat().st_size/1024:.1f} KB", flush=True)


# ===========================================================================
# 2C. Terracotta Square Sofa-Style Folded Pillow (`bed_terracotta_lumbar_pillow.glb`)
# ===========================================================================
print("=== Building Gate A Square Folded Terracotta Pillow ===", flush=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
p_mesh = bpy.data.meshes.new("LIB02_TerracottaLumbarPillowMesh")
pm = bpy.data.objects.new("LIB02_TerracottaLumbarPillow", p_mesh)
bpy.context.scene.collection.objects.link(pm)

N_GRID = 28
W_PILLOW = 0.310
H_PILLOW = 0.310
T_PILLOW = 0.130
S_HALF = W_PILLOW * 0.5


def _rounded_square_yz(u, v):
    """Squircle (p=6.0 superellipse) matching the soft square sofa pillows with zero corner flare."""
    m = max(abs(u), abs(v))
    if m < 1e-6:
        return 0.0, 0.0
    p_exp = 6.0
    r_p = (abs(u) ** p_exp + abs(v) ** p_exp) ** (1.0 / p_exp)
    scale = m / max(r_p, 1e-6)
    return u * S_HALF * scale, v * S_HALF * scale


bm_p = bmesh.new()
front_grid = [[None] * (N_GRID + 1) for _ in range(N_GRID + 1)]
back_grid = [[None] * (N_GRID + 1) for _ in range(N_GRID + 1)]

for iy in range(N_GRID + 1):
    u = -1.0 + 2.0 * iy / N_GRID
    for iz in range(N_GRID + 1):
        v = -1.0 + 2.0 * iz / N_GRID
        y, z = _rounded_square_yz(u, v)
        r_t = min(1.0, (abs(u) ** 4.5 + abs(v) ** 4.5) ** (1.0 / 4.5))
        x_env = 0.002 + (T_PILLOW * 0.5 - 0.002) * (max(0.0, 1.0 - r_t * r_t) ** 0.58)
        slouch = 1.0 - 0.12 * v
        edge_fade = max(0.0, 1.0 - r_t ** 3)
        f1 = -0.0085 * math.exp(-(((u + 0.55) * 0.75 + (v + 0.55) * 0.65) ** 2) / 0.018) * math.exp(-((u + 0.45) ** 2 + (v + 0.45) ** 2) / 0.28)
        f2 = -0.0075 * math.exp(-(((u - 0.55) * 0.70 - (v + 0.50) * 0.72) ** 2) / 0.020) * math.exp(-((u - 0.45) ** 2 + (v + 0.42) ** 2) / 0.26)
        f3 = +0.0065 * math.exp(-(((u - 0.30) * 0.65 + (v - 0.35) * 0.76) ** 2) / 0.030) * math.exp(-((u - 0.25) ** 2 + (v - 0.30) ** 2) / 0.35)
        f4 = +0.0070 * math.exp(-((v + 0.42 + 0.08 * u) ** 2) / 0.028) * (1.0 - 0.4 * u * u)
        f5 = -0.0060 * math.exp(-(((u + 0.52) * 0.72 - (v - 0.50) * 0.70) ** 2) / 0.018) * math.exp(-((u + 0.42) ** 2 + (v - 0.42) ** 2) / 0.25)
        seam_band = math.exp(-((r_t - 0.84) ** 2) / 0.012)
        f_seam = 0.0035 * math.sin(u * 13.0 + v * 9.0) * math.cos(u * 7.0 - v * 11.0) * seam_band
        df = (f1 + f2 + f3 + f4 + f5 + f_seam) * edge_fade
        x_front = max(0.0015, x_env * slouch + df)
        x_back = -max(0.0015, x_env * slouch + df * 0.45)
        front_grid[iy][iz] = bm_p.verts.new((x_front, y, z))
        back_grid[iy][iz] = bm_p.verts.new((x_back, y, z))

for iy in range(N_GRID):
    for iz in range(N_GRID):
        bm_p.faces.new((
            front_grid[iy][iz],
            front_grid[iy + 1][iz],
            front_grid[iy + 1][iz + 1],
            front_grid[iy][iz + 1],
        ))
        bm_p.faces.new((
            back_grid[iy][iz],
            back_grid[iy][iz + 1],
            back_grid[iy + 1][iz + 1],
            back_grid[iy + 1][iz],
        ))

# Stitch perimeter seam loop cleanly between front and back panels
perim_coords = []
for iy in range(N_GRID):
    perim_coords.append((iy, 0))
for iz in range(N_GRID):
    perim_coords.append((N_GRID, iz))
for iy in range(N_GRID, 0, -1):
    perim_coords.append((iy, N_GRID))
for iz in range(N_GRID, 0, -1):
    perim_coords.append((0, iz))

n_perim = len(perim_coords)
for k in range(n_perim):
    iy0, iz0 = perim_coords[k]
    iy1, iz1 = perim_coords[(k + 1) % n_perim]
    bm_p.faces.new((
        front_grid[iy0][iz0],
        back_grid[iy0][iz0],
        back_grid[iy1][iz1],
        front_grid[iy1][iz1],
    ))

min_z_b = min(v.co.z for v in bm_p.verts)
for v in bm_p.verts:
    v.co.z -= min_z_b

bmesh.ops.recalc_face_normals(bm_p, faces=bm_p.faces)
uv_p = bm_p.loops.layers.uv.new("UVMap")
for f in bm_p.faces:
    for lp in f.loops:
        co = lp.vert.co
        lp[uv_p].uv = ((co.y / W_PILLOW + 0.5) * 3.2, (co.z / H_PILLOW) * 3.2)

bm_p.to_mesh(pm.data)
bm_p.free()

for p in pm.data.polygons:
    p.use_smooth = True
pm.name = "LIB02_TerracottaLumbarPillow"
if pm.data.uv_layers:
    pm.data.uv_layers[0].name = "UVMap"

# Bake 512x512 Terracotta-Rust Rough Linen textures (#8D5438 target in Scene Linear)
linen_diff_512 = area_downsample(LINEN_DIFF_256, 512, 512)
linen_nor_512 = area_downsample(LINEN_NOR_256, 512, 512)
linen_rgh_512 = area_downsample(LINEN_RGH_256, 512, 512)

ld_lin = linen_diff_512[..., :3]
ld_norm = np.clip(ld_lin / max(float(ld_lin.mean()), 1e-4), 0.72, 1.22)
terra_lin = srgb_to_linear(np.array([0.720, 0.420, 0.275], dtype=np.float32))[None, None, :]
terra_rgba_lin = np.concatenate([np.clip(ld_norm * terra_lin, 0.0, 1.0), np.ones((512, 512, 1), dtype=np.float32)], axis=-1)

terra_r_val = np.clip(0.84 + linen_rgh_512[..., 0] * 0.12, 0.84, 0.95)
terra_rough = np.stack([terra_r_val, terra_r_val, terra_r_val, np.ones_like(terra_r_val)], axis=-1)

img_p_alb = save_numpy_png(terra_rgba_lin, BAKED_AI_DIR / "tex_pillow_terracotta_lumbar.png", "sRGB")
img_p_nor = save_numpy_png(linen_nor_512, BAKED_AI_DIR / "tex_pillow_terracotta_lumbar_nor.png", "Non-Color")
img_p_rgh = save_numpy_png(terra_rough, BAKED_AI_DIR / "tex_pillow_terracotta_lumbar_rough.png", "Non-Color")

mat_lumbar = build_pbr_gltf_mat(
    "Mat_PillowTerracottaLumbar", img_p_alb, img_p_nor, img_p_rgh,
    normal_str=0.68, specular=0.14,
)
pm.data.materials.clear()
pm.data.materials.append(mat_lumbar)

for o in list(bpy.data.objects):
    if o != pm:
        bpy.data.objects.remove(o, do_unlink=True)

lumbar_glb_out = BAKED_AI_DIR / "bed_terracotta_lumbar_pillow.glb"
bpy.ops.export_scene.gltf(
    filepath=str(lumbar_glb_out),
    export_format="GLB",
    export_image_format="WEBP",
    export_image_quality=90,
    export_texcoords=True,
    export_normals=True,
    export_yup=True,
)
print(f"LUMBAR_PILLOW_EXPORT_OK: {lumbar_glb_out} | tris={len(pm.data.polygons)} | size={lumbar_glb_out.stat().st_size/1024:.1f} KB", flush=True)
print("GATE_A_FURNITURE_COMPLETE", flush=True)
