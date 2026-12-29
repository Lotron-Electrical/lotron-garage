"""real_look.py: the look rule for finished Cycles pictures (Lloyd 2026-12-22 17:09: "These look less realistic than the last cycles video renders we did. / The car looks plastic, not realistic. / Also the haze is missing. / Feels more like eevee than cycles in these stills").
On 20 Dec the ray traced scene was tuned to copy a quick draft: hidden side lamps, glow painted on afterwards, glowing floor flecks, dulled wheels, haze cut away under head height. The 13 Dec clip he likes has none of that.
run_stills.py and run_film.py call refuse() on every job, so such a look stops before a frame is made. The look now in use lives in look-real-1222.json (LOOK_FILE; Lloyd 2026-12-25 on its frame 1665: "I think this looks good"). look-terms-1225.json is the same look with film_terms.py on top (panels that no longer bend their reflections): a trial he has not said yes to, used only by a job that names it. beside_reference.py lays the result next to the 13 Dec frames.
Resource cost: None. Failure modes: a look with any trick in it, or with thin or heavy haze, exits with the list."""
import json, os
HERE = os.path.dirname(os.path.abspath(__file__)); LOOK_FILE = 'look-real-1222.json'
OFF = {'key': 'hidden lamp over the car', 'key_side': 'hidden lamps beside the car', 'wall_key': 'hidden lamps on the walls', 'decor_key': 'hidden lamps on the fittings', 'ceil_wash': 'painted ceiling glow', 'wash_far': 'painted far glow',
       'speck_glow': 'floor flecks that glow', 'rim': 'dulled wheels', 'dot_cap': 'ceiling lights held down by a second rule'}
FIX_OFF = {'see_past': 'the car left out of its own reflections', 'floor_lift': 'paint that glows to the floor', 'keep_colour': 'picture recoloured after the render'}
HAZE, LOW, GLOW_MAX = (0.13, 0.3), (0.55, 1), -0.8   # thinnest: the look he liked on 25 Dec. Thickest: 0.3, the Cycles films made after he called 0.6 "too heavy" (19 Dec 17:16); he named other faults in them and not the haze. glow_mix is Blender's glare mix: -1 none, 0 all of the glow laid over the picture; -0.8 leaves a tenth, about a clean lens

def merged(look): return dict(json.load(open(os.path.join(HERE, 'look-round3.json'))), **look)

def within(v, lo, hi): return type(v) in (int, float) and lo <= v <= hi   # text, null, true and NaN are never within

def faults(look, fixes):
    """look: the full look, after it is laid over look-round3.json"""
    out = [why + ' (%s)' % k for k, why in OFF.items() if look.get(k)] + [why + ' (%s)' % k for k, why in FIX_OFF.items() if fixes.get(k)]
    if not within(look.get('haze', 0), *HAZE): out.append('haze too thin or too heavy, %s to %s (haze)' % HAZE)
    if not within(look.get('haze_low', 1), *LOW): out.append('haze under head height cut away or piled up, %s to %s (haze_low)' % LOW)
    if not within(look.get('glow_mix', 0.15), -1, GLOW_MAX): out.append('glow painted on after the render (glow_mix)')
    d = fixes.get('dots_seen')
    if d is not None and not (within(d, 0, 1) and d): out.append('ceiling lights hidden from the camera, or no share of 0 to 1 (dots_seen)')
    if not str(look.get('view', '')).startswith('AgX'): out.append('picture not in the 13 Dec colour view (view)')
    return out

def refuse(look, fixes):
    bad = faults(look, fixes)
    if bad: raise SystemExit('LOOK REFUSED, not the 13 Dec look: ' + '; '.join(bad))

def load(): k = json.load(open(os.path.join(HERE, LOOK_FILE))); return k['look'], k['fixes']
