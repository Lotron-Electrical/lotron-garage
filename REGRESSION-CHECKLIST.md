# Regression checklist: lotron-garage

Every fault Lloyd reports about the garage page adds a row here, with the test that keeps it fixed.
Run all rows: `node --test tests/cues.test.mjs` (every track in mus/cues/index.json; the alignment rows need ffmpeg and the songs' audio and skip without them, so run them on the box that holds tmp/songs.mjs's folder).

| id | rule | kind | test | source |
|---|---|---|---|---|
| garage-peak-out-reacts | In Song mode the peak section of every analysed track is brighter and moves more than every quieter section | node | tests/cues.test.mjs "the peak section out-reacts" | Lloyd 2026-12-14 "This is ninajirachi infohazard. It's during the peak of the song and it's not reacting really much at all" |
| garage-one-owner-per-effect | Each light effect is driven by exactly one sound; removing a sound's hits changes nothing while it is silent; no band or whole-mix level moves any light; the page skips the live analyser, gain and lift while a cue show plays | node | tests/cues.test.mjs "a sound changes the light only while it sounds", "no mixed signal", "the page plays a cue show" | Lloyd 2026-12-14 08:59 "We can't have multiple sounds triggering the same behaviour in the same effect" |
| garage-same-reaction | Inside a section every repeat of kick, snare, hats and bass lands in the same place, same size, same lag | node | tests/cues.test.mjs "every repeat of a sound in a section gets the same reaction" | Lloyd 2026-12-14 08:58 "they move all over the place. It's not consistent with the beat" |
| garage-cue-alignment | The page finds a picked song's cue sheet and lines it up to 10 ms, also for a file that starts late | node | tests/cues.test.mjs "finds this song's cue sheet and lines it up" | Lloyd 2026-12-13 19:01 "a proper professional high quality time coded animation" |
