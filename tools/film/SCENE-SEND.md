# A scene Lloyd sent from the garage page

He builds it on the page, then View, Send scene, Auto Joe. It lands in chief-home/inbox as `garage-scene-<date>.jpg`:
an ordinary picture of his view with every setting inside it (JPEG APP15 blocks, id LGSCENE1). Nothing else is needed from him.

1. What he chose: `python -c "import sys;sys.path.insert(0,'tools/film');import scene_file as f;print(f.summary(f.read(sys.argv[1])))" <jpg>`
2. Rebuild it: `hwq run --gb 4 -- python -u tools/film/scene_export.py . <jpg> <work dir>`
   Writes scene.glb, scene.json and page.png (his view as the page draws it). It stops with exit 1 and names any setting or piece that did not come back the same.
3. Render it: `hwq run --gb 6 -- "C:/Program Files/Blender Foundation/Blender 4.1/blender.exe" -b --python-exit-code 1 -P tools/film/scene_blender.py -- <work dir> <out.png> [width] [samples]`
   To see every setting, add `look` to step 2 and a view number, 1 to 4, after the samples: the same scene from the room's corners.
4. Look at the still beside page.png: `python tools/film/scene_compare.py <work dir>/page.png <still> <out.jpg>`

A copy that was re-saved or sent through an app that shrinks pictures loses the settings: step 1 says "no scene". Ask for it again by Send scene.
