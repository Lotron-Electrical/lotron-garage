# Music mode: what Lloyd asked for, what I heard, and how the lights will tell it

Written 2026-12-12 before the build is called done, for Lloyd to read first.

## 1. The brief, in Lloyd's words

- 02:00: "a sophisticated system, not just reacting to sounds ... creatively interpreting the music that's playing like a VJ would in a nightclub"
- 11:24: the current one "didn't capture the nuance and the energy of the track", and it was "very low frame rate and looked low effort"
- 11:27: "many layers and motifs, as well as the fundamental elements like percussion and rhythm. The track also has a vibe ... capture all of these elements and tell a story. Not just blink lights in time to the music ... generate an emotional response in the viewer"
- 11:31: "any track ... a unique experience each time or with each track ... capture and communicate the emotion behind the music"
- 11:31: "I don't want any corners cut"

What I take from that:

- The test is whether it moves you.
  - Being in time is the minimum, not the goal.
- The lights must show the song's structure:
  - which instruments are playing
  - the hooks that come back
  - where tension builds and where it is released
  - the mood
- It must work for any song, with no hand tuning.
  - Two different songs must look clearly different.
- It must flow smoothly at full frame rate on a phone.

## 2. Dream Dog, listened to whole

How I listened:
- Separated the drums from the tonal parts (harmonic/percussive separation).
- Mapped where the kick, snare and hats land in each bar of each section.
- Tracked the bass note of every bar.
- Read the lead melody note every half beat.

Tools: `mus/show.js` (the in-page analyser) and librosa on this PC.

The track overall:
- 150 BPM, played with a half-time feel: the snare lands on beat 3, so it feels like 75.
- Key: A minor.
- Chord loop, one chord per bar: **A, A, F#, G**.
  - The rising F# to G pulls back home to A every 4 bars.
  - That gives it its bittersweet, hopeful lift.
- The lead hook bounces E to A, then F#, then G.
  - It is the same in both drops, so it is the song's motif.

| Time | What is playing | What it feels like |
|---|---|---|
| 0:00 - 0:13 | One soft pad on A, no drums, no bass | Half asleep, floating. The dream starts |
| 0:13 - 0:51 | The chord loop arrives in the pads; light ticks and quarter-note hats; the pad swells (energy x2.4) | Waking up, anticipation. The last 8 bars rise |
| 0:51 - 1:04 | **Drop 1.** Huge sub bass (the biggest change in the song); the hook enters (G, E, A/E, F#, G); sparse off-beat kicks | Release, weight, the dream becomes real |
| 1:04 - 1:55 | Full groove: syncopated kick (x.x.x.x.....x.x.), snare on 3, busy hats, the hook repeating over the loop. Short breath at 1:26 - 1:29 (the sub cuts out for 2 bars) | Momentum, confidence. The breath makes the return hit harder |
| 1:55 - 2:08 | Back to the opening pad alone | Memory of the start, the comedown |
| 2:08 - 2:20 | The chord loop and ticks return, rising | Second wave of anticipation, quicker than the first |
| 2:20 - 3:37 | **Drop 2.** Same hook, same groove, longer (77 s). A breath at 2:43 | The peak: the hook is now familiar, so it lands as recognition, not surprise |
| 3:37 - 4:03 | Sub gone, pad only, a few kick echoes, fading | Waking up. Resolution, back to quiet |

The story in one line:
- A dream opens.
- It gathers into a hook you get to know.
- It pulls back to the beginning.
- It returns bigger and familiar.
- Then it lets go.

## 3. What the two references do (frames pulled across each whole video)

**Beamhacker x PTMC, "Deep Freeze"** (10 min, a corridor of LED bars). Frames every 6 s, plus 4 per second in two passages.

- **Two colours per section, changed at section boundaries:**
  - lilac
  - then teal
  - then magenta with teal
  - Never a rainbow.
- **Each part of the music has its own fixtures:**
  - The end grid plays the arpeggio as single cells.
  - The ceiling and wall frames carry the kick and the chords.
  - Short streaks fly outward for the hats and percussion.
- **Movement travels.**
  - Frames light one after another down the corridor.
  - Streaks shoot from the centre to the edges.
  - Nothing just blinks on the spot.
- **Builds assemble the structure.**
  - Lines draw themselves in until the whole frame is there.
  - The full-room reveal is saved for the drop.
- **Mostly darkness.** Most frames show less than a third of the fixtures lit.

**Museum Fiasco, "Cluster"** (Playmodes, 2:47).

- **Darkness is the canvas.** About 90 % of frames are near black.
- **Tiny fragments for single sounds.**
  - A few pixels on one tube answer one hit, then fade.
  - Different sounds live on different tubes and in different colours: blue for one layer, amber for another, one red tube for one recurring sound.
- **A motif gets one fixture and one colour**, so you recognise it when it comes back.
- **The full reveal happens once:** every tube lit, for about 2 seconds. It lands because it is rare.

**What our music mode does that they don't**, which is why it falls short:
- It washes the whole ceiling in one colour, all the time.
- It swaps between 10 fixed looks every 8 bars.
- It reacts to loudness only, and only after the fact.
- It has no idea of hooks, sections, or where the song is going.

My first draft of a new version (`mus/show.js`, rendered and watched against Dream Dog at 12:00) had the same flaw:
- A constant purple wash under everything.
- A flat magenta field for the drop.
- The melody grid was lost underneath.

It is not shipping. The design below replaces it.

## 4. How the lights tell the story, for any song

### 4.1 Listen first

When a song is chosen, the page analyses the whole file before it plays. That takes about 3 s on this PC; the phone is still to be measured.

It finds:
- tempo and beat grid
- bars and downbeats
- the chord root of every bar
- key, major or minor
- sections, and which sections repeat (a returning chorus is recognised as the same theme)
- each section's role in the story: intro, build, drop, groove, breakdown, outro
- breaths (a 1 to 2 bar cut inside a loud section)
- every kick, snare and hat hit
- the lead notes, with their pitch
- bass and pad levels across the song, scaled to that song's own quietest and loudest parts

Because the song is known in advance:
- A build is known to be a build before the drop arrives.
- A breath is known to end.

### 4.2 Darkness is the default

A dot is dark unless a part of the music is playing through it. There is no background wash.

### 4.3 Each layer owns a place on the ceiling and a way of moving

| Layer | Where | How it moves |
|---|---|---|
| Kick | The outline of the ceiling | A frame of light that steps inward one ring per kick and fades, like the corridor frames |
| Snare / clap | A bar across the room | Lights across the width, then slides toward the back as it fades |
| Hats | Lanes running the length of the room | Single-dot ticks that chase along their lane; more lanes are alive the busier the hats are |
| Bass | The front of the room | A deep-coloured band whose depth into the room follows the bass level: the room fills from the front as the bass swells |
| Lead / hook | The middle of the ceiling | Each note lights a short column placed by its pitch (low left, high right) and leaves a fading trail, so the melody draws its contour. The same hook draws the same shape every time: that is how a motif is recognised |
| Pads / chords | Thin slow diagonal lines, only where the pads lead (intro, breakdown, outro) | Drifting; their colour moves with each bar's chord, so a chord loop shows as a colour loop |

### 4.4 The story's big moments

- **Build:**
  - The fixtures come online one by one: outline, then lanes, then the middle.
  - Movement speeds up.
  - Colour bleaches toward white.
  - The last half beat goes black.
- **Drop:**
  - One white reveal of the whole ceiling, a single time.
  - Then the section's two colours, with every layer that is playing.
- **Breath:**
  - Everything is pulled into one point in the middle, held there.
  - Then it springs back when the bass returns.
- **A repeat of a section:**
  - Same layout and same hook shape, so you recognise it.
  - The colour moves one step further round the wheel.
  - The second drop also gets mirror symmetry (one more layer) and a bigger reveal than the first.
- **Breakdown:** returns to the intro's look (the memory of the start), cooler and dimmer.
- **Outro:**
  - Fixtures go offline in the reverse order they came on.
  - The last thing left is the pad line, fading to black.

### 4.5 Mood becomes colour and movement

- **Minor or major:** minor keys start in the cool half of the colour wheel (blue, violet, teal); major keys in the warm half (amber, magenta, coral).
  - The key picks the exact starting hue, so songs in different keys start in different places.
- **Two colours per section:**
  - one main colour
  - one accent about 150 degrees round the wheel
- **Tempo and how busy the track is** set the speed of travel, trails and drift.
  - A calm song drifts.
  - A driving song races.
- **Brightness of the sound** (bright synths versus dark pads) sets saturation and how much white is used.
- **Each song gets its own layout variant**, from a fingerprint of its tempo, key and structure:
  - which way the hats travel
  - whether kick frames step inward or outward
  - symmetry on or off

Two songs never share palette, motion and layout unless they are musically alike.

### 4.6 Smooth, at full frame rate

- Every look is a continuous function of song time: positions travel, envelopes rise and decay. Nothing is re-rolled at random each frame.
  - Today's looks re-pick random sparkles 10 to 16 times a second; that is what reads as low frame rate.
- **The light runs on the audio's own clock:**
  - the media element time, carried smoothly between its updates
  - minus the output latency, so light lands with sound
- **Phone frame rate is measured, not assumed.**
  - The car reflection currently re-renders 6 views of the room every frame, which is the largest cost on a phone.
  - It will update less often while music mode runs if the phone measures under 55 fps.

### 4.7 The spectacle tier: when the story reaches for something extraordinary

Lloyd, 12:25 and 12:29: the simple shapes are right for the quiet parts, but big moments need complex, expressive, entrancing looks. Fractals and fireworks are examples of the standard, not the list. Think outside the box.

**The rule:**
- Quiet parts keep the simple layers from 4.3.
- Grooves get a rich look underneath the simple layers, held back.
- Drops and peaks get the rich look at full strength. The simple layers stay on top as the rhythm, but they don't lead.
- Fixed story moments always get their own look: build, drop, breath, returning hook, outro.
- Every rich look is driven by the song: chords, notes, kicks, snares, bass, energy. None of them plays on a timer.

**Which song gets which look:**
- Each song shuffles the deck of rich looks with its own fingerprint, so two songs get different looks.
- A section opens on its own look, so a returning chorus is recognised by its look. It comes back escalated: brighter, more of it, mirrored.
- Inside a section the look changes on each 8-bar phrase, the way a VJ cuts on the phrase. One look held 30 s read as stuck.
- Songs with drums draw from the energetic looks. Songs without drums draw from the slow, flowing ones.

**The ceiling is a grid of dots, so every look is designed for it:** bold shapes, motion and glow rather than fine detail.

#### The pattern set

Origin key:
- **Lloyd:** his own example.
- **Found:** from research; source given.
- **Mine:** my own invention for this ceiling.

| # | Pattern | Origin | Musical moment it serves | How the song drives it |
|---|---|---|---|---|
| 1 | **Fireworks:** shells rise, burst into sparks that fall under gravity with trails | Lloyd | Every drop (a volley), big snare accents in peaks | Shell count from energy; burst colour from the section's two colours; sparks per shell from loudness |
| 2 | **Breathing fractal (Julia set)** | Lloyd | Peaks of harmonic songs; returning themes | The fractal's constant moves round a circle set by the bar's chord root, so a chord loop becomes a shape loop. Zoom breathes with the bass; bands cycle with the hats; kicks flash the edge |
| 3 | **Chladni figures:** the nodal lines of a vibrating plate, the shapes sand makes on a plate played by a violin bow | Found: Ernst Chladni (18th c.); cymatics (Hans Jenny); Björk's *Biophilia* tour drove cymatics from the bass ([Wikipedia: Cymatics](https://www.wikipedia.com/wiki/Cymatics), [Wolfram demo](https://demonstrations.wolfram.com/ChladniFigures/)) | Sustained chords, swells in songs with or without drums | The plate's two mode numbers come from the chord root and the lead note, so the harmony literally draws its own figure. The figure morphs over one beat when the chord changes; kicks make the lines shiver |
| 4 | **Rain on a pond:** a real wave simulation, rings that cross and interfere | Found: physics (the wave equation); water caustics | Piano and melody-led music; melodic hooks | Every melody note drops a ring where its pitch sits; louder notes, bigger rings. Low notes drop in the middle. Interference makes patterns no one drew |
| 5 | **Murmuration:** a flock of ~90 birds that wheel, split and rejoin | Found: Craig Reynolds' boids (SIGGRAPH 1987), starling flocks ([Reynolds 1987](https://www.cs.toronto.edu/~dt/siggraph97-course/cwr87), [Wikipedia: Boids](https://Www.Wikipedia.org/wiki/Boids)) | Grooves with busy hats or arpeggios | Speed from energy; cohesion from the bass (tight flock on a heavy bass); each snare is a falcon strike, so the flock flinches away from a point and recloses |
| 6 | **Gravity of the chord** | Mine | Grooves (combined with the murmuration) | The flock's centre of gravity sits at the chord root's place on a circle of fifths. When the chord changes, the whole flock swings across the ceiling to the new root, so the harmony becomes visible motion |
| 7 | **Aurora curtains:** folding vertical veils | Found: nature (the aurora); Olafur Eliasson's atmospheric work | Swells in songs without drums; long breakdowns | Brightness from the pad level; fold speed from tempo; colour slides with the chord |
| 8 | ~~**Living pattern (reaction-diffusion)**~~ **Tried and dropped.** | Found: Alan Turing (1952); the Gray-Scott model; Karl Sims ([reaction-diffusion WebGL](https://www.github.com/piellardj/reaction-diffusion-webgl)) | (was: long grooves) | On the renders it settled into still worm shapes within seconds and then ignored the music for half a minute. Nothing in it follows the beat, so it went |
| 9 | **Kaleidoscope** | Found: a VJ staple (mirror folds) | Second and later drops: the escalation layer | Fold count from the section; spins one turn per 4 bars; the source image is whatever rich look is playing |
| 10 | **Tension lattice that snaps** | Mine | Every build into a drop | A grid of lines tightens as the build rises (spacing shrinks) and shivers at the hat rate. At the drop it snaps: every crossing point flies out as a spark, straight into the drop's fireworks. The tension breaks visibly |
| 11 | **Hook constellation** | Mine | A returning hook | The hook's notes become stars, placed by when in the bar and what pitch. Lines join them in playing order. When the hook returns the same constellation lights again, brighter and with more lines: you see it remember |
| 12 | **Dust breath** | Mine | Breaths (the bass cut inside a drop) | The ceiling dissolves into ~100 drifting motes that fall toward the middle and twinkle on the held note. When the bass returns they burst back out |
| 13 | **Story ribbon** | Mine | The outro | The whole song's energy is drawn as one ribbon down the room, with the drops as bright knots. A playhead walks to the end. The song shows its own shape as it says goodbye |
| 14 | **Constant layers** (kick frames, snare bars, hat ticks, melody columns, bass edge, chord lines) | Mine (4.3) | Always, as the rhythm | As in 4.3 |

**Silence (Lloyd 12:33, taken as taste, not a rule):**
- The analysis finds true silence: the whole spectrum more than 40 dB under the song's loud level for at least 0.12 s.
- Dream Dog has real stops at 1:03.4, 2:33.0 and 2:46.1, all inside drops. The breaths at 1:28 and 3:10 are bass cuts, not silence.
- A short stop inside a loud passage cuts every light to black, so the stop reads as punctuation and the return hits harder.
- A silence in a quiet passage, or a long one, lets the light die slowly like a reverb tail instead.

Other sources read: Leo Villareal's *The Bay Lights*, simple rules layered into complex sequences from live inputs ([50x50 essay](https://50x50.sjmusart.org/villareal/villareal1)), and Jim Campbell's low-resolution LED work, where diffusion lets the eye fill in the picture ([Gizmodo](https://gizmodo.com/these-dazzling-led-sculptures-are-like-giant-kinetic-li-1552063208)).

**Cost:**
- Particle and field looks run on a small internal grid (about 36 x 42 cells), computed once per frame; each dot reads from it.
- Only one rich look runs at a time, plus a crossfade.
- Measured with the CPU slowed 4x (section 6).

## 5. How it will be proven before it is called done

1. **Three very different tracks:**
   - Dream Dog
   - a slow solo piano piece (Gymnopedie No 1, Kevin MacLeod, CC BY)
   - a fast driving track (Volatile Reaction, Kevin MacLeod, CC BY)
2. **For each:** a ceiling video rendered with the song's own audio, watched in full against the track:
   - Does each layer read separately?
   - Does the hook draw the same shape each time?
   - Does the arc build, release and resolve?
   - Do the three songs look clearly different?
3. **The clips go to Lloyd** before the build is called done.
4. **Frame rate measured at phone size.** Then Joe checks it on Lloyd's Samsung.
5. **The track files stay on this PC.** No song is published on the site.

## 6. What the proof found, and what changed (2026-12-12)

Rendered from the real show code against the real audio, then the frames were looked at:

| Track | What the analysis read | What the ceiling did |
|---|---|---|
| Dream Dog | 150 BPM, A minor, drums yes | magenta and teal; kick rings stepping in; snare bars sliding back; build frames converging to white; black half beat, white reveal at 0:51 and 2:20; one-point breath at the bass cuts |
| Gymnopédie No 1 | no drums | no drops, no flashes, no kick rings; low notes bloom slowly from the middle; melody columns hang 4 s; rose to violet to amber |
| Volatile Reaction | 155 BPM, drums yes | red and green; yellow-green build at 1:34; drop at 1:41 |

Fixes the proof forced:
- **Bass was a still block.** Its level sits high for a whole drop, so a lit edge placed by level never moved.
  - Now: the edge follows the bass line's movement above a two-bar running mean. The body behind it is near dark.
- **Lead and snare shared one green.** The lead now has its own pale colour, split from the main hue.
- **A piano piece was read as a dance track** (a "drop" at 0:10, 605 "kicks").
  - New measure: does it have drums. A kit puts weight in the sub band and sharp transients up top.
  - Measured: dance tracks 0.47-0.58 sub share and 9-10 top/low-mid flux; solo piano 0.01 and 0.7.
  - Without drums: no drops, builds, breaths, snares or hats; low notes become slow blooms; status words are Opening, Swell, Quiet, Closing.

Smoothness, measured at 390 x 844 in the page, settled, CPU slowed 4x:
- No music: 20.0 fps.
- Music show: 18.8 fps.
- The show costs about 6 %; every frame is computed from the audio clock, so nothing steps.
- Unthrottled: 112 fps. Real phone fps still needs the real phone.

## 7. Second proof: the spectacle tier on video (2026-12-12, 15:00)

Rendered the rich looks on the same three tracks and watched the frames. What was wrong and what changed:
- **Living pattern taken out.** Still worm shapes, deaf to the music (row 8 above).
- **One look per section was too long.** Looks now change each 8-bar phrase.
- **The pond blew up.** Gymnopédie turned flat pink at 0:32, then black by 0:35. The wave maths read cells it had already moved this step.
  - Now: every step reads only the last full field. Rings fade by damping their motion, not their height.
  - It was grey static: every note dropped a ring. Now one ring per sixteenth at most, and only real notes.
  - Colour: crests in the theme colour, troughs in its partner.
- **Fireworks went dark in a drop.** Dream Dog 2:21: the drums fall out under the bass (3 faint kicks in 6 s), so shells waiting for drums never flew.
  - Now: in a drop they launch on the song's beat grid, every two beats, drums or not.
- Checked every frame of all three songs: no broken values. The brightest frame is the drop flash.

## 8. Story first, phrases not hits (2026-12-13, v4)

What Lloyd said (13 Dec):
- 10:46: "just sort of playing whatever animations, layered on top of each other ... Each effect should have a place for a reason"
- 11:00: "Like 100+ effects"; "Per instrument... But what about the contextual use of the instrument"
- 11:01: "a story that is being told using the lights as a visual medium to express the emotions of the music"
- 11:05: "chain phrases that have multiple notes or multiple sounds so that the motif is completely expressed"

**Cut:** the spectacle tier of section 4.7.
- The 8-bar look deck, fireworks, flock, pond, fractal, Chladni plate, lattice and dust.
- They ran on a timer and stacked on the layers.
- Section 4.7 now describes history only.

**How a song is planned now (`makeShow`, before the first frame):**
1. **Story beats.**
   - Each section of the song is split where an instrument enters or leaves.
   - It needs at least 8 bars, and the new line-up must hold for 4 bars.
   - Line-ups are read per bar: kick, snare, hats, melody, bass.
2. **Feelings of each beat.**
   - From its role, for example:
     - intro: float, question
     - build: tension, rise
     - drop: release, weight, peak
     - groove: momentum, play
     - breakdown: memory
     - outro: letting go
   - From the key: minor adds dark, major adds warm and joy.
   - From a theme coming round again: adds peak.
   - From an instrument entering (adds open, rise) or leaving (adds held, intimate).
3. **Cast.** One layer leads, one answers, one is the ground. Nothing else draws.
   - Drop and groove: drums lead, snare answers, bass is the ground.
   - Intro and breakdown: melody leads, chords answer, pad is the ground.
   - Build: hats lead, snare answers, the build's riser is the ground.
   - A drop whose drums stop for 2 bars hands the lead to the melody.
   - A hook coming back takes the answer's place.
4. **Shapes.** `mus/fx.js` holds the vocabulary, each shape tagged with the feelings it says and its size.
   - 121 distinct shapes, plus 80 turned or doubled versions: 201 in all.
   - 18 phrase paths times 4 ways to resolve: 72 phrase figures.
   - Each speaker takes the shape whose feelings match the beat, for its job: big shapes lead, small shapes answer.
5. **Motifs keep their shape.**
   - In a beat, a layer's main motif has one shape and its other motifs share a second.
   - A variation draws the same shape in the accent colour, mirrored.
   - The same motif in the same kind of beat gets the same shape back.
   - The same kick says something else in the intro than in the drop.
6. **Phrases, not hits.** The lead plays whole phrases.
   - A phrase is two bars of the kick's motif, or a run of melody notes up to a pause.
   - Each hit lights the next point on a path, and a trail chains it to the one before.
   - When the phrase ends, the figure resolves by feeling:
     - draws in: tension
     - blooms out: release
     - flashes: peak
     - fades: letting go
   - The melody's path is its contour: time across, pitch up.

**The ownership table is `song.plan`.**
- One row for every choice: beat time, role, line-up, feelings, job, layer, motif, shape.
- `scratchpad/mus/plan.mjs` prints it.
- Dream Dog has 85 rows.

**Measured:**
- **Sync,** on a synthetic drum track with known hit times. Every hit lands within 17 ms:

  | Layer | Median | Worst |
  |---|---|---|
  | Kicks | +0.6 ms | 7 ms |
  | Snares | -0.3 ms | 1.5 ms |
  | Hats | -0.5 ms | 1.8 ms |

  Two fixes got it there:
  - Hits are stamped at the analysis window's centre, not its start: 21 ms.
  - Each drum hit is re-timed to the steepest 1 ms rise of its band.
- **Tempo** is refined ±3 BPM with no lean toward 125.
- **Cost per frame,** frame plus 896 dots, in node:

  | Song | Median, new | Median, old |
  |---|---|---|
  | Dream Dog | 0.53 ms | 1.13 ms |
  | WA0000 | 1.52 ms | 2.41 ms |

  In headless Chrome on the live page's own modules, Dream Dog runs at 0.60 ms median and 2.2 ms p99.
- **At most 3 speakers at once,** checked every frame of Dream Dog.
- **No bad values** on:
  - a 6 s clip
  - near-silence
  - a pure tone
  - a piano piece
  - Lloyd's 10 tracks
