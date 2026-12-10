# claude-ball-escape

A free Claude Code skill that makes "can the ball escape the rings?" satisfying shorts (9:16, ~60 s, 60 fps) entirely in code.
No AI video generator, no editing app, no song: Claude writes the physics, the sound and every frame, then checks its own
render against numbers measured from the most-viewed shorts of the format.

Built from one real run: empty folder to finished short in 55 minutes. Claude measured the top 20 shorts of the format
(149.8 million views together, 25,116 frames), turned the numbers into a rule book, built the short, found that its first
version passed only 3 of 9 rules, and fixed it with three agents side by side (pacing, look, sound) until it passed 9 of 9.

## What's inside
| Path | What it is |
|---|---|
| `SKILL.md` | The workflow Claude follows: project, references, measuring, physics, sound, render, check, fix |
| `reference/RULEBOOK.md` | The rule book measured from the top 20 (no, the average is not what to copy) |
| `reference/mistakes_v1.md` | The 9 mistakes of our first render, with the numbers |
| `reference/prompts.md` | Every prompt from the run, in order |
| `scripts/measure.py`, `ending.py`, `cuts.py` | Measure every frame of your references: motion, colour, darkness, cuts, hits per second, where the payoff is |
| `scripts/check.py` | Checks your render against the rule book, OK/FAIL per rule |
| `scripts/sim.mjs` | Deterministic ball-in-rings physics; plans every ring's gap, replays it as plain physics, 300 versions in ~0.5 s |
| `scripts/music.py` | The soundtrack from the physics: every bounce is the next note of your own melody, a bell and a crack per broken ring |
| `template/` | The Remotion renderer (`src/Bounce.tsx`, `src/style.ts`) |

## Install
1. You need [Claude Code](https://claude.com/claude-code) (paid Claude plan), Node.js 18+, Python 3.10+, ffmpeg, and yt-dlp for the reference step.
2. `pip install numpy scipy pillow soundfile`
3. Copy this folder into your project as `.claude/skills/claude-ball-escape/` (or into `~/.claude/skills/` for all projects):
   ```
   git clone https://github.com/typekpaco2002/claude-ball-escape .claude/skills/claude-ball-escape
   ```
4. Open Claude Code in an empty folder and ask, for example:
   > Make a ball-escape short with 20 rings. Use the claude-ball-escape skill.

## Honest limits
- 2D only. Glassy 3D spirals are a lot more work.
- Simple physics: the ball doesn't spin and there is no air.
- No famous song, so no "guess the song" hook. Use your own melody; a famous song is a Content ID claim waiting to happen.
- The format is crowded. A straight copy won't win; add your own twist (a new shape, a new challenge).
- Download other creators' shorts only to measure them. Never put their footage, music or titles in your video.

## Licences
- This skill: MIT (see `LICENSE`).
- [Remotion](https://www.remotion.dev/license) is free for individuals and companies with up to 3 employees; bigger teams need a company licence.

Made by Max Teach AI. Not affiliated with Anthropic.
