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
