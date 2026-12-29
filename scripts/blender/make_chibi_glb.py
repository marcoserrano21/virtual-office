# Blender 4.5.3 headless chibi GLB generator (Marco, Dec 29: fix the gap).
# $0 pipeline. Original procedural designs inspired by the Dec 28 reference
# sheets + VIRTUAL-OFFICE-CHARACTER-PACK.md; no copied assets/models/textures.
# Kafka patch blank, Armin no base disc, Jinwoo aura = trim only.
#
# Each character exports 6 joint parts (Head, Torso, ArmL, ArmR, LegL, LegR)
# in joint-local space matching src/scene/bot.ts, so the existing pose /
# walk / type / greet animation drives the GLB. One vertex-color material per
# part = 6 draw calls, distance-capped in model-registry.ts with the
# instanced procedural body as fallback (draw budget <100/frame).
#
# Authoring coords are Three.js space (x right, y up, z front); converted to
# Blender (x, -z, y) so glTF export lands front = +z, up = +y.
# Run: blender -b --python scripts/blender/make_chibi_glb.py
import bpy
import math
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "src", "assets", "chibi")
os.makedirs(OUT, exist_ok=True)

# key: skin, hair, hair2, iris, top, accent, bottom, shoe, build, style, layers, prop, extras
C = {
 "marco":    ("#c08a5e","#241a16","#241a16","#5a3418","#e0a32e","#b57a1e","#26324a","#f7f4ee",1.00,"crop",["hood","pocket","backpack"],"none",["glasses"]),
 "iggy":     ("#e8b48c","#2a2a72","#f08a1e","#c85a18","#232a5e","#e3b83c","#1c2148","#1c2148",0.96,"flame",["coat","scarf","epaulettes","belt"],"none",[]),
 "lelouch":  ("#f3d9bf","#1d1b24","#1d1b24","#5b2a86","#1d1b24","#e3b83c","#1d1b24","#141318",0.94,"fringe",["coat","collar","tie","epaulettes"],"none",[]),
 "killua":   ("#f6e3d3","#dcdfe4","#dcdfe4","#2f6aa8","#17808c","#f4f2ec","#26262b","#17808c",0.90,"spikes",["hood","openfront","shorts"],"bolt",[]),
 "senku":    ("#f0d2ae","#d9e2cf","#86b05a","#9a3418","#efe6d2","#4a6a9e","#3a3f4a","#6a4a30",0.94,"tallspikes",["coat","openfront","belt","satchel"],"none",[]),
 "frieren":  ("#f6e3d3","#dcdfe4","#dcdfe4","#3f7a4a","#f4efe2","#c9a227","#26262b","#6a4a30",0.88,"twin",["skirt","bow"],"staff",["elfears","goldbows"]),
 "ayanokoji":("#eecfae","#3a2a22","#3a2a22","#6a4a22","#8e2432","#e3b83c","#1d1b24","#2b2118",0.95,"fringe",["coat","openfront","tie"],"none",[]),
 "kurapika": ("#f3d9bf","#e6c66a","#e6c66a","#4a6076","#2e4a7a","#e3b83c","#33302e","#2b2118",0.92,"bob",["tabard"],"chain",[]),
 "yor":      ("#f6e3d3","#1b1a20","#1b1a20","#9e2432","#6e2434","#f7f2e8","#6e2434","#1c1a1e",0.90,"long",["skirt","apron","bow"],"none",["roses"]),
 "jinwoo":   ("#e8c39a","#1c1a26","#1c1a26","#7a4ae0","#1c1a26","#7a4ae0","#1c1a26","#14121c",0.96,"hoodfringe",["coat","hood","collar"],"none",[]),
 "gojo":     ("#f6e3d3","#f1f1f3","#f1f1f3","#3a9ed9","#232a4a","#e3b83c","#1c1e28","#14151c",0.97,"upspikes",["collar","belt"],"none",["blindfold"]),
 "levi":     ("#f0d2ae","#242329","#242329","#3f5266","#6a5138","#f4efe2","#33302e","#4a3626",0.92,"undercut",["cloak","tie","harness"],"none",[]),
 "nobara":   ("#f0d2ae","#b5643a","#b5643a","#8a4a1a","#2a3050","#e3b83c","#1c1e28","#6a4a30",0.90,"bob",["skirt","belt"],"hammer",[]),
 "erwin":    ("#eecfae","#d6b25e","#d6b25e","#2f5a86","#6a5138","#4a5e3a","#e8ddc8","#4a3626",1.08,"slick",["cloak","harness"],"none",[]),
 "denji":    ("#e8c39a","#e2b23e","#e2b23e","#7a5218","#f4f0e6","#26262b","#26262b","#3a3a40",0.95,"spikes",["tie"],"plush",[]),
 "chrome":   ("#d9a878","#5b4130","#5b4130","#54341a","#3a6a9e","#c9a86a","#5a4632","#6a4a30",0.95,"spikes",["belt","satchel"],"none",["headband"]),
 "armin":    ("#f3d9bf","#e3c27a","#e3c27a","#346a9e","#6a5138","#4a5e3a","#e8ddc8","#4a3626",0.90,"bob",["cloak","harness"],"book",[]),
 "tenya":    ("#eecfae","#22283a","#22283a","#274a7a","#eef0f2","#2e4a8e","#2e3a5e","#d8dce2",1.02,"neat",["armor","belt"],"none",["glasses","engines"]),
 "yuta":     ("#f0d2ae","#1f1c22","#1f1c22","#2e3a5f","#f0ece2","#e3b83c","#2e3242","#26262b",0.94,"messy",["collar"],"katana",[]),
 "nami":     ("#eec39a","#e0782e","#e0782e","#7a4418","#4a7ab5","#f4f2ec","#3a5a8e","#c9a86a",0.90,"longwave",["stripes"],"staff",[]),
 "momo":     ("#eecfae","#8a5a36","#b07a48","#6a3f1e","#e8a8b8","#f4ead2","#f4ead2","#8a5a44",0.92,"buns",["skirt","bow","stripes"],"cup",[]),
 "izuku":    ("#f0d2ae","#2e4a35","#2e4a35","#2f7a3f","#2e6a4a","#c93a3a","#2e6a4a","#c93a3a",0.94,"spikes",["armor","belt"],"none",["freckles"]),
 "mitsuri":  ("#f6e3d3","#e78aa8","#8fbf6a","#4a9e5f","#f4efe6","#26262b","#26262b","#6a4a30",0.92,"braids",["coat","skirt","openfront"],"none",[]),
 "hange":    ("#eecfae","#6b4a32","#6b4a32","#6a4a22","#6a5138","#4a5e3a","#e8ddc8","#4a3626",0.94,"pony",["cloak","harness"],"none",["glasses"]),
 "fern":     ("#f6e3d3","#6e5390","#6e5390","#5f3f86","#f4f0f6","#7a5aa8","#26262b","#4a3626",0.88,"twin",["skirt","bow"],"crystal",[]),
 "kafka":    ("#d9a878","#2b2420","#8a8d90","#54341a","#33363e","#8a929e","#26292f","#1c1e22",1.06,"crop",["armor","belt"],"patch",[]),
 "nanami":   ("#eecfae","#d8bb6a","#d8bb6a","#6a5626","#d8c8a8","#e3c83c","#c8b898","#6a4a30",1.00,"slick",["coat","openfront","tie"],"sword",["goggles"]),
 "will":     ("#f0d2ae","#2a2f3d","#2a2f3d","#3f5f8a","#f4f0e6","#e3b83c","#1d1b24","#141318",0.94,"ahoge",["coat","collar"],"sword",[]),
 "clipbot":  ("#e8c39a","#3a8a96","#3a8a96","#1e8a96","#7ab5b0","#f2c94c","#3a4a52","#f4f2ec",0.92,"bob",["pocket"],"none",["starclip"]),
}

def hexrgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4))

def srgb_to_linear(c):
    return tuple((v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)

MAT = None
def material():
    global MAT
    if MAT: return MAT
    m = bpy.data.materials.new("chibi-vcol")
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.62
    bsdf.inputs["Specular IOR Level"].default_value = 0.35
    vc = m.node_tree.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    m.node_tree.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
    MAT = m
    return m

PARTS = {}
def add(part, obj, color):
    # vertex color (linear) on every vertex
    mesh = obj.data
    layer = mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
    lin = srgb_to_linear(hexrgb(color))
    for i in range(len(mesh.vertices)):
        layer.data[i].color = (lin[0], lin[1], lin[2], 1.0)
    if mesh.materials: mesh.materials[0] = material()
    else: mesh.materials.append(material())
    PARTS.setdefault(part, []).append(obj)
    return obj

def conv(x, y, z):
    return (x, -z, y)

def ellipsoid(part, x, y, z, rx, ry, rz, color, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=11, ring_count=8, location=conv(x, y, z))
    o = bpy.context.active_object
    o.scale = (rx, rz, ry)
    o.rotation_euler = (rot[0], rot[2], rot[1])
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return add(part, o, color)

def box(part, x, y, z, w, h, d, color, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(location=conv(x, y, z))
    o = bpy.context.active_object
    o.dimensions = (w, d, h)
    o.rotation_euler = (rot[0], rot[2], rot[1])
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bev = o.modifiers.new("bev", "BEVEL"); bev.width = min(w, h, d) * 0.22; bev.segments = 2
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier="bev")
    return add(part, o, color)

def cone(part, x, y, z, r, h, color, rot=(0, 0, 0), r2=0.0):
    bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=r, radius2=r2, depth=h, location=conv(x, y, z))
    o = bpy.context.active_object
    o.rotation_euler = (rot[0], rot[2], rot[1])
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return add(part, o, color)

def cyl(part, x, y, z, r, h, color, rot=(0, 0, 0), rz_scale=1.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=r, depth=h, location=conv(x, y, z))
    o = bpy.context.active_object
    o.scale = (1.0, rz_scale, 1.0)
    o.rotation_euler = (rot[0], rot[2], rot[1])
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return add(part, o, color)

def torus(part, x, y, z, major, minor, color, rot=(math.pi/2, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(major_segments=14, minor_segments=6,
        major_radius=major, minor_radius=minor, location=conv(x, y, z))
    o = bpy.context.active_object
    o.rotation_euler = (rot[0], rot[2], rot[1])
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return add(part, o, color)

def spikes(part, color, tip, n=9, h=0.24, spread=0.19, y=0.36, tilt=0.62, two_tone=False):
    for i in range(n):
        t = i / max(1, n - 1) - 0.5
        x = t * spread * 2
        hh = h * (1 - abs(t) * 0.45)
        cone(part, x, y + hh * 0.28, -0.02, 0.062, hh, color, rot=(0, 0, -t * tilt * 2))
        if two_tone:
            cone(part, x * 1.18, y + hh * 0.72, -0.02, 0.036, hh * 0.45, tip, rot=(0, 0, -t * tilt * 2))

def hair(spec):
    skin, hc, h2, style = spec[0], spec[1], spec[2], spec[9]
    P = "Head"
    # cap + back volume for every style (silhouette base)
    ellipsoid(P, 0, 0.275, -0.05, 0.24, 0.165, 0.22, hc)
    ellipsoid(P, 0, 0.16, -0.13, 0.225, 0.19, 0.11, hc)
    if style in ("crop", "neat", "slick", "undercut"):
        ellipsoid(P, 0, 0.30, 0.055, 0.19, 0.085, 0.13, hc)  # swept fringe mass
        if style == "undercut":
            ellipsoid(P, 0, 0.13, -0.02, 0.20, 0.07, 0.185, "#3a3632")
            ellipsoid(P, 0, 0.315, 0.03, 0.185, 0.075, 0.15, hc)
    elif style in ("fringe", "hoodfringe", "messy"):
        for i in range(5):
            x = -0.12 + i * 0.06
            cone(P, x, 0.25, 0.17, 0.056, 0.16, hc, rot=(math.pi, 0, (i - 2) * 0.12))
        for s in (-1, 1):
            ellipsoid(P, s * 0.185, 0.08, 0.01, 0.045, 0.16, 0.07, hc)  # side locks to jaw
        if style == "messy": spikes(P, hc, h2, n=5, h=0.11, y=0.35)
    elif style in ("spikes", "tallspikes", "upspikes", "flame"):
        tall = style in ("tallspikes", "upspikes", "flame")
        if style == "flame":
            # Iggy split: navy left, orange right
            for i in range(7):
                t = i / 6 - 0.5
                cone(P, t * 0.30, 0.40 - abs(t) * 0.05, -0.02, 0.05, 0.24 - abs(t) * 0.07,
                     hc if t < 0 else h2, rot=(0, 0, -t * 1.1))
        else:
            spikes(P, hc, h2, n=8 if tall else 7, h=0.26 if tall else 0.18,
                   y=0.36 if tall else 0.33, two_tone=(style == "tallspikes"))
        for i in range(5):  # fringe points above eyes
            x = -0.12 + i * 0.06
            cone(P, x, 0.265, 0.165, 0.052, 0.15, hc, rot=(math.pi, 0, (i - 2) * 0.15))
    elif style in ("bob", "long", "longwave"):
        length = 0.34 if style == "bob" else 0.62
        ellipsoid(P, 0, 0.16 - length * 0.28, -0.13, 0.20, length * 0.62, 0.085, hc)
        for s in (-1, 1):
            ellipsoid(P, s * 0.19, 0.10 - length * 0.22, 0.015, 0.05, length * 0.55, 0.075, hc)
        for i in range(5):
            x = -0.12 + i * 0.06
            cone(P, x, 0.26, 0.17, 0.056, 0.15, hc, rot=(math.pi, 0, 0))
        if style == "longwave":
            for s in (-1, 1):
                for j in range(3):
                    ellipsoid(P, s * (0.20 + (j % 2) * 0.025), -0.05 - j * 0.16, -0.02, 0.055, 0.10, 0.07, hc)
    elif style == "twin":
        for s in (-1, 1):
            ellipsoid(P, s * 0.24, -0.02, -0.10, 0.055, 0.34, 0.06, hc)
            cone(P, s * 0.25, -0.42, -0.10, 0.045, 0.16, hc, rot=(math.pi, 0, s * 0.08))
            ellipsoid(P, s * 0.20, 0.30, -0.06, 0.05, 0.05, 0.05, hc)
        for i in range(5):
            cone(P, -0.12 + i * 0.06, 0.255, 0.155, 0.042, 0.12, hc, rot=(math.pi, 0, 0))
    elif style == "braids":
        for s in (-1, 1):
            for j in range(5):
                ellipsoid(P, s * (0.21 + (j % 2) * 0.03), 0.14 - j * 0.13, -0.06,
                          0.052, 0.075, 0.052, hc if j < 3 else h2)
        for i in range(5):
            cone(P, -0.12 + i * 0.06, 0.255, 0.155, 0.042, 0.12, hc, rot=(math.pi, 0, 0))
    elif style == "pony":
        ellipsoid(P, 0, 0.33, -0.16, 0.07, 0.07, 0.07, hc)
        ellipsoid(P, 0, 0.02, -0.23, 0.055, 0.30, 0.055, hc)
        for s in (-1, 1):
            ellipsoid(P, s * 0.185, 0.10, 0.01, 0.045, 0.15, 0.07, hc)
    elif style == "buns":
        for s in (-1, 1):
            ellipsoid(P, s * 0.17, 0.36, -0.02, 0.085, 0.085, 0.085, hc)
            ellipsoid(P, s * 0.19, 0.02, 0.0, 0.05, 0.17, 0.07, hc)
        for i in range(5):
            cone(P, -0.12 + i * 0.06, 0.255, 0.155, 0.042, 0.12, hc, rot=(math.pi, 0, 0))
    elif style == "ahoge":
        ellipsoid(P, 0, 0.29, 0.05, 0.19, 0.09, 0.13, hc)
        torus(P, 0.03, 0.46, 0, 0.055, 0.014, hc, rot=(0, 0.5, 0))
        ellipsoid(P, 0, 0.02, -0.15, 0.19, 0.26, 0.07, hc)  # cape-like back hair
    # extras
    ex = spec[12]
    if "elfears" in ex:
        for s in (-1, 1):
            cone(P, s * 0.24, 0.20, 0, 0.035, 0.17, skin, rot=(0, 0, s * -1.25))
    if "goldbows" in ex:
        for s in (-1, 1):
            cone(P, s * 0.21, 0.34, 0.02, 0.04, 0.09, "#c9a227", rot=(0, 0, s * 1.2))
            cone(P, s * 0.21, 0.34, 0.02, 0.04, 0.09, "#c9a227", rot=(0, 0, s * -1.2))
    if "roses" in ex:
        torus(P, 0, 0.33, 0.01, 0.20, 0.010, "#e3b83c", rot=(math.pi/2 - 0.35, 0, 0))
        for s in (-1, 1):
            ellipsoid(P, s * 0.20, 0.30, 0.06, 0.05, 0.05, 0.04, "#e3b83c")
            cone(P, s * 0.21, 0.34, 0.02, 0.02, 0.11, "#e3b83c", rot=(0, 0, s * -0.9))
    if "blindfold" in ex:
        torus(P, 0, 0.34, 0.02, 0.19, 0.045, "#1c1a20", rot=(math.pi/2 - 0.5, 0, 0), scale=(1, 1, 0.55))
    if "headband" in ex:
        torus(P, 0, 0.30, 0.02, 0.195, 0.028, "#8e2432", rot=(math.pi/2 - 0.45, 0, 0), scale=(1, 1, 0.6))
    if "starclip" in ex:
        cone(P, 0.15, 0.28, 0.15, 0.035, 0.05, "#f2c94c", rot=(math.pi/2, 0, 0))
    if "glasses" in ex:
        for s in (-1, 1):
            torus(P, s * 0.082, 0.145, 0.185, 0.062, 0.011, "#2b2118", rot=(0, 0, 0))
        box(P, 0, 0.16, 0.19, 0.05, 0.014, 0.014, "#2b2118")
    if "goggles" in ex:
        for s in (-1, 1):
            cyl(P, s * 0.082, 0.15, 0.175, 0.062, 0.035, "#2e6a4a", rot=(math.pi/2, 0, 0))
            cyl(P, s * 0.082, 0.15, 0.195, 0.048, 0.012, "#9ad9b8", rot=(math.pi/2, 0, 0))

def face(spec):
    skin, iris = spec[0], spec[3]
    P = "Head"
    ellipsoid(P, 0, 0.15, 0, 0.23, 0.215, 0.215, skin)
    for s in (-1, 1):
        ellipsoid(P, s * 0.225, 0.13, 0, 0.04, 0.055, 0.05, skin)  # ears
        # eye: white, iris, pupil, highlight
        ellipsoid(P, s * 0.088, 0.13, 0.195, 0.052, 0.072, 0.03, "#ffffff")
        ellipsoid(P, s * 0.088, 0.125, 0.215, 0.04, 0.06, 0.022, iris)
        ellipsoid(P, s * 0.088, 0.12, 0.23, 0.019, 0.032, 0.013, "#14100e")
        ellipsoid(P, s * 0.074, 0.16, 0.238, 0.013, 0.013, 0.009, "#ffffff")
        ellipsoid(P, s * 0.15, 0.05, 0.175, 0.042, 0.02, 0.018, "#f2b0a4")  # blush
    ellipsoid(P, 0, 0.03, 0.205, 0.02, 0.008, 0.01, "#b06a5a")  # mouth
    if "freckles" in spec[12]:
        for s in (-1, 1):
            for j in range(3):
                ellipsoid(P, s * (0.05 + j * 0.035), 0.075, 0.185, 0.008, 0.008, 0.006, "#8a5a36")

def torso(spec):
    skin, top, accent, bottom, build = spec[0], spec[4], spec[5], spec[6], spec[8]
    layers, prop = spec[10], spec[11]
    P = "Torso"
    ellipsoid(P, 0, 0.20, 0, 0.19 * build, 0.235, 0.16, top)           # chest/belly
    ellipsoid(P, 0, 0.015, 0, 0.20 * build, 0.10, 0.16, bottom)         # hips
    ellipsoid(P, 0, 0.415, 0, 0.075, 0.05, 0.07, skin)                   # neck
    if "coat" in layers:
        cone(P, 0, 0.02, -0.01, 0.26 * build, 0.42, top, rot=(math.pi, 0, 0), r2=0.19 * build)
    if "skirt" in layers:
        cone(P, 0, -0.015, 0, 0.27 * build, 0.24, top, rot=(math.pi, 0, 0), r2=0.17 * build)
    if "cloak" in layers:
        ellipsoid(P, 0, 0.10, -0.17, 0.24 * build, 0.34, 0.07, "#4a5e3a")
        torus(P, 0, 0.36, -0.02, 0.16, 0.035, "#4a5e3a", rot=(math.pi/2, 0, 0), scale=(1, 1, 0.7))
    if "hood" in layers:
        ellipsoid(P, 0, 0.34, -0.15, 0.16, 0.15, 0.09, top)
        torus(P, 0, 0.38, 0.0, 0.14, 0.04, top, rot=(math.pi/2, 0, 0), scale=(1, 1, 0.75))
    if "collar" in layers:
        cyl(P, 0, 0.40, 0, 0.115, 0.11, top, rz_scale=0.85)
    if "apron" in layers:
        box(P, 0, 0.13, 0.185, 0.26, 0.36, 0.035, accent)
        box(P, 0, 0.0, 0.19, 0.13, 0.09, 0.02, "#e8e2d4")
        for bx in (-0.085, 0.085):
            for by in (0.24, 0.17):
                ellipsoid(P, bx, by, 0.19, 0.014, 0.014, 0.01, "#2b2118")
    if "tabard" in layers:
        box(P, 0, 0.12, 0.165, 0.20, 0.40, 0.035, top)
        box(P, 0, 0.12, -0.165, 0.20, 0.40, 0.035, top)
        box(P, 0, 0.30, 0.19, 0.20, 0.035, 0.02, accent)
    if "openfront" in layers:
        box(P, 0, 0.20, 0.165, 0.17, 0.32, 0.045, accent)
    if "tie" in layers:
        box(P, 0, 0.26, 0.175, 0.055, 0.24, 0.025, accent if top != accent else "#f4efe2")
        cone(P, 0, 0.115, 0.175, 0.035, 0.07, accent if top != accent else "#f4efe2", rot=(math.pi, 0, 0))
    if "belt" in layers:
        torus(P, 0, 0.075, 0, 0.20 * build, 0.032, "#4a3626", rot=(math.pi/2, 0, 0), scale=(1, 0.82, 0.55))
        box(P, 0, 0.075, 0.17, 0.07, 0.05, 0.02, "#e3b83c")
    if "harness" in layers:
        for s in (-1, 1):
            box(P, 0, 0.22, 0.17, 0.045, 0.36, 0.02, "#33302e", rot=(0, 0, s * 0.6))
            box(P, 0, 0.22, -0.17, 0.045, 0.36, 0.02, "#33302e", rot=(0, 0, s * 0.6))
        torus(P, 0, 0.08, 0, 0.20 * build, 0.028, "#33302e", rot=(math.pi/2, 0, 0), scale=(1, 0.82, 0.5))
    if "armor" in layers:
        ellipsoid(P, 0, 0.24, 0.06, 0.20 * build, 0.18, 0.13, top)
        for s in (-1, 1):
            ellipsoid(P, s * 0.22 * build, 0.36, 0, 0.085, 0.07, 0.085, accent)
        box(P, 0, 0.24, 0.185, 0.16, 0.05, 0.02, accent)
    if "epaulettes" in layers:
        for s in (-1, 1):
            ellipsoid(P, s * 0.22 * build, 0.385, 0, 0.09, 0.04, 0.09, "#e3b83c")
            cone(P, s * 0.24 * build, 0.32, 0, 0.05, 0.09, "#e3b83c", rot=(math.pi, 0, 0))
    if "backpack" in layers:
        box(P, 0, 0.20, -0.22, 0.26, 0.34, 0.13, "#2b2118")
        box(P, 0, 0.12, -0.29, 0.18, 0.14, 0.03, "#4a3626")
        for s in (-1, 1):
            box(P, s * 0.13, 0.28, 0.15, 0.05, 0.22, 0.02, "#2b2118")
    if "satchel" in layers:
        box(P, 0.24, 0.02, 0.06, 0.16, 0.18, 0.09, "#8a6a44")
        box(P, 0, 0.24, 0.17, 0.04, 0.42, 0.02, "#8a6a44", rot=(0, 0, 0.7))
    if "pocket" in layers:
        box(P, 0, 0.08, 0.175, 0.20, 0.12, 0.03, accent)
        for s in (-1, 1):
            cyl(P, s * 0.045, 0.30, 0.185, 0.012, 0.14, accent)
    if "stripes" in layers:
        for j in range(3):
            torus(P, 0, 0.30 - j * 0.11, 0, 0.205 * build, 0.022, accent,
                  rot=(math.pi/2, 0, 0), scale=(1, 0.82, 0.5))
    if "bow" in layers:
        bowc = top if "apron" in layers else accent
        for s in (-1, 1):
            cone(P, s * 0.085, 0.30, 0.185, 0.06, 0.13, bowc, rot=(0, 0, s * 1.35))
            cone(P, s * 0.05, 0.20, 0.185, 0.035, 0.11, bowc, rot=(math.pi, 0, s * 0.25))
        ellipsoid(P, 0, 0.30, 0.195, 0.04, 0.04, 0.032, bowc)
    if "scarf" in layers:
        torus(P, 0, 0.39, 0, 0.13, 0.045, "#f4efe2", rot=(math.pi/2, 0, 0), scale=(1, 1, 0.7))
        box(P, 0.09, 0.22, 0.16, 0.09, 0.24, 0.03, "#f4efe2", rot=(0, 0, -0.12))
    if prop == "bolt":
        box(P, 0.015, 0.26, 0.20, 0.045, 0.13, 0.02, "#17808c", rot=(0, 0, 0.35))
        box(P, -0.02, 0.17, 0.20, 0.045, 0.11, 0.02, "#17808c", rot=(0, 0, 0.35))
    if prop == "patch":  # blank, no pseudo-text (sheet trap)
        box(P, -0.23 * build, 0.33, 0.05, 0.03, 0.09, 0.11, "#8a929e")
    if prop == "katana":
        cyl(P, 0.05, 0.24, -0.24, 0.028, 0.62, "#2b2118", rot=(0, 0, 0.55))
        cyl(P, -0.13, 0.46, -0.24, 0.032, 0.16, "#4a3626", rot=(0, 0, 0.55))
    if prop == "plush":  # at feet, clear of path center
        ellipsoid(P, 0.30, -0.36, 0.10, 0.09, 0.075, 0.11, "#e0782e")
        cone(P, 0.30, -0.26, 0.20, 0.035, 0.09, "#c9ccd2", rot=(math.pi/2.4, 0, 0))

def arm(spec, side):
    skin, top, accent = spec[0], spec[4], spec[5]
    P = "ArmL" if side < 0 else "ArmR"
    ellipsoid(P, 0, -0.02, 0, 0.085, 0.09, 0.085, top)                  # shoulder/sleeve
    cyl(P, 0, -0.17, 0, 0.066, 0.24, top)
    ellipsoid(P, 0, -0.33, 0.01, 0.055, 0.065, 0.055, skin)             # hand
    prop = spec[11]
    if side > 0 and prop in ("staff", "crystal"):
        cyl(P, 0.02, -0.05, 0.06, 0.022, 0.95, "#8a6a44")
        if prop == "crystal":
            cone(P, 0.02, 0.48, 0.06, 0.055, 0.16, "#9a6ae8")
            cone(P, 0.02, 0.34, 0.06, 0.04, 0.10, "#9a6ae8", rot=(math.pi, 0, 0))
        else:
            ellipsoid(P, 0.02, 0.46, 0.06, 0.05, 0.07, 0.05, "#e3b83c")
    if side > 0 and prop == "hammer":
        cyl(P, 0, -0.38, 0.05, 0.022, 0.30, "#8a6a44", rot=(0.5, 0, 0))
        box(P, 0, -0.50, 0.13, 0.13, 0.09, 0.09, "#6a6e78")
    if side > 0 and prop == "sword":
        cyl(P, 0.03, -0.42, 0.03, 0.02, 0.16, "#4a3626", rot=(0.25, 0, 0))
        box(P, 0.03, -0.66, 0.07, 0.035, 0.36, 0.012, "#c9ccd2", rot=(0.25, 0, 0))
    if side > 0 and prop == "cup":
        cyl(P, 0, -0.36, 0.09, 0.05, 0.09, "#f7f4ee")
        torus(P, 0.06, -0.36, 0.09, 0.032, 0.011, "#f7f4ee", rot=(0, math.pi/2, 0))
    if side < 0 and prop == "book":
        box(P, -0.02, -0.36, 0.10, 0.17, 0.22, 0.045, "#4a5e3a", rot=(0.35, 0, 0.1))
        box(P, -0.02, -0.36, 0.125, 0.145, 0.195, 0.02, "#f7f2e8", rot=(0.35, 0, 0.1))
    if side > 0 and prop == "chain":
        torus(P, 0, -0.34, 0.05, 0.07, 0.013, "#c9ccd2", rot=(0.6, 0, 0))
        cone(P, 0.05, -0.46, 0.08, 0.025, 0.09, "#c9ccd2", rot=(math.pi, 0, 0))

def leg(spec, side):
    skin, bottom, shoe, layers = spec[0], spec[6], spec[7], spec[10]
    P = "LegL" if side < 0 else "LegR"
    thigh = skin if ("shorts" in layers or "skirt" in layers) else bottom
    cyl(P, 0, -0.10, 0, 0.068, 0.20, thigh)
    cyl(P, 0, -0.29, 0, 0.055, 0.20, skin if "skirt" in layers else bottom)
    if "engines" in spec[12]:
        cyl(P, 0, -0.30, -0.075, 0.05, 0.20, "#d8dce2")
        cone(P, 0, -0.44, -0.075, 0.04, 0.09, "#2e4a8e", rot=(math.pi, 0, 0))
    ellipsoid(P, 0, -0.405, 0.055, 0.075, 0.045, 0.13, shoe)            # shoe

def build(key, spec):
    global PARTS, MAT
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MAT = None
    PARTS = {}
    face(spec); hair(spec); torso(spec)
    arm(spec, -1); arm(spec, 1); leg(spec, -1); leg(spec, 1)
    # join each part into one object named for its joint
    for part, objs in PARTS.items():
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs: o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1: bpy.ops.object.join()
        joined = bpy.context.active_object
        joined.name = part
        for poly in joined.data.polygons: poly.use_smooth = True
    path = os.path.join(OUT, key + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB",
        export_apply=True, export_yup=True, export_texcoords=False)
    tris = sum(len(o.data.polygons) for o in bpy.context.scene.objects if o.type == "MESH")
    print(f"{key}: {os.path.getsize(path)} bytes, {tris} polys, parts={sorted(PARTS)}")

for key, spec in C.items():
    build(key, spec)
print("DONE", len(C), "characters ->", OUT)
