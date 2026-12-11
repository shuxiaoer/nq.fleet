---
name: explainer-video
description: "Turn one topic into a 60-90 second explainer video: a 3Blue1Brown-style animation (manim) plus an ElevenLabs voiceover, embedded in a 公众号 article. Script first, storyboard second, render last."
license: MIT
---

# Explainer video

Turn one topic into a 60-90 second explainer video: a 3Blue1Brown-style animation plus an ElevenLabs voiceover, embedded in a 公众号 article. This is level 4 of the Karpathy 4-level explanation model (L1 prose → L2 diagram → L3 interactive HTML → L4 video). A video is not a slideshow of bullet points. It is a narrative that unfolds in time, where the motion itself carries the meaning.

## When to use video (vs HTML vs diagram)

| The reader needs... | Use | Why |
| --- | --- | --- |
| to read at their own pace, copy a command, look a fact up | L1 prose (`ste100`) | Text is searchable and copyable; video is not. |
| to see a structure at a glance, on one screen | L2 diagram (`diagram`) | A static shape is the point; motion adds nothing. |
| to explore, change a parameter, try things | L3 interactive HTML (`html-explain`) | The reader drives; a fixed video cannot respond. |
| to watch a process unfold, a transformation, a build-up, a story | L4 video (`explainer-video`) | The idea is temporal; motion and voice carry it. |

Video is the right tool when the idea is a process over time (a transform, a camera move, a step-by-step build), when the audience is watching rather than studying (a feed, a 公众号 article), and when one concept fits in 60-90 seconds. Video is the wrong tool when the reader must copy a command, look a fact up, or explore parameters — that is L1 or L3. A video that is just a narrated bullet list is a slideshow; do not ship it.

## Script structure

Write the script before any visual. The script is a two-column document: what is said, and what the viewer sees at that moment. A line with no picture is a line to cut.

1. **One sentence the viewer leaves with.** Everything else earns its place by leading there.
2. **Beats, in order.** Hook → Setup → Mechanism (the bulk) → Proof → CTA. For a concept: question → answer in one line → mechanism → what it changes.
3. **One idea per scene.** Each scene does one visual job. If a scene needs an "and", split it.
4. **Word budget.** Studio pace is ~140-150 words per minute (about 2.5 words/second). 60 seconds ≈ 140 words; 90 seconds ≈ 200-225 words. Read the script aloud with a timer; the recorded voice sets the real length. For Chinese, the same calm pace is roughly 220-260 字/min, so 60 seconds ≈ 240 字.
5. **Concrete before abstract.** Open with the key exercise, not the definition. Never start with a definition.

| Beat | Time | Words (60s) | Job |
| --- | --- | --- | --- |
| Hook | 0-5s | 8-15 | The moment the viewer knows, in their words. No company name yet. |
| Setup | 5-15s | 20-25 | The cost or the context, concrete. |
| Mechanism | 15-48s | 50-60 | The one idea, with one concrete example. The largest share. |
| Proof | 48-53s | 10-15 | One real number or result, with its source. |
| CTA | 53-60s | 15-20 | One action, and where. |

## Scene → visual mapping

Map each concept to the 3Blue1Brown technique that carries it. Every movement must be deliberate and must say the same thing as the voice; a movement that says nothing is a pointless animation.

| Concept | Technique | manim |
| --- | --- | --- |
| "A becomes B" (a transform) | ReplacementTransform / TransformMatchingTex | `self.play(ReplacementTransform(a, b))` |
| an equation built up / drawn on | Write / Create | `self.play(Write(eq))` |
| a function or graph | animate a point along the curve (ValueTracker + always_redraw) | `self.play(MoveAlongPath(dot, curve))` |
| a comparison | side by side, then morph one into the other | two `VGroup`s + `Transform` |
| zoom into a region | MovingCameraScene, `frame.animate` | `self.camera.frame.animate.move_to(...).set(width=...)` |
| color coding (semantic) | `t2c` / `set_color_by_tex_to_color_map` | `Text(..., t2c={"x": RED})` |
| "look here" | Circumscribe / Indicate / SurroundingRectangle | `self.play(Circumscribe(mob))` |
| build complexity step by step | add one element, wait, add the next | `self.play(FadeIn(x)); self.wait()` |

Color is semantic, not decorative: one color, one meaning, held for the whole video. The first frame already carries the idea (3b1b's first-frame principle); do not open on an empty screen.

## Voiceover

The voice is the last mile. The pipeline runs without it; the voice is added by a human with the key.

- **Voice selection.** Pick a voice whose training data already carries the delivery you want (calm, explanatory). ElevenLabs: a delivery already in the training data is easier for the model to reproduce; test the voice with your own content before you commit.
- **Pacing.** Studio pace ~140-150 words/min. The `speed` setting runs 0.7-1.2 (default 1.0). Write in a natural narrative style; pacing follows the text.
- **Pauses and emphasis.** Eleven v4 and v3 do not support SSML break tags. Use " ... " for a natural pause (up to 3s), a dash for a short pause, an ellipsis for hesitation, and capitalization for emphasis. Audio tags (`[whispering]`, `[sighs]`) direct delivery.
- **Pronunciation.** Eleven v4 accepts inline IPA in forward slashes (`/.../`); v2 models use SSML `<phoneme alphabet="cmu-arpabet" ph="...">`; a pronunciation dictionary (PLS/TXT) fixes brand and technical terms; alias tags substitute spelling for models without phoneme support.
- **API.** `POST https://api.elevenlabs.io/v1/text-to-speech/:voice_id`, header `xi-api-key`, body `text`, `model_id`, `voice_settings` (stability, similarity_boost, clarity), `pronunciation_dictionary_locators`, `seed`. Output `mp3_44100_128`.

**No-key fallback (the pipeline must run without the key).** Without the ElevenLabs key, ship a silent video with burned captions: each scene's script line is rendered as a caption strip that holds for the scene's whole duration. The script, the storyboard, and the silent render are the deliverable; the voice is added later by a human with the key. Never block the pipeline on the key, and never fake a voiceover.

## Render pipeline

1. **Script** (two-column: audio | visual | on-screen text | source).
2. **Storyboard** (scene → 3b1b technique → manim call).
3. **Scenes** (one `Scene` subclass per beat, or one scene with sections).
4. **Render.** `manim -qh --format=mp4 scene.py SceneName` → `media/videos/scene/1080p30/SceneName.mp4`. Use `-ql` for a draft, `-qh`/`-qk` for the final. `--fps` and `--resolution` set the frame rate and size.
5. **Voiceover (human-only, key).** ElevenLabs API → `voice.mp3`; mux with `ffmpeg -i video.mp4 -i voice.mp3 -c:v copy -c:a aac -shortest out.mp4`.
6. **Embed (human-only).** In the 公众号 editor, insert the video with the 「视频」 component (素材库 local upload, approved). The API `upload_video` path cannot put a video into 正文; `<video>` and `<iframe>` are stripped. So the embed is a human step. Alternatives: a 腾讯视频 embed code in the SVG editor, or a GIF/MP4 link as 阅读原文.

**Canvas/HTML fallback.** If manim (Python + Cairo + LaTeX) is too heavy for the topic, render the same storyboard from an HTML/canvas animation and capture frames to mp4 (ffmpeg, or Playwright frame capture). The script and storyboard are unchanged; only the renderer differs.

## Before / after

Before (a plain paragraph):

> "The judge checks the author's work. The author commits code. The judge binds the receipt to the commit SHA. The ledger stores the receipt. A reader can verify the receipt offline. A PASS on an older commit is stale."

After (a video script + storyboard, 60s, ~140 words):

| Beat | Time | Voiceover | Visual |
| --- | --- | --- | --- |
| Hook | 0-5s | "How do you prove an AI agent didn't fake its own work?" | A receipt with a red wax seal, stamped. |
| Setup | 5-15s | "The author commits code. A second agent, the judge, checks it." | Two figures: author (left), judge (right). A commit arrow. |
| Mechanism | 15-40s | "The judge binds its verdict to the commit SHA. Change the code, and the receipt no longer matches." | The SHA string; a receipt; the code mutates; the receipt cracks. |
| Proof | 40-50s | "A PASS on an older commit reads as stale." | A PASS stamp aging to grey. |
| CTA | 50-60s | "Read the ledger. Verify the receipt." | The ledger; a link. |

## What this skill does not do

- It does not fabricate facts. Every number, name, and claim in the script comes from the source and keeps its ✅/⚠️ mark.
- It does not render the voiceover. The ElevenLabs key is human-only; the skill ships the script, the storyboard, and the silent/captioned render.
- It does not silently fail. If a render or a voice step cannot run, the skill says so in one line and ships what it can.
- It does not make a slideshow. A video that is a narrated bullet list is not this skill's output.
- It does not drop the reader's need to copy or look things up; if that is the need, the answer is L1 or L3, not L4.

## Sources

- 3Blue1Brown (Grant Sanderson), "About" and "Make math videos!" (Summer of Math Exposition) — concrete before abstract, never start with definitions, be visual, every movement deliberate, visual similarity connects ideas.
- 3Blue1Brown × Ben Sparks, "How I animate" — Transform/ReplacementTransform, rate functions (let the maths set the pace), camera moves, t2c color coding, TransformMatchingTex.
- Manim Community docs — Transform, ReplacementTransform, TransformMatchingTex/Shapes, Write/Create, MovingCameraScene, output settings.
- ElevenLabs docs — voice selection, pacing (speed 0.7-1.2), pauses (no SSML break tags in v4/v3), IPA/phoneme/pronunciation dictionaries, TTS API.
- Explainer-script craft (getkeyframes, TapVid, Fliki) — hook/setup/mechanism/proof/CTA, ~140-150 words/min, two-column script, read aloud with a timer.
- 公众号 Media API doc + stylewx — 正文 video embed is human-only (editor 「视频」 component; API video cannot enter 正文; `<video>`/`<iframe>` stripped).
