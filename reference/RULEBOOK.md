# Rule book: bouncing ball / ball escape shorts (measured, not guessed)

Source: the 20 most-viewed shorts (≤ 90 s) from three big channels in this format that came up for "ball escape" / "bouncing ball" searches, 6–7 per channel. Picked on 9.12.2026 by view count from yt-dlp metadata (209 shorts checked).
- Together: **149.8 million views**. Biggest: **30.6 million**. Median: 4.9 million. Smallest of the 20: 3.2 million.
- Measured with `measure.py` and `ending.py`:
  - Every frame at 30 fps: 25,116 frames, 837 s of video.
  - Colour at 2 fps.
  - Hits in the sound from spectral-flux onsets.
  - One 30-frame contact sheet per short, plus every short's first frame on one sheet.
- Their footage is only for measuring. It is never shown or published.

| # | Rule | Measured |
|---|---|---|
| 1 | **No intro.** Frame 0 already shows the whole setup (rings, balls, the container). | 20 of 20 |
| 2 | **One continuous shot.** No edit. | 12 of 20 have zero cuts (median 0); the rest are flashes at the explosion or a comment card popping in |
| 3 | **Length: copy the top 3, not the median.** | median 41.3 s, but it is two groups (~20 s and 45–83 s); the 3 most-viewed (62.6M views together) are 62.6, 69.2 and 61.9 s |
| 4 | **Dark background.** | 18 of 20 (median 74 % of pixels near-black) |
| 5 | **Rainbow.** The colour runs around the whole hue wheel, not one or two colours. | 13 of 20 |
| 6 | **A container you can read in 1 s:** rings, a circle or a spiral. | 13 of 20 |
| 7 | **A live number on screen** (counter, speed, gravity, % broken). | 10 of 20 |
| 8 | **A challenge line at the top** ("Guess the pattern", "Every smash gravity increases", "Will the ball evolve?"). | 8 of 20 |
| 9 | **Replying to a viewer's comment** (the comment card sits on screen at the start). | 8 of 20 |
| 10 | **Something you can hear on every hit.** | median 3.1 hits per second (0.4–5.5); the top 3: 4.4, 5.5 and 4.2 |
| 11 | **The payoff is at the very end.** The biggest burst of motion comes in the last quarter. | 14 of 20 (in 11 of 20 the last 15 % moves 1.5× more than the rest); the top 3 peak at 97, 94 and 98 % of the video |
| 12 | **The title is a question.** ("Can it break the whole spiral?", "How did the 4th ball even miss it?") | 15 of 20 |
| 13 | Loop: the last frame matches the first. | only 4 of 20, so not a rule |
| 15 | **No dead screen at the end.** | 19 of 20 end on motion (still tail median 0.0 s) |
| 14 | 30 fps. | 20 of 20 (as YouTube serves them) |

## What this means for ours
- Open on the rings with the question already at the top. Show the counter from frame 0.
- At least 4 hits a second. Every hit is a note, and the notes are a melody we write ourselves.
  - The big ones use famous songs ("Which song is the bouncing balls playing?"). We don't: on our channel that's a Content ID claim waiting to happen.
- The escape at the end has to be the biggest moment of the whole short: most motion, loudest, brightest.
- Full rainbow across the rings, black background.
- ~60 s like the top 3: about 4–5 hits a second, the escape around 57–59 s, the explosion right after, and the video ends while things still move.

Check any render against these rules: `python check.py <mp4>` (`--refs` prints the same numbers for the 20 references).
