---
name: make-video
description: Write and edit a short vertical video for Reels, TikTok or Shorts about PrepBank. Use when asked for a video, reel or post to get students.
---
1. Read `docs/video-rules.md`. Write three hooks and pick the strongest before anything else.
2. Copy `tools/video/scripts/stop-retyping.json` to a new name and change it. Scenes are `photo`, `phone`, `scan` or `end`. Pictures are `paper`, `picture`, `home`, `guide` and `edit`, taken fresh from the site by `tools/video/capture.mjs`. Add new ones there.
3. `node tools/video/make.mjs NAME --check`, then without `--check`. Needs `ffmpeg` and `npm install` in `tests/`. Add `--voice recording.m4a` for a voiceover.
4. Watch it: `ffmpeg -i tools/video/out/NAME.mp4 -vf "fps=1.25,scale=250:-1,tile=8x3" -frames:v 1 sheet.png`. Captions must not cover what the scene is about.
5. Only claim what the live site does today. Give will the file. Don't post it.
