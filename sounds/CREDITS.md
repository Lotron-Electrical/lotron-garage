# Engine sound credits

All files are the Freesound HQ mp3 previews (cdn.freesound.org/previews/...), downloaded 2026-12-09 and not edited.
I checked each licence on the sound's own Freesound page.

- **CC0**: no attribution required. The author is still listed below.
- **CC-BY 3.0 / 4.0**: attribution REQUIRED. Credit the author, give the source link and name the licence, e.g.
  "Ferrari Engine On Back" by Oscar_Patrick (freesound.org/s/812433), CC BY 4.0.

Excluded:
- Any NonCommercial or Sampling+ licence.
- BY-SA (Ferrari 599 V12 on Wikimedia Commons).
- Freesound 536273 (BMW E30 318iS): it is tagged CC0, but its description says "All rights reserved", so its rights are unclear.

Pixabay was not usable: it blocks automated access (HTTP 403). BBC Sound Effects was skipped because of its RemArc licence.

I picked each role (idle / move / start) from level and spectrogram analysis, not by ear. Listen to every file before shipping.

Status key:
- **EXACT**: the exact model.
- **FAMILY**: same make and engine family.
- **SUBSTITUTE**: a close match.
- **CONCEPT**: a fitting engine type for a car that does not exist.

---

## 1. Ferrari 458 (flat-plane 4.5 V8): `ferrari-458/`

| File | Source | Author | Licence | Duration | Match |
|---|---|---|---|---|---|
| idle.mp3 | https://freesound.org/s/857147/ | jtvdb | CC0 | 62.4 s | SUBSTITUTE: a Ferrari, model unknown ("Not sure of the exact car model") |
| move.mp3 | https://freesound.org/s/241083/ | PritzProductions | CC0 | 37.9 s | FAMILY: Ferrari 360 Spider, F131 flat-plane V8 (the 458's predecessor). Gentle revs, mic above the engine of a standing car |
| start.mp3 | https://freesound.org/s/812433/ | Oscar_Patrick | **CC BY 4.0** | 33.2 s | SUBSTITUTE: a Ferrari, model unknown. Start-up from the rear, then idle |

Loop:
- idle.mp3 is steady for 62 s and its start and end levels match. It loops well. There is a slightly louder stretch at 0:25-0:40.

## 2. Ford Mustang Shelby GT500 (supercharged V8): `mustang-shelby-gt500/`

| File | Source | Author | Licence | Duration | Match |
|---|---|---|---|---|---|
| idle.mp3 | https://freesound.org/s/205502/ ("mustang 11") | VacekH | CC0 | 16.9 s | EXACT: GT500 (year not stated), exterior, MKH60 |
| move.mp3 | https://freesound.org/s/205508/ ("mustang 3") | VacekH | CC0 | 17.1 s | EXACT: close, loud pull-away, then fades into the distance |
| start.mp3 | https://freesound.org/s/205510/ ("mustang 7") | VacekH | CC0 | 9.3 s | EXACT: crank and catch, revs, then settles to idle from about 7 s |

Loop:
- idle.mp3 has a blip at 0:00-0:01. Loop from about 1 s. The level wanders a little (-12 to -17 dB), so it is a fair loop.

Spares:
- The same pack has 8 more GT500 clips (205501-205511) if any of these sounds wrong.

## 3. Ford Mustang GT 2005 (4.6 V8): `mustang-gt-2005/`

| File | Source | Author | Licence | Duration | Match |
|---|---|---|---|---|---|
| idle.mp3 | https://freesound.org/s/384059/ ("ford mustang v8 rear") | pastori666 | **CC BY 4.0** | 14.5 s | SUBSTITUTE: a Mustang V8 from the rear, model year not stated (it may not be the 4.6 Modular) |
| move.mp3 | https://freesound.org/s/384058/ ("ford mustang v8 rear 2") | pastori666 | **CC BY 4.0** | 12.3 s | SUBSTITUTE: same car, idle into gentle revs |
| start.mp3 | https://freesound.org/s/384055/ ("ford mustang v8 rear startup") | pastori666 | **CC BY 4.0** | 32.2 s | SUBSTITUTE: same car, crank at about 1 s, then idle |

Loop:
- idle.mp3 is steady (about -20 dB) with a pulsing V8 idle. It loops well.

## 4. BMW M3 E30 (S14 inline 4): `bmw-m3-e30/`

| File | Source | Author | Licence | Duration | Match |
|---|---|---|---|---|---|
| idle.mp3 | https://freesound.org/s/179668/ ("Rally_Cross_Idle and start") | ikbenraar | CC0 | 77.0 s | SUBSTITUTE: rallycross cars idling, engines unknown |
| move.mp3 | https://freesound.org/s/415276/ ("BMWM3_01") | ikbenraar | **CC BY 4.0** | 107.1 s | SUBSTITUTE: a BMW M3, generation not stated, driven hard on an airstrip. It is not low-speed |
| start.mp3 | https://freesound.org/s/425493/ ("BMW 114i E87 Engine Start Idle Off") | Soundholder | **CC BY 3.0** | 26.2 s | SUBSTITUTE: BMW inline-4 (114i), start, about 12 s of idle, then shut-off |

Loop:
- idle.mp3 is steady for 0:00-0:58.
- The cars rev and leave after about 0:60, so loop only the 0:00-0:58 section.

## 5. Tesla Model 3 (EV): `tesla-model-3/`

| File | Source | Author | Licence | Duration | Match |
|---|---|---|---|---|---|
| idle.mp3 | https://freesound.org/s/807728/ ("electric car") | Sam-Mortley | CC0 | 19.5 s | SUBSTITUTE: an unnamed EV's pedestrian-alert hum |
| move.mp3 | https://freesound.org/s/745146/ ("Tesla Back up") | itinerantmonk108 | CC0 | 3.8 s | EXACT make, model unstated: a Tesla reversing, iPhone recording |
| start.mp3 | none | | | | MISSING: EVs make no start-up sound, so none was sought |

Loop:
- idle.mp3 is a synthetic tone. Its level varies (-18 to -28 dB) and the pitch rises in the last 3 s.
- Loop 0:00-0:16. For a reverse-out you could loop move.mp3 instead.

## 6. Nissan Skyline GT-R R34 (RB26 twin-turbo inline 6): `nissan-skyline-r34/`

| File | Source | Author | Licence | Duration | Match |
|---|---|---|---|---|---|
| idle.mp3 | https://freesound.org/s/185151/ ("6-cyl-VintageRaceCar-toStartLine...") | Ears68 | CC0 | 61.1 s | SUBSTITUTE: a naturally aspirated race-built Holden inline-6. Right cylinder layout, but no turbo |
| move.mp3 | none | | | | MISSING |
| start.mp3 | none | | | | MISSING |

Not found:
- No RB26, R34 or any turbo inline-6 recording exists on Freesound, Wikimedia Commons or other open-licence sources.
- The only turbo inline-6 found was a Toyota Supra 2JZ on a chassis dyno (CC0, freesound.org/s/496171). It is full-throttle and distorted, so I rejected it.

Loop:
- This is a poor loop: blips and revs for 0:00-0:21, and a burnout and launch at the end.
- The lumpy race idle at 0:23-0:50 is the only usable loop.

## 7. Concept coupe (CONCEPT): `concept-coupe/`

Suggested engine: a front-mounted, naturally aspirated cross-plane V8 (grand tourer character). All three files are one Corvette, recorded outside.

| File | Source | Author | Licence | Duration | Match |
|---|---|---|---|---|---|
| idle.mp3 | https://freesound.org/s/637175/ ("corvette ext idle3") | kyles | CC0 | 24.8 s | CONCEPT stand-in: Corvette V8 idle |
| move.mp3 | https://freesound.org/s/637186/ ("corvette ext start, drive slow turn around on gravel") | kyles | CC0 | 26.4 s | Slow manoeuvring, ideal for parking |
| start.mp3 | https://freesound.org/s/637185/ ("corvette ext start, idle, pull away slow speed") | kyles | CC0 | 16.3 s | Start, idle, slow pull-away |

Loop:
- idle.mp3 is dead steady (-24 to -26 dB) from start to end. It is the best loop in the set.

Spare:
- A second idle, freesound.org/s/637177 (CC0), was downloaded and deleted. Re-fetch it if a variant is wanted.

## 8. Hypercar concept (CONCEPT): `hypercar-concept/`

Suggested engine: a mid-mounted, naturally aspirated V10. Both files are a Lamborghini Huracán EVO Spyder.

| File | Source | Author | Licence | Duration | Match |
|---|---|---|---|---|---|
| idle.mp3 | none | | | | MISSING as its own file: use 0:03-0:18 of start.mp3 |
| move.mp3 | https://freesound.org/s/564375/ ("Lamborghini Sounds") | JaimeLopes | **CC BY 4.0** | 36.4 s | Door, start at about 5 s, driving off |
| start.mp3 | https://freesound.org/s/564373/ ("Lambo Start Up Sound") | JaimeLopes | CC0 | 22.2 s | Start-up flare, then idle settling |

Loop:
- The idle tail of start.mp3 fades slowly (-34 to -42 dB). It will loop only with a crossfade and gain match.
- The uploader mentions kids' voices in the background later on.

## 9. Le Mans prototype (CONCEPT): `le-mans-prototype/`

Suggested engine: a race-built engine. Real LMP and Hypercar-class cars run twin-turbo V6/V8 hybrids. These files are trackside substitutes.

| File | Source | Author | Licence | Duration | Match |
|---|---|---|---|---|---|
| idle.mp3 | https://freesound.org/s/472611/ ("Idle Engine of a Vintage Race Car") | timothyd4y | CC0 | 62.3 s | CONCEPT stand-in: vintage race car idling, crowd around it |
| move.mp3 | https://freesound.org/s/17608/ ("departing_f3") | Heigh-hoo | CC0 | 32.0 s | Formula 3 cars rolling out of the pit lane at low speed |
| start.mp3 | https://freesound.org/s/472610/ ("Ignition Starting and Engine Rev on a Vintage Race Car") | timothyd4y | CC0 | 36.4 s | Same car as idle: ignition and revs |

Loop:
- idle.mp3 holds -15 to -16 dB for 62 s, so the level loops very well.
- Crowd voices are audible and may give the seam away.

## 10. 80s wedge supercar (CONCEPT, Countach-style V12): `wedge-supercar-80s/`

| File | Source | Author | Licence | Duration | Match |
|---|---|---|---|---|---|
| idle.mp3 | https://freesound.org/s/112075/ ("Lambo idle and rev") | cheesepuff | CC0 | 63.9 s | FAMILY: Lamborghini Murciélago LP670-4 SV V12, a descendant of the Countach V12 line |
| move.mp3 | https://freesound.org/s/112076/ ("lambo rev") | cheesepuff | CC0 | 5.3 s | FAMILY: same car, a single rev |
| start.mp3 | https://freesound.org/s/457559/ ("Lamborghini Engine Start up and Kick Down") | florianreichelt | CC0 | 40.1 s | SUBSTITUTE: a Lamborghini, model unknown. Quiet recording: start at about 0:15, kick-down at about 0:23 |

Loop:
- idle.mp3 fades in over the first second and ends with revs (0:60 onwards).
- 0:02-0:59 is steady (-12 to -14 dB) and loops well.

---

## File check (ffprobe, 2026-12-09)

All 26 files are valid MPEG-1 Layer III. The headers start with the frame sync `FF FB`.
All files are 44.1 or 48 kHz at about 145-190 kbps.
The durations are listed in the tables above.
