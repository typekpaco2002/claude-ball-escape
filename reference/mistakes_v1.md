# v1: what is wrong (contact sheet `v1/sheet_v1.jpg` + `python check.py v1/v1.mp4`, 3 of 9 rules pass)

| # | Mistake | Measured | Rule book |
|---|---|---|---|
| 1 | Too short | 50.2 s | the top 3 run 62.6 / 69.2 / 61.9 s |
| 2 | Too few hits, long silences | 112 bounces in 50 s = 2.2 a second; the sound measures 1.5 hits a second; 21 silences over 0.6 s, the longest 1.7 s | top 3: 4.4 / 5.5 / 4.2 hits a second |
| 3 | Rings gone in one blink, others drag | 3 times a ring broke 0.02–0.03 s after the one before; 5 rings took 4.4–5.8 s | steady pace, a bit slower at the end |
| 4 | Not a rainbow | 4 of 12 hue bins (pink → blue → cyan) | refs median 11.5 of 12 |
| 5 | The escape is not the big moment | the biggest motion is at 36 % of the video; the last 15 % moves 0.88× the rest | top 3 peak at 94–98 %; ≥ 1.5× |
| 6 | Dead screen at the end | 2.6 s of a still "ESCAPED!" on black | 19 of 20 end on motion |
| 7 | Outer rings read as one thick band | 12 rings at 18.5 px spacing with a glow: you can't see the gaps or which ring is next | the container reads in 1 s |
| 8 | Broken ring pieces fly through the counter and the title | 12 s, 18 s on the sheet | |
| 9 | Ball is small | 15 px radius on a 1080 px frame (2.8 % of the width) | refs ~5–7 % |
