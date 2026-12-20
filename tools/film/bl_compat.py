"""bl_compat.py: the few calls that differ between Blender 5.3.1 (every garage render) and 4.1.1 (the fallback), in one place.
Resource cost: None. Failure modes: a Blender with neither way of doing it raises its own error and the render stops."""
import bpy
NEW = bpy.app.version >= (5, 0, 0)

def finish(sc):
    """the picture-finishing node tree: (tree, the rendered picture's node, the socket the finished picture goes into)"""
    if not NEW:
        sc.use_nodes = True; t = sc.node_tree; return t, t.nodes['Render Layers'], t.nodes['Composite'].inputs['Image']
    t = bpy.data.node_groups.new('finish', 'CompositorNodeTree'); t.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor'); sc.compositing_node_group = t
    rl = t.nodes.new('CompositorNodeRLayers'); rl.scene = sc; out = t.nodes.new('NodeGroupOutput'); t.links.new(rl.outputs['Image'], out.inputs[0]); return t, rl, out.inputs[0]

def glow(sc, size, mix, threshold):
    """the soft glow round bright lights. size: its width as a power of two in pixels. mix: 4.1's dial, -1 the picture alone, 0 picture plus glow, 1 the glow alone. Returns (tree, the glare node)"""
    t, rl, end = finish(sc); g = t.nodes.new('CompositorNodeGlare'); src = rl.outputs['Image']
    if not NEW:
        g.glare_type = 'FOG_GLOW'; g.quality = 'HIGH'; g.threshold = threshold; g.size = size; g.mix = mix; t.links.new(src, g.inputs['Image']); t.links.new(g.outputs['Image'], end); return t, g
    i = g.inputs; i['Type'].default_value = 'Fog Glow'; i['Quality'].default_value = 'High'; i['Threshold'].default_value = threshold; i['Smoothness'].default_value = 0.0; i['Strength'].default_value = 1.0
    i['Size'].default_value = min(1.0, 2.0 ** size / max(sc.render.resolution_x, sc.render.resolution_y))   # 5.x measures it as a share of the picture's longer side
    t.links.new(src, i['Image']); t.links.new(blend(t, src, 1.0 - max(0.0, mix), g.outputs['Glare'], 1.0 + min(0.0, mix)), end); return t, g

def blend(t, a, ka, b, kb):
    """ka x picture a + kb x picture b"""
    def mul(s, k): n = t.nodes.new('ShaderNodeVectorMath'); n.operation = 'SCALE'; t.links.new(s, n.inputs[0]); n.inputs['Scale'].default_value = k; return n.outputs[0]
    n = t.nodes.new('ShaderNodeVectorMath'); n.operation = 'ADD'; t.links.new(mul(a, ka), n.inputs[0]); t.links.new(mul(b, kb), n.inputs[1]); return n.outputs[0]

def light(sc):
    """clean the picture on the graphics card, not the processor, and let the scene go before the glow: together they held 4 GB, the scene itself is 0.65"""
    if sc.cycles.device == 'GPU' and hasattr(sc.cycles, 'denoising_use_gpu'): sc.cycles.denoising_use_gpu = True
    sc.cycles.denoising_prefilter = 'FAST'; sc.render.use_persistent_data = False

def no_shadow(lamp):
    """a lamp that throws no shadow: 4.1 keeps the switch under Cycles, 5.x on the lamp itself"""
    if hasattr(lamp.cycles, 'cast_shadow'): lamp.cycles.cast_shadow = False
    else: lamp.use_shadow = False

def fac(socks):
    """the socket 4.1 calls Fac and 5.x calls Factor"""
    return socks['Fac'] if 'Fac' in socks else socks['Factor']
