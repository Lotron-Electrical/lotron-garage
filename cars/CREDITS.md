# Car model credits (cars/ folder)

Added 2026-12-10 from Lloyd's wishlist.
Every model below is licensed **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/).
That licence allows commercial use. The author must be credited wherever the model is shown.
The page shows these credits in its footer line (`#credits`, from each LIB entry's `credit`).

None is NonCommercial or NoDerivatives. Brand names on the cars are used only to name the car shown.

## Changes made to every model (CC BY asks that changes are listed)

- Geometry compressed with meshopt, textures re-encoded as WebP at 2048 px at most (glTF-Transform 4.5).
- Murciélago, Senna and G 63: meshes that share a material joined into one, and named after the material (fewer draw calls).
- Murciélago and Senna: the one lamp mesh split into a front half and a rear half, so the head and tail lamps light separately.
- In the page: the body paint material is replaced by the page's own paint, and the DeLorean's ground shadow plane is hidden.
- Jesko: the four brake calipers given a gold material (they were green), to match the gold trim of the Jesko Attack the page names. Not joined by material: its wheels, doors and calipers are separate parts.
- The DeLorean file is also turned half a turn about the vertical axis (a wrapper node), so it parks nose out.
- `*.glb.js` files hold the same bytes as base64, so the page also works when opened straight from disk. Rebuild with `node cars/pack.mjs`.

## Models

| File | Model | Author | Source | Licence | Got it from |
|---|---|---|---|---|---|
| `lamborghini-aventador-svj.glb` | Lamborghini Aventador SVJ SDC (FREE) | SDC PERFORMANCE (https://sketchfab.com/Lambo_SC04) | https://sketchfab.com/3d-models/784e4656aca649cca55d6b18740a19b2 | CC BY 4.0 | github.com/nutricionistaalmeidavh-spec/assetscarros3d (assets/lamborghini-aventador-svj.glb; licence listed in its CREDITS.md) |
| `lamborghini-murcielago-sv.glb` | 2010 Lamborghini Murcielago LP670-4 SuperVeloce | Ddiaz Design (https://sketchfab.com/ddiaz-design) | https://sketchfab.com/3d-models/2010-lamborghini-murcielago-lp670-4-superveloce-4d95ec9f7cff4763a893ab5d18d84063 | CC BY 4.0 | github.com/jass-matharu/personal_site (folder with Sketchfab license.txt) |
| `mclaren-senna.glb` | McLaren Senna Free | Black Snow (https://sketchfab.com/BlackSnow02) | https://sketchfab.com/3d-models/mclaren-senna-free-ea3e43a6eb004853a87fe9c58422eb96 | CC BY 4.0 | github.com/nutricionistaalmeidavh-spec/assetscarros3d (assets/mclaren-senna.glb) |
| `bentley-exp-10-speed-6.glb` | Bentley Car (the Bentley EXP 10 Speed 6 concept) | pepetrincado (https://sketchfab.com/pepetrincado) | https://sketchfab.com/3d-models/bentley-car-0a6acbe0724b4fd0901b5a42c19c8952 | CC BY 4.0 | github.com/Mvycas/Three.js (public/models/bentley, with Sketchfab license.txt) |
| `mercedes-amg-g63.glb` | Mersedes-Benz G63 AMG | Black Snow (https://sketchfab.com/BlackSnow02) | https://sketchfab.com/3d-models/e5e2a1d2238048a1a494b3df983c16bb | CC BY 4.0 | github.com/nutricionistaalmeidavh-spec/assetscarros3d (assets/mercedes-benz-mersedes-g63.glb) |
| `delorean-dmc-12.glb` | Delorean-dmc-12 | cadwalader (https://sketchfab.com/cadwalader) | https://sketchfab.com/3d-models/delorean-dmc-12-6d5569d1bb8648beb744e88a99f36752 | CC BY 4.0 | github.com/harrymckillen/harrymckillen.com (public/delorean-dmc-12, with Sketchfab license.txt) |
| `koenigsegg-jesko-attack.glb` | 2020 Koenigsegg Jesko | Ddiaz Design (https://sketchfab.com/ddiaz-design) | https://sketchfab.com/3d-models/2020-koenigsegg-jesko-c657f51fb0db43e38fea172dfa385287 | CC BY 4.0 | github.com/tmxatom/sud (New folder/portfolio/public/2020_koenigsegg_jesko, with Sketchfab license.txt); added 2026-12-10 for Lloyd's "Can we get that Jesko in the car lineup" |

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
