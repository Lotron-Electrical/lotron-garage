# Music visualiser brief: Lloyd's words, 12 Dec 2026

His exact words, in the order he sent them (relayed by Joe). This sits above `UNDERSTANDING.md`: where the two disagree, this wins.

## The goal

19:02
> The result is that the audience becomes entranced

19:01
> Music is a story, and the story exists for the listener to feel something

19:02
> The visuals must communicate the same feeling that the ears have, to the eyes as well. Which completes the experience

## In the order he said it

**18:50 to 18:51**, after watching the spectacle tier on Dream Dog:
> Patterns look kind of just cobbled together like a sequence

> Maybe some more variety. The moments of silence were hit well

> But it still doesn't capture the details and layers and motifs of the music

> Like, music is made up of lots of little patterns

**18:51**
> I think what needs to be done is the patterns need to be found.

> Each little motif, or phrase

> Within their layers

**18:52**
> And the variations of each motif

**18:53**, a video with no words: https://youtu.be/cT05-mrSnhg (12tone, "Finding The Motif"). What it adds:
- **Three kinds of motif:**
  - harmonic: a set of chords
  - melodic: a note shape that recurs on other pitches
  - rhythmic: a rhythm on any notes
- **A motif recurs and transforms**, and stays recognisable by its shape.
- **A leitmotif** stands for a character.

**18:58**
> I think the important thing here as well is that all the visuals need to connect with the music intentionally. There cannot be any filler or placeholder visuals.

> Everything must be designed for a reason and needs to match the timing, tones and rhythm of the specific part of the music it represents

**18:59**
> Music is meaning, the same way that language is. It's just a different language.

> The visuals in this context are like, the second half of the music. So they need to complete communicating the musical ideas

**19:01**, replying to "each motif gets read for what it is saying: tension, question, answer, return or release":
> As well as story, character, identity, texture, feeling, expression, emotions

**19:01**
> Music is a story, and the story exists for the listener to feel something

**19:02**
> The visuals must communicate the same feeling that the ears have, to the eyes as well. Which completes the experience

**19:02**
> The result is that the audience becomes entranced

**20:07**, with two phone screenshots taken 4 s apart during a song:
> Not enough visual contrast during the music

What the screenshots show: one frame has the ceiling nearly out and the other has it pale white, but the room, floor and car stay the same dim purple wash, so two different moments look alike. Cause found in the code: the live view runs auto exposure (`LX.K`, index.html ~line 1132, eased over about 1 s). When the ceiling dims, the picture is brightened back up, which cancels the contrast the music asked for.

**20:15**
> there isn't enough contrast light and dark. Colours should really pop instead of looking washed out

**20:24**
> Also for the music, it's extremely important the visual effects sync up with their associated sounds, in terms of rhythm/beats

## Rules that follow from it (checked before anything ships)

### 1. Find before you draw
1. Split the track into layers.
2. Find every motif and phrase in each layer: rhythmic, melodic and harmonic.
3. Find each motif's variations, matched by shape and not by exact notes.
4. Show the motif map before designing any visuals.

### 2. Read every motif and layer for what it carries
- The list:
  - tension, question, answer, return, release
  - story, character, identity, texture, feeling, expression, emotion
  - anything else it carries, such as energy, weight, space, distance, warmth, momentum, intimacy
- Write down what the listener is meant to feel at each part of the track before designing its visuals.

### 3. One visual character per motif
- It keeps its identity every time the motif returns.
- It changes exactly the way the motif changes.
- All layers play at once, not one look after another.

### 4. Nothing unowned
- Every visual element lists its source: layer, motif and variation.
- Its timing, pitch and rhythm come from that source.
- An element with no source is cut, including looks that just cycle.

### 5. Eyes match ears
- For each part of the track, name the feeling the audio gives.
- Then watch the visuals with the sound off and judge them against it.

### 6. Trance
- Anything that breaks the trance is a fault: a jarring cut, a visual with no source, a dead patch.
- Silence handling stays. He said it works.

### 7. Contrast you cannot miss (20:07)
- Use real contrast between moments: dark against bright, colour against colour, still against moving.
- A change in the music must be a change on screen you cannot miss.
- During a song, exposure is fixed for the whole track, so a dark moment stays dark and a bright one is bright.
- Colours stay saturated, not pale white.
- The room, floor and car take the light of each moment, not one constant wash.

### 8. In sync, measured (20:24)
- Every visual hit lands on its own sound's hit: the onset of that layer, not the general beat.
- Checked by measurement: render, find each visual hit's frame, compare it with that sound's onset time.
- Target under one frame (17 ms) early or late; audio output delay is allowed for.

## 13 Dec 2026, evening: a time-coded production, not reactions

Lloyd's words, 18:55 to 19:01 (playing U Won't by INJI on the live site):
- "Music visualiser effects cannot be low frame rate jaggy"
- "The visuals is completely missing the vibe"
- "A lot of the effects are missing the beat"
- "The different motifs aren't being represented. Ideas are missed"
- "The high hats aren't being listened to. The bass line, unrepresented." "So much more"
- "It's like the music is just having random animations played on top of it."
- "the music needs to be analyzed and understood and a proper professional high quality time coded animation is played over the top as if it's a multimillion dollar production"
- "Stop cutting corners and being like oh yeah this is good enough." "The final animations need to feel like someone has pain stakingly animated it"

### 9. Smooth every frame
- The show's clock is the audio clock, monotonic and interpolated every frame. No stepping, no snapping back.

### 10. Every layer heard and answered
- Every audible layer of any track (kick, bass line with its pitch movement, hats, claps, vocals, leads, fills) is detected and owns its own clearly visible light answer, on time.
- For each test track, a table: layer, detected or not, what the eye sees. Every "nothing" is a fault.

### 11. A score, not a reaction
- The whole track is analysed first, then written as a time-coded cue sheet: one scene per section, one light idea per motif that returns when the motif returns, every hit a cue at its exact time.
- Playback renders the cue sheet locked to the audio clock.
- With no file (mic or tab audio) only live reaction is possible; the full show needs the song file.

### 12. Hand-animated quality, and the gate
- It must look painstakingly animated to the track, cue by cue, never generated-looking. Never call it good enough.
- Nothing about music mode goes live or is called done on our own say: a full-length phone-size clip with audio of each test track (U Won't by INJI, Dream Dog) plus the cue sheet goes to Joe, who watches both against the track first. Every passage still weak is listed honestly.

### 13. The arrival firework is the quality bar (19:06)
Lloyd: "I want all the animations to have the same level of impact in different styles as the firework animation that plays when the car comes in. That animation looks really good because there's a lot of intention behind it. The car arrives and stops and there's a pause and then the animation plays slowly and spreads out like a beautiful firework and glitters and glistens. The reason it does that is because it's as if it's celebrating and communicating the emotion of the car arriving does that make sense. I need the different emotions captured in the music and different animations in all different styles and types and different approaches creatively unique and all different from each other in many ways not just copying one another or being too similar. They need to communicate the musical ideas and the emotion behind the track."
- A reference for quality, not a template to copy. Every animation needs: a reason (a named musical idea or emotion), staging (setup, pause, release), its own pacing, and detail in the tail (glitter, glisten, decay).
- The set differs in kind: motion type, shape, speed, texture, where on the ceiling, how it starts and ends. Not variations of one field.
- Each cue in the cue sheet states: the musical idea, the emotion, why this animation says it, how it differs from the others.

### 14. Nothing free-running; ideas, not instruments; curated (19:08-19:09)
Lloyd: "Also having different animations spin really fast or flesh really fast in a way that's not in time looks terrible" (flesh = flash). "And in each piece of music there are individual ideas that have their own reasons are you understanding me". "Yeah we don't want anything looking cheap. This needs to look curated".
- Every spin, flash, pulse and sweep takes its rate and phase from the track's grid (beat, bar, subdivision, or the note it answers), starts and ends on a musical boundary, and is fast only when the music is. No fixed timers, no raw-energy speeds.
- The unit of design is the musical idea (phrase, hook, fill, build, drop) and why the music does it (tension, release, surprise, lift, calm). Same instrument, different idea, different light.
- Curated: fewer, chosen, deliberate cues, restraint and black space. A cue with no reason in the cue sheet is cut.

## 15. Wandering camera while a song plays (Lloyd, 13 Dec, repeated 21:52)
"Also another camera path when a song is playing would be good instead of orbit."
"a camera mode that flies around and wonders the scene to get different angles which wood work really well with the music visualizer"
- A camera mode for songs, not the orbit.
- Floats and wanders the room on one smooth path: ceiling angles, low angles, the car when one is in.
- Moves paced to the music: slow drift in calm passages, a new angle on phrase boundaries, never jerky.
- No UI while it runs. A tap leaves it.

## 16. Lloyd 21:51 on the show (watching the 18:34 live build)
- More contrast: real black beside fully lit dots, so what is on is punchier.
- Dim passages still clearly visible; drops and peaks at full brightness.
- Patterns smooth and in time.
- Vary the time scale: some things on the beat, some held or drawn out over a bar or several.
- Hard rule: nothing may look broken, low frame rate, jaggy or glitchy.

## 17. Lloyd 22:05-22:26: drum speed, syncopation, brightness by energy

- Infohazard 22:05: "the effects should have increased in speed to match the energy" when the drums go fast after the slow start.
- Rumble 22:09: "Underwhelming". Hit the beats, variety, contrast, gritty energy.
- Wash Over 22:25: missed the syncopated drums. Drum speed should set the pace of the show, most of all at the drop.
- Wash Over 22:26: dark "at the wrong time in the track".
- Built:
  - `song.pace` per bar, measured from audio onset rates and squared into `S.pc`. It drives every drift clock and the kick step. Drops run at 1.4 or faster.
  - Off-beat kicks and snares send their own stronger field wave.
  - Auto-gain follows section energy: drops are lifted toward full, grooves are scaled by their energy against the loudest section, and calm parts are scaled the same way.
  - Fallback sectioning ignores a quiet tail and keeps the song's own cuts. Short loud dips between lifts become grooves.
  - Kick ring is motion-blurred, and a double kick does not restart it. Rumble single-frame flicker fell from 107 to 46 frames between 0:36 and 1:17.
