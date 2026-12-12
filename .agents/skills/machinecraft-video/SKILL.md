---
name: machinecraft-video
description: Make one @machinecraft.3d Instagram Reel - a 25-45 s science explainer that teaches how one real object works, problem by problem, built and animated in Three.js (WebGL) with real 3D geometry, moving camera and on-screen text, rendered frame by frame in headless Chrome. Use when asked for a Machinecraft video, a new episode, or the stills for one.
---

# Machinecraft 3D Reel

One video = one real object (a machine, instrument, part or device) and the true science of why it is built that way,
told like a science experiment: the viewer should finish knowing *why*, not just *what*. Everything on screen is real 3D built in code with Three.js. Nothing from other channels is reused.
No Blender, no AI video or image models: light, fast, and repeatable on a Mac or a GitHub runner.

## Setup (once per machine)

Run from the repo root (the folder with `engine/` and `episodes/`):
```bash
npm install                      # three + playwright
npx playwright install chromium  # or use installed Google Chrome with PW_CHANNEL=chrome
python3 -m pip install numpy pillow   # for engine/flicker.py
ffmpeg -version                  # must exist (brew install ffmpeg)
```
Check the engine works before building anything new:
`PW_CHANNEL=chrome node engine/capture.mjs ooty-rack-railway qa` must write `episodes/ooty-rack-railway/qa/shot-01.png`.

## Files in this skill

- `SKILL.md`: the rules and the pipeline (this file). Read all of it before starting.
- `references/helpers.md`: copy-ready code for labels (`callout`), cameras that never enter the ground
  (`aimLocal`), cutaways, one look per world and snapped sun shadows.
- `references/spec-template.json`: the shape of `spec.json`, with the fields every episode needs.
- Reference episode in the repo: `episodes/ooty-rack-railway/` (`spec.json` + `scene.js`). Read it before writing
  a new `scene.js`; copy its structure, not its train.

## Format (fixed)

| Item | Value |
|---|---|
| Canvas | 1080x1920, 9:16, 60 fps (`render_fps`), H.264 + AAC, Instagram Reels |
| Length | As long as the story needs: usually 25-45 s, 10-16 shots, a cut every 2.5-3 s |
| Story | The explainer ladder below. Never skip a rung. Payoff loops back to the hook |
| Text | 1 caption per shot, max ~7 words, plain words a 12-year-old gets, bold sans, white with a dark shadow |
| Labels | Every part gets an on-screen callout (pill + leader line) the first time it matters |
| Safe area | No text in the top 250 px, bottom 400 px or right 140 px (Reels UI) |
| Audio | Decided later per channel (voice or music); keep the timeline silent-safe: text alone must tell the story |

## Story: the explainer ladder (every video, every topic)

The owner's rule: explain the truth step by step, like a science experiment. Do not jump to a clever detail
(brakes, a sensor, a number) before the viewer has seen *why* it is needed.

1. **Hook question** (1 shot): the real object doing its job. "How does a train climb a mountain?"
2. **The normal case the viewer already knows** (1-2 shots): how the ordinary version works, with its parts labelled.
   "A normal train: steel wheel on steel rail. It moves only by grip."
3. **Why the normal case fails here** (2-3 shots): show the physics, not just the claim. Draw the invisible forces
   as arrows (grip, gravity, drag, heat, pressure), let them change, and show the failure happen on screen
   (slip, fall, overheat, drift). "On a slope, gravity pulls it back... grip loses, wheels spin."
4. **The idea** (1-2 shots): the first fix, built up in front of the viewer, each new part labelled, then shown
   working. "The fix: a toothed rail + a cog wheel. Teeth lock: no slipping."
5. **The next problem the idea creates, and its fix** (2 shots each, repeat as needed): show the problem first
   (bumpy ride, braking downhill...), then the fix working. Each problem gets its own picture, never just a caption.
6. **Real numbers** (1 shot): the sourced facts, stated only now that they mean something.
7. **Loop payoff** (1 shot): back to the hook picture, now understood.

Write the ladder into `spec.json` as `"story"` before any shot list. A shot list that skips rung 2 or 3 is wrong.

### Truth rules
- The owner's idea of how something works may be partly wrong. Check it against sources, build the true version,
  and tell the owner in one line what was different (e.g. coach brakes are worked by a brakesman per coach,
  not from the engine).
- A "lab" demonstration may exaggerate a slope or a speed to make physics visible. Say so in `spec.json`
  (`lab_note`) and never pair an exaggerated picture with a real number.
- Comparisons beat statements: show normal vs special side by side or one after the other, same camera.

### Labels (callouts)
- Use the `callout()` helper (see the Ooty episode): a dark pill with a cyan border, a leader line and a dot, drawn
  on top, parented to the part so it moves with it. Sprites use `sizeAttenuation: false` so labels keep one
  on-screen size in close-ups and wide shots.
- Keep labels inside the frame and away from the caption (top 250-560 px). Check them on the QA sheets.
- A label sits on the side the camera is on. If the same part is labelled from both sides of the object in
  different shots, re-`place()` it per shot (the Ooty cog label does this).
- A label points at something the viewer can see in that shot. If the part is hidden (a cog behind wheels), change
  the shot (cutaway, closer camera) instead of labelling an invisible part.

## Background matches the situation (owner's rule)

The place on screen is the place the story is in. Decide it per shot in `spec.json` (`"place"`), then keep it.
- The object lives somewhere real (a train on a mountain, a car on a road, a ship at sea): every shot of it,
  including the physics demo shots, stays in that world with its sky, ground and horizon. Never cut to a black
  void because "it is an experiment".
- Only a real change of situation changes the background: inside a machine, in space, under a microscope, a map.
  Then use a dark studio (#07090C) on purpose, and say so in the shot's `"place"`.
- Black is never an accident. Dark-grey parts in shade read as black holes: keep "dark" materials at or above
  #474C56 and paint frames and counterweights in the object's real colours.
- Close-ups of parts inside a machine (cog on a rack, gears in a box): use a **cutaway** — hide the body shell and
  the parts on the camera's side (`cutaway(side)` in the Ooty scene) — rather than putting the camera under or
  inside the body, which fills the frame with dark underside.
- Show sky. A camera looking into a hillside gives a flat green wall. Put story cameras where the view opens
  (for a hillside line: on the hill side, low, looking across the train to the valley and far ridges). Keep far
  ridges low enough that sky shows above them, and give the track a flat shelf so a low camera has room.
- Cameras never enter the ground, a hedge or a tree: clamp the camera above the terrain (`aimLocal` clamp) and keep
  camera spots free of trees.

## No flicker, no mystery objects (owner's rule)

Things that caused flicker or "unknown objects" before, and the fix that is now the default:
- **Aliasing shimmer on thin parts** (rack teeth, rails, handrails): the post-processing composer renders
  off-screen, so canvas `antialias` does nothing. The engine gives the composer a 4x MSAA target. Keep it.
- **Z-fighting**: two faces closer than ~3 mm flicker. Never put a stripe, glass or plate flush with a body face:
  offset 5-10 mm, or make the stripe a band whose top is below the body top. The engine uses a logarithmic depth
  buffer so cm close-ups and km mountains share one frame.
- **Shadow crawl**: a shadow camera that follows the train moves shadow edges every frame. Snap the shadow focus to
  whole shadow texels (`placeSun` in the Ooty scene); use a 4096 map, `normalBias` ~0.02.
- **Sparkles**: small shiny metal teeth/edges flash white at 60 fps. Small metal parts get roughness >= 0.5.
- **Strobing wheels**: spokes that turn near one spoke gap per frame look frozen or flickery. Keep spin below half a
  spoke gap per frame at `render_fps` and ramp speed changes smoothly.
- **Fast camera sweeps** past trees or thin poles read as flicker. Camera moves stay calm (a few metres per second);
  loop endings ease into the opening frame.
- **Mystery objects**: anything on screen is either explained (labelled, captioned) or removed. No unlabelled
  glows or contact markers, no axle floating before its cog appears (show/hide or scale it with its parent),
  no bare 1-pixel lines (a chart is a thick ribbon on a dark card, with a label).

## Look (keep it the same every episode)

- Dark studio (for in-space, inside-a-machine, lab-bench and map situations): near-black background (#07090C)
  with a soft floor fade, no environment clutter.
- Light: one key, one strong rim, one cool fill. The rim gives the sci-fi edge.
- One accent colour per channel: cyan #3FE0FF for energy, glow, motion lines and highlights. Metals stay neutral.
- Materials: brushed steel, anodised aluminium, dark rubber, glass. No flat untextured grey.
- Every object is built from real parts with bevels (no raw cubes or cylinders on screen). Show the inside with an
  exploded view, a cutaway or an X-ray (transparent shell + glowing inner part).
- Camera moves are always smooth (ease in/out): slow orbit, push-in, crane up, macro pass, rack focus. No static shots.
- Moving machines must move for real: wheels roll by distance / radius, gears mesh tooth to tooth (rotation = distance /
  pitch radius), rods follow their crank pins, nothing slides or clips. Speed changes are integrated, never jumped.
- Exposure: keep metals mid-grey (steel ~#9EA4AC, roughness 0.3), environment intensity ~0.14, bloom threshold ~0.93
  so only emissive cyan glows. Over-bright steel + low bloom threshold washes the whole frame white.
- Outdoor objects (trains, cars, bridges) get a cartoon world, not a void: painted gradient sky, puffy clouds,
  layered mountain ridges that turn bluer with distance, toon-shaded ground, trees and local detail (tea rows for
  the Nilgiris). Set `camera.far` to ~9000 or the sky and ridges are clipped to black. Keep the sun to the side of
  the main camera direction, never in front of it. One look (sky, fog, light, tone mapping) for every shot in that
  world; a map shot in that world is a relief model on open grass, not a dark island.
- A "lab" demo that changes a slope tilts the track and the near ground together (the far ridges stay level),
  so the horizon never tilts.
- Portrait 9:16 and a long object (train, bridge): use a 3/4 view, not a flat side view, so the whole thing fits.
- Motion: set `"render_fps": 60` in `spec.json` for smooth 60 fps. Shot timing stays in 30 fps units; `update()`
  must accept fractional frames (interpolate any per-frame arrays).

## Facts

- Use one object and 3-5 facts. Every number must come from a primary or trusted source (NASA, ESA, a maker's
  datasheet, an encyclopedia). Keep the source URL per fact in `spec.json`.
- No invented numbers. Round only where the source rounds. If unsure, drop the fact.
- The sci-fi tone lives in the wording and visuals, never in false claims.

## Pipeline

1. **Pick and check.** Choose the object, write the hook, and collect facts with sources.
2. **Write `episodes/<slug>/spec.json`.** It holds the title, the caption list, and one entry per shot with: start, duration,
   caption, `place` (the world the shot is in), camera move, what is visible (assembled / exploded / cutaway / tilt), and the fact source. Start from `references/spec-template.json`.
3. **Build `episodes/<slug>/scene.js`.** An ES module with two exports:
   - `build({THREE, scene, camera, bloom, spec})` makes the object from parts (Lathe, Extrude, Tube, Torus...),
     materials and lights once;
   - `update(ctx, frame, shot, localFrame)` sets every moving thing, the camera and per-shot looks (x-ray, glow) from the
     frame number only. No clocks, no randomness without a seed: the same frame always renders the same picture.
   The shared engine (`engine/player.html`) does the renderer, tone mapping, bloom and the caption overlay
   (numbers in a caption turn cyan). `episodes/ooty-rack-railway/scene.js` is the reference episode for the explainer ladder, labels, force arrows,
   lab shots and an outdoor cartoon world; `episodes/hubble-gyroscope/scene.js` for the dark studio look.
4. **Self-check every shot, start to end.** `PW_CHANNEL=chrome node engine/capture.mjs <slug> qa` renders 6 frames
   across every shot (first to last frame) to `qa/shot-NN.png` (about 10 s). One still per shot is not enough:
   pops, floating parts and labels sliding off-screen happen mid-shot. Look at every sheet and check the QA list
   below. Fix, re-run `qa`, repeat until every sheet is clean. Stack sheets to save time:
   `ffmpeg -i qa/shot-01.png -i qa/shot-02.png -i qa/shot-03.png -filter_complex vstack=inputs=3 qa/grp.png`.
5. **Render.** `PW_CHANNEL=chrome node engine/capture.mjs <slug> video` renders every frame in headless Chrome and
   writes `final.mp4` with ffmpeg (H.264, crf 17, yuv420p, +faststart). About 4 min for 37 s at 60 fps on an M4 Mac.
   On Linux runners drop `PW_CHANNEL` (Playwright Chromium).
6. **Flicker check (must pass).** `python3 engine/flicker.py <slug>` scans every rendered frame for pixels that jump
   and jump back (A-B-A). It must print `0 flicker frames`. If not, it names the frame, shot and screen spot: look
   at those frames (`ffmpeg -start_number N -i frames/%04d.png -vf crop=...,tile=4x1 -frames:v 1 x.png`), find the
   cause in the "No flicker" list above, fix it, re-render.
7. **Audio** when decided: mux it into `final.mp4` with ffmpeg.
8. **QA before posting.** Watch the whole video. Check that:
   - each caption is readable in 2 s;
   - nothing is cut off;
   - there are no jumps between shots;
   - the facts match their sources;
   - a 1-frame-per-second contact sheet (`ffmpeg -i final.mp4 -vf fps=1,scale=270:480,tile=8x3`) shows every shot as planned;
   - there are no z-fighting, flicker or black frames, and `engine/flicker.py` printed 0;
   - every shot's background matches its situation (`"place"`), and there is no black void by accident;
   - nothing on screen is unexplained: no unlabelled glow, floating part, bare line or giant blurry foreground
     block (a hedge or tree in front of the camera);
   - the story follows the explainer ladder, every rung has its own picture;
   - every part that matters is labelled, no label is cut off or covers the caption;
   - the length fits the story (usually 25-45 s).

## Episode folder

```
episodes/<slug>/
  spec.json   shots, captions, facts with sources
  scene.js    Three.js build + animation
  stills.png  self-check board
  stills/ qa/ frames/  render scratch (not committed)
  final.mp4   the Reel
  caption.txt Instagram caption: 1 line hook, 2-3 lines fact, sources, 5 hashtags
```
