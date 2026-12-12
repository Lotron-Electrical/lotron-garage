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
