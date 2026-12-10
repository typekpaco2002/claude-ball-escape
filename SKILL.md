---
name: claude-ball-escape
description: Make a "ball escapes the spinning rings" satisfying short (vertical, ~60 s, 60 fps) entirely from code with Remotion. Physics, sound and every frame are code, with no AI video generator and no song. Covers studying the most-viewed shorts of the format by measuring every frame, turning the numbers into a rule book, a deterministic simulation with a seed search for pacing, a soundtrack made from the physics (every bounce is a note of your own melody), and checking each render against the rule book before you post. Use when someone wants a bouncing ball / ball escape / rings short, or wants to copy a viral satisfying format with code.
---

# Ball-escape shorts with Claude Code

What this makes: a vertical short where a ball bounces inside 20 spinning rings. Each ring has a gap, the ring shatters when the ball gets through it, a counter goes down, and the escape ends in a big explosion. Every bounce plays the next note of a melody you own.

Needs: Claude Code (paid Claude plan), Node.js, Python 3 with numpy, Pillow and soundfile, ffmpeg, and yt-dlp for step 2. Remotion is free for individuals and companies of up to 3 people.

## The steps

1. **Project.** "create a new blank Remotion project called bounce, with the Remotion skills". Then copy `template/` from this skill into `bounce/src/` and `bounce/public/`.

2. **References.** Find the most-viewed shorts of the format (big channels and searches), read the view counts with yt-dlp, and keep the top 20. Download them only to measure them. Never put their footage, music or titles into your video.

3. **Measure, don't "analyze".** Claude can't watch a video. If you say "analyze", it looks at a few frames and guesses. Run `python scripts/measure.py refs/videos` and `python scripts/check.py <any mp4> --refs`. You get every frame at 30 fps: cuts, motion, colour, how dark it is, hits per second from the audio, and where the biggest moment is. Write the rule book from those numbers (`reference/RULEBOOK.md` is ours).
   - **Copy the top 3, not the average.** Our median length was 41 s, but the 3 most-viewed ran 62–69 s with 4–5 hits a second and the explosion in the last 5 %.

4. **Physics.** Run `node scripts/sim.mjs --seeds 300 --out bounce/public/sim.json`. It is deterministic: the same seed gives the same video, so nothing is random at render time. For each of 300 versions it works out where every ring's gap has to start so the ring breaks on schedule, then replays the whole run from t = 0 as plain physics and checks it matches. It keeps the best-paced one: escape at ~58.5 s, 5+ hits a second, no silence over 0.5 s, no ring over 4 s, the last rings a bit slower. All 300 take about half a second. With random gap starts instead, 0 of the same 300 passed our rules. Knobs: `sim_cfg.json` next to the script, or `--set '{"g":2100}'`.

5. **Sound from the physics.** Run `python scripts/music.py bounce/public/sim.json bounce/public/music.wav [--melody melody.json]`. Every bounce plays the next note, a broken ring plays a bell and a glass crack, and the escape gets a rising run and an impact. Write your own melody. Don't use a famous song: that is a Content ID claim waiting to happen.

6. **Render.** Run `npx remotion render src/index.ts Bounce out/v1.mp4`.

7. **Check before you post.** Run `python scripts/check.py bounce/out/v1.mp4`. It measures your render the same way as the references and prints OK/FAIL per rule.
   - Also make a contact sheet (24 frames) and look at it like an editor.
   - Our v1 passed 3 of 9. The mistakes are listed in `reference/mistakes_v1.md`.

8. **Fix with three agents in parallel.**
   - **Pacing** owns `sim.mjs`.
   - **Look** owns `Bounce.tsx` and `style.ts`.
   - **Sound** owns `music.py`.

   Each agent gets the rule book and the numbers it has to hit, and touches only its own files. Then re-render and run check.py again. Ours took 29 minutes side by side and went from 3 to 9 of 9 rules.

## Rules that came out of the measuring (top 20 = 149.8M views)
- Frame 0 shows the whole setup, with no intro (20 of 20).
- One continuous shot (12 of 20 have zero cuts).
- Dark background (18 of 20), with the colours going around the whole rainbow.
- A question at the top (15 of 20 titles are questions) and a live number on screen.
- At least 4 hits a second, and every hit is a sound.
- The biggest moment is at the very end, and the last frame still moves.

## What it can't do
- It's 2D.
- The physics is simple: no spin, no air.
- The format is crowded, so add your own twist: a new shape, a challenge, a reply to a comment.

Every prompt from the video is in `reference/prompts.md`.
