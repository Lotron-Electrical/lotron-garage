# A scene sent from the garage page

View, Send scene shares one picture, `garage-scene-<date>.jpg`:
an ordinary picture of the view with every setting inside it (JPEG APP15 blocks, id LGSCENE1). Nothing else is needed.

## Render it

`hwq run --gb 5 -- python -u tools/film/scene_render.py <jpg> <work dir> <out.png> [width] [samples]`

Same scene as before: opens its saved project and draws it.
New scene: rebuilt on the page, put together from the master file, saved as a project, then drawn.
Beside the sent picture: `python tools/film/scene_compare.py <jpg> <out.png> <sheet.jpg>`

Blender is 5.3.1, `C:/Users/Lloyd Gibbs/Blender53/blender-5.3.1-windows-x64/blender.exe`.
Fallback 4.1.1: set `GARAGE_BLENDER_EXE` to it. It cannot open files saved by 5.3.1, so set `GARAGE_BLENDER` to an empty folder too.

## What is kept, in `C:/Users/Lloyd Gibbs/Claude Projects/lotron-garage-blender`

| File | Holds |
|---|---|
| `master.blend` | every car, decor piece, finish and light fitting, built once, switched on by the scene |
| `projects/<key>.blend` | one finished scene: pieces, lights, camera, exposure. Open it in Blender or draw it again |
| `swept.json` | which page options the master has been filled with |

The key comes from the settings, the page and the render code: change any of them and the next render makes a new project.
A whole house needs `--gb 7`, and has no corner views.

## How it goes together

- Pieces: matched to the master by shape and finish, then placed and sized from the page.
- Room and ceiling grid: geometry nodes, from width, depth, height and spacing.
- A piece the master has not met comes from the scene itself and is kept for next time.
- Sign words, light maps, moving light patterns and posed people are used for that scene only.
- Match check: every piece, wall and light against the page. Over 2 mm out, the run stops and names it.

## The steps one by one

1. What was set: `python -c "import sys;sys.path.insert(0,'tools/film');import scene_file as f;print(f.summary(f.read(sys.argv[1])))" <jpg>`
2. On the page: `scene_export.py . <jpg> <work dir>` writes scene.glb, scene.json and page.png. It stops with exit 1 and names any setting or piece that did not come back the same.
3. In Blender: `scene_blender.py -- <work dir> <out.png> [width] [samples]` builds and saves the project, `scene_again.py` draws it.
   Every corner of the room: add `look` to step 2 and a view number, 1 to 4, after the samples in step 3.

New car or piece on the page: `python -u tools/film/scene_sweep.py <any sent jpg> <work dir>` adds it to the master (it runs its own hwq jobs).

A copy that was re-saved or sent through an app that shrinks pictures loses the settings: step 1 says "no scene". Ask for it again by Send scene.
