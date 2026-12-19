# Lumen table (the one table)

RULE (Lloyd 2026-12-18 "Yeah the lumens need to be accurate"; "There should be lumen calculations on the computer from the NGV job"; "No and stop asking"):
every fitting's brightness in the garage sim (dots, linear bars, neon flex, cove, wall wash, floor glow) is computed from real lumens, never by eye:
source lumens per pixel or per metre, times the cover's transmission, into scene light units so the wall and floor levels come out in lux. Bloom and exposure are
tuned to this table, never the other way round. A figure with no record is found from a manufacturer datasheet or our own records and labelled ASSUMED here; the
client is never asked to measure or supply anything. `index.html` holds the same numbers (`COVER_T`, `BAR_HOT_LMPM`, `NEON_LMPM`, `DOT_LM_ALL`, splits) and
`tests/dot_closeup.py` (check `lumens-match-table`) fails if what the page emits stops matching a row below.

MEASURED = a datasheet's or a meter's own measurement. DERIVED = calculated from a stated law. ASSUMED = a recorded or published figure not metered on our parts.

| fitting | source lumens | cover | lumens out | source file and section | status |
|---|---|---|---|---|---|
| dot, opal dome | 76.7 lm per dot, all four channels | its own opal diffuse dome, x1 | 76.7 lm per dot | ENTTEC 73050_SMART_PXL_60_DOT_48V_DATASHEET.pdf p2 (cdn.enttec.com) | MEASURED (datasheet) |
| dot, smoky dome | 76.7 lm per dot | black 32 / opal 60 = x0.533 | 40.9 lm per dot | datasheet p2; cover ratio from ngv-quote memory project_ngv_diffuser_optics.md ("black 32 % T, opal 60 % T") | ASSUMED (cover ratio) |
| linear bar, opal | 502 lm/m hot, all four channels (8.37 lm per pixel at 60 px/m) | opal 60 % | 301 lm/m | ngv-quote/extrusion/model/render/LUMEN-DEEP-DIVE.md s12 (hot 502 lm/m; s5's 419 is the earlier figure; the printed 1,088 is not trusted, s1 and s4); cover s5 and the memory note | DERIVED source, ASSUMED cover |
| linear bar, smoky | 502 lm/m hot | black 32 % | 161 lm/m | same | DERIVED source, ASSUMED cover |
| neon flex, opal sleeve | 426 lm/m (S9 DMX 4000K, through its own silicone) | already in the figure, x1 | 426 lm/m | LUMEN-DEEP-DIVE.md s6 (S9 series datasheet ID 5954311, Jun 2026, p8) | MEASURED (datasheet) |
| neon flex, smoky sleeve | 426 lm/m | black/opal = x0.533 | 227 lm/m | s6 and the memory note | ASSUMED (cover ratio) |
| cove, wall wash, floor glow | the bar tape, 8PXA60-RGBW-12V, as above | opal 60 % | 301 lm/m (hidLux uses LM_BAR) | LUMEN-DEEP-DIVE.md s12 | DERIVED source, ASSUMED cover |

The mixed runs of a custom ceiling (neon flex, extra bars and dots drawn beside the main ceiling) use the same rows: updateLight adds each lit pixel's table lumens (neon 426 lm/m x its length, bar 301 lm/m, dot 76.7 lm, each x the smoky ratio) to the room's light. Check `mixed-runs-in-room-light` bounds the total by the table.

The bar's per-channel shares (R 1.10, G 2.42, B 0.59, W 6.67, the old table's) are kept as the split of the derived total: ASSUMED.
