# Car model credits (cars/ folder)

Added 2026-12-10 from Lloyd's wishlist.
Every model below is licensed **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/).
That licence allows commercial use. The author must be credited wherever the model is shown.
The page shows these credits in its footer line (`#credits`, from each LIB entry's `credit`).

None is NonCommercial or NoDerivatives. Brand names on the cars are used only to name the car shown.

## Changes made to every model (CC BY asks that changes are listed)

- Geometry compressed with meshopt, textures re-encoded as WebP at 2048 px at most (glTF-Transform 4.5).
- Murciélago and Senna: meshes that share a material joined into one, and named after the material (fewer draw calls).
- Murciélago and Senna: the one lamp mesh split into a front half and a rear half, so the head and tail lamps light separately.
- In the page: the body paint material is replaced by the page's own paint, and the DeLorean's ground shadow plane is hidden.
- Jesko: the four brake calipers given a gold material (they were green), to match the gold trim of the Jesko Attack the page names. Not joined by material: its wheels, doors and calipers are separate parts.
- The DeLorean file is also turned half a turn about the vertical axis (a wrapper node), so it parks nose out.
- Hypercar, Skyline R34 and Mustang GT 2005 (2026-12-27): only compressed, no part joined, renamed or simplified. Positions and surface directions kept at 16 bits (meshopt QUANTIZE, not FILTER: its 8-bit directions made the reflections in the glass wavy). Every triangle is within 0.02 degrees of the file it came from.
- `*.glb.js` files hold the same bytes as base64, so the page also works when opened straight from disk. Rebuild with `node cars/pack.mjs`.

## Models

| File | Model | Author | Source | Licence | Got it from |
|---|---|---|---|---|---|
| `lamborghini-aventador-svj.glb` | Lamborghini Aventador SVJ SDC (FREE) | SDC PERFORMANCE (https://sketchfab.com/Lambo_SC04) | https://sketchfab.com/3d-models/784e4656aca649cca55d6b18740a19b2 | CC BY 4.0 | github.com/nutricionistaalmeidavh-spec/assetscarros3d (assets/lamborghini-aventador-svj.glb; licence listed in its CREDITS.md) |
| `lamborghini-murcielago-sv.glb` | 2010 Lamborghini Murcielago LP670-4 SuperVeloce | Ddiaz Design (https://sketchfab.com/ddiaz-design) | https://sketchfab.com/3d-models/2010-lamborghini-murcielago-lp670-4-superveloce-4d95ec9f7cff4763a893ab5d18d84063 | CC BY 4.0 | github.com/jass-matharu/personal_site (folder with Sketchfab license.txt) |
| `mclaren-senna.glb` | McLaren Senna Free | Black Snow (https://sketchfab.com/BlackSnow02) | https://sketchfab.com/3d-models/mclaren-senna-free-ea3e43a6eb004853a87fe9c58422eb96 | CC BY 4.0 | github.com/nutricionistaalmeidavh-spec/assetscarros3d (assets/mclaren-senna.glb) |
| `bentley-exp-10-speed-6.glb` | Bentley Car (the Bentley EXP 10 Speed 6 concept) | pepetrincado (https://sketchfab.com/pepetrincado) | https://sketchfab.com/3d-models/bentley-car-0a6acbe0724b4fd0901b5a42c19c8952 | CC BY 4.0 | github.com/Mvycas/Three.js (public/models/bentley, with Sketchfab license.txt) |
| `delorean-dmc-12.glb` | Delorean-dmc-12 | cadwalader (https://sketchfab.com/cadwalader) | https://sketchfab.com/3d-models/delorean-dmc-12-6d5569d1bb8648beb744e88a99f36752 | CC BY 4.0 | github.com/harrymckillen/harrymckillen.com (public/delorean-dmc-12, with Sketchfab license.txt) |
| `koenigsegg-jesko-attack.glb` | 2020 Koenigsegg Jesko | Ddiaz Design (https://sketchfab.com/ddiaz-design) | https://sketchfab.com/3d-models/2020-koenigsegg-jesko-c657f51fb0db43e38fea172dfa385287 | CC BY 4.0 | github.com/tmxatom/sud (New folder/portfolio/public/2020_koenigsegg_jesko, with Sketchfab license.txt); added 2026-12-10 for Lloyd's "Can we get that Jesko in the car lineup" |
| `mercedes-maybach-s680.glb` | Mercedes-Benz Maybach 2022 (Mercedes-Maybach S680, W223/Z223) | Mpgs Studios, formerly Qamk3Models (https://sketchfab.com/mpgs.studio) | https://sketchfab.com/3d-models/mercedes-benz-maybach-2022-979f37a878f04b2a8d888b62ea6027e9 | CC BY 4.0 | github.com/anvnh/auto_showroom (client/public/3d/mercedes_maybach, scene.gltf + scene.bin with Sketchfab license.txt); added 2026-12-10 for Lloyd's "can we get a mayback in there? That does the bouncing?" |
| `hypercar-concept.glb` | Hypercar, Collect Cars | drcollect (https://github.com/drcollect/collect-cars) | https://github.com/drcollect/collect-cars | CC BY 4.0 | github.com/drcollect/collect-cars (models/full/hypercar.glb; licence in its LICENSE file); fetched from there by the page until 2026-12-27 |
| `nissan-skyline-gt-r-r34.glb` | Nissan GTR R34 Skyline | Pooya_dh (https://sketchfab.com/Pooya_dh) | https://sketchfab.com/3d-models/nissan-gtr-r34-skyline-gt-r-skyline-5eed440cfd094c5a8fdc9929eb43ab02 | CC BY 4.0 | github.com/nutricionistaalmeidavh-spec/assetscarros3d (assets/nissan-gtr-r34.glb; licence written in the file); fetched from there by the page until 2026-12-27 |
| `ford-mustang-gt-2005.glb` | 2005 Ford Mustang GT | Ricy (https://sketchfab.com/ngon_3d) | https://sketchfab.com/3d-models/2005-ford-mustang-gt-26b6b60cf2804370ac3c64424242dc1f | CC BY 4.0 | github.com/furkanyasinengin/mustang-showcase (public/mustang-2005.glb; licence written in the file); fetched from there by the page until 2026-12-27 |

Credit line format the licence asks for, e.g.:
"Delorean-dmc-12" (https://sketchfab.com/3d-models/delorean-dmc-12-6d5569d1bb8648beb744e88a99f36752) by cadwalader, licensed under CC BY 4.0, modified (compressed, see above).

## Wishlist items not added

- **Holden ute / HSV Maloo**: no model with a commercial-use licence that can be downloaded without a login.
  Searched GitHub, the Objaverse mirror of Sketchfab (800k models) and the Sketchfab listings.
  The only Holden utes are Sketchfab-only (login needed to download), or low-poly (13-18k triangles).
- Rejected for quality: DeLorean by JandroS (lumpy, decimated body), DeLorean BTTF time machine by Cristianolop (2.3 million triangles),
  Bentley Continental GT by Sxi.Sai (wheels missing, one lying under the car), Bentley Continental GTC by e4Alex4 (flat white, no detail),
  McLaren Senna widebody by crxw (no rear wing, non-standard kit).
- Rejected for licence: anything CC BY-NC or BY-NC-SA (e.g. Ddiaz Design's 2018 Continental GT and BTTF DeLorean, the Murciélago VT by Alex.Ka).


## Removed

- **Mercedes-AMG G 63** (Black Snow), removed 2026-12-10: the model contains BeamNG.drive stock assets (`gavril_v8`, `vehicle_generic_smallspecmap`), so it is a game extract and its CC BY label cannot be relied on.


## Formula single-seater (MIT licence, not CC BY), added 2026-12-10

Lloyd 2026-12-10: "add the modern f1 car", then "could you give it lotron livery?".

| File | Model | Author | Source | Licence |
|---|---|---|---|---|
| `formula-single-seater.glb` | Undercut F1 car (`car_high.glb`): an invented 2022-rules ground-effect single-seater, built from nothing by the author's own Blender scripts; no real team, no real livery | Devansh121 (https://github.com/Devansh121/undercut) | https://github.com/Devansh121/undercut/blob/b0a9a7b195fcb2735cae0ef097f0309dc6b28b1d/apps/web/public/assets/car/car_high.glb (provenance: the repo's CREDITS.md "Car" section and docs/adr/0005-car-model.md) | MIT |

Shown on the page as "Formula single-seater (2022 style)". Credit line: "Undercut F1 car by Devansh121, MIT".

Changes made to this model:
- Driver's helmet removed. The `decals` node (the source's invented team lettering) removed.
- Nodes renamed. `steer_FL`/`steer_FR` became `knuckle_FL`/`knuckle_FR`, and `upright_*` became `upright_brake_*`. The page then turns the tyres, rims and wheel covers and keeps the uprights still.
- Lotron livery added as new geometry:
  - Seven rainbow lines along the top of each sidepod, closing in along the engine cover (`lotron_stripe0`..`lotron_stripe6`, unlit, vertex colours).
  - The Lotron store logo (`logo-lotron-real.webp`, Lotron's own artwork) on the rear wing flap, both rear wing endplates, the nose and both front wing endplates (`lotron_logos`).
  - Each piece is cut from the body's own surface and lifted 3 mm.
- Turned a quarter turn about the vertical axis (wrapper node `turn90`), so the nose faces -z like the other cars.
- Geometry re-encoded from Draco to meshopt (glTF-Transform 4.5). Textures are kept as they were (WebP, 2048 px at most).
- In the page:
  - The body paint is replaced by the page's own paint.
  - The livery shows only with the "Lotron" paint.
  - The stripes are lit from the ceiling pixels the same way as the logo's seven lines.

MIT notice (applies to the model):

```
MIT License

Copyright (c) 2026 Devansh121

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Mercedes-Maybach S680: changes to the model

- Two hidden unit cubes at the origin (Object_6, Object_7; fully transparent materials) deleted.
- Each axle was one mesh per part (rim, tyre, brake disc, caliper). Each is cut at the centre line into left and right wheels, named wheel_fl/fr/rl/rr_rim, _tyre, _disc and _caliper, so the wheels can turn.
- Texture coordinates removed: the model has no textures.
- Body meshes that share a material joined into one, and named after the material.
- Vertices welded, then the geometry simplified from 2.37 million to 399 thousand triangles with meshopt. Each part has its own triangle budget. The paint, the mirrors and the grille slats lost the most.
- Turned a quarter turn about the vertical axis (a wrapper node), so the nose is at +z like the other Sketchfab cars.
- Geometry compressed with meshopt (glTF-Transform 4.5). Credit and source written into the file's asset extras.
- In the page: the body paint material (Car_Paint_With_Flakes) is replaced by the page's own paint. On every drive-in the body hops on its wheels (a hydraulic bounce), and the brake calipers stay on the axle.

Credit line:
"Mercedes-Benz Maybach 2022" (https://sketchfab.com/3d-models/mercedes-benz-maybach-2022-979f37a878f04b2a8d888b62ea6027e9) by Mpgs Studios (https://sketchfab.com/mpgs.studio), licensed under CC BY 4.0 (http://creativecommons.org/licenses/by/4.0/), modified (cleaned, wheels split, simplified and compressed, see above).
