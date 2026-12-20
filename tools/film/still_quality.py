"""still_quality.py: single Cycles stills from the garage film scene. Run by run_stills.py just before blender_garage.py's frame loop, in its own names (sc, ct, rl, cmp, LOOK, W).
The look comes from the JOBS text given to run_stills.py (jobs-colour-1221.json for the final 21 Dec set, laid over look-round3.json; jobs-full.json was the first 20 Dec set); this file only sets picture quality: more samples, a lower noise limit, lossless PNG, and a glow that keeps its film width at any size.
Resource cost: None beyond the one Blender process it runs inside. Failure modes: a width that is not a whole multiple of 1080 stops the run."""
if W % 1080: sys.exit('STILL: width must be a multiple of 1080, got %d' % W)
sc.cycles.use_adaptive_sampling = True; sc.cycles.adaptive_threshold = 0.005; sc.cycles.adaptive_min_samples = 64
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_depth = '8'; sc.render.image_settings.compression = 60
K = W // 1080
if K > 1:   # the film's glow is measured in pixels, so on a bigger picture it would shrink: work it out at film size, then lay it over the full picture
    for k in [lk for lk in ct.links]: ct.links.remove(k)
    def scaled(sock, by):
        n_ = ct.nodes.new('CompositorNodeScale'); n_.space = 'RELATIVE'; n_.inputs['X'].default_value = n_.inputs['Y'].default_value = by; ct.links.new(sock, n_.inputs['Image']); return n_.outputs['Image']
    def mixed(kind, a_, b_):
        n_ = ct.nodes.new('CompositorNodeMixRGB'); n_.blend_type = kind; n_.inputs[0].default_value = 1.0
        for i_, v_ in ((1, a_), (2, b_)):
            if isinstance(v_, float): n_.inputs[i_].default_value = (v_, v_, v_, 1.0)
            else: ct.links.new(v_, n_.inputs[i_])
        return n_.outputs['Image']
    ct.links.new(scaled(rl.outputs['Image'], 1.0 / K), gl.inputs['Image'])
    v = 0.5 + 0.5 * LOOK['glow_mix']; part = 2.0 - 2.0 * abs(v - 0.5)   # Blender's own glare mix: part * ((1 - v) * picture + v * glow)
    gl.mix = 1.0   # glow only
    ct.links.new(mixed('ADD', mixed('MULTIPLY', rl.outputs['Image'], part * (1 - v)), mixed('MULTIPLY', scaled(gl.outputs['Image'], float(K)), part * v)), cmp.inputs['Image'])
print('STILL: %d wide, %d samples at most, noise limit %.4f, glow scale %d' % (W, sc.cycles.samples, sc.cycles.adaptive_threshold, K), flush=True)
