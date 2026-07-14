# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repo is

A Remotion project with two things in it:

1. A stock Remotion scaffold (`src/HelloWorld/`, `src/Root.tsx` compositions `HelloWorld`/`OnlyLogo`) - the default starting point, mostly untouched.
2. **The actual point of the repo**: a local, no-cloud pipeline (`scripts/pipeline/`) that turns one long talking-head video into vertical, captioned "Story" clips (1080x1920, ~15s each) using whisper.cpp for transcription and Remotion for rendering. No paid APIs are required; an optional OpenAI call is the only thing that costs anything, and it's off by default without a key.

## Commands

```bash
npm run dev                      # Remotion Studio (preview compositions)
npm run build                    # remotion bundle
npm run lint                     # eslint src && tsc (note: only lints src/, not scripts/)
npx eslint src scripts           # full lint including scripts/ - use this, not `npm run lint`, when touching pipeline code
npx tsc --noEmit                 # full type-check including scripts/

npx tsx scripts/setup/install-whisper.ts   # one-time: builds whisper.cpp + downloads small/base/medium models

npm run pipeline -- path/to/video.mp4          # steps 1-7: transcribe, detect silence, split into story candidates - then STOPS
npm run pipeline:render -- path/to/video.mp4   # step 8: renders only the reviewed/approved stories
```

There is no test suite / `npm test` script.

## Architecture: the two-phase pipeline

The pipeline is deliberately **two separate commands with a mandatory pause in between**, not one script. `npm run pipeline` (`scripts/pipeline/prepare.ts`) runs steps 1-7 and writes everything to `work/<slug>/`, then stops and prints instructions. A human (or an agent) is expected to open `work/<slug>/stories.json`, read the `text` preview of each ~15s candidate, and mark `"keep": false` on ones that don't stand alone. Only then does `npm run pipeline:render` (`scripts/pipeline/render.ts`) run step 8, and it **re-reads every artifact from disk** rather than reusing in-memory state from prepare - this is intentional, so manual edits to `stories.json` (keep/reject) or `transcript.json` (fixing a mis-transcribed word) actually take effect. Do not try to collapse this back into one script; that would remove the review point the whole design exists for.

`scripts/pipeline/index.ts` does not exist on purpose (it was removed) - there is no "run everything in one process" entry point.

### Data flow / key types

Chasing a bug across steps means following these types through `scripts/lib/`:

- `Word` (`transcript.ts`) - `{text, startMs, endMs, confidence, source?}`, timestamps in the **original** video's timeline. `source` is only set (`"whisper-medium"` | `"gpt-4o-mini"`) when a word got corrected by the refinement pass; absent means untouched `small`-model output.
- `Segment` (`transcript.ts`) - words grouped into readable phrases (`groupWordsIntoSegments`), breaking on sentence-ending punctuation, a ~700ms pause, or size limits. Used for SRT lines, low-confidence detection, and story-boundary search.
- `KeptSegment` (`timeline.ts`) - `{originalStart, originalEnd}` in seconds, **original** video time: the spans that survive after silence removal. Concatenating these back-to-back is "the edited timeline".
- `EditedWord` (`timeline.ts`) - a `Word` remapped into edited-timeline milliseconds (`mapWordsToEditedTimeline`); words that landed inside a removed silence are dropped.
- `StoryCandidate` (`stories.ts`) - a `Story` plus `keep`/`text`, this is the on-disk, human-editable shape in `stories.json`. `selectKeptStories` filters `keep !== false` and **renumbers by sorting on `editedStartSeconds`**, not array order - a reviewer reordering the JSON by hand can't scramble the final "Parte NN/total" numbering.

`scripts/lib/config.ts` has zero `node:*` imports on purpose - it's imported both by Node pipeline scripts and by the Remotion compositions in `src/pipeline/` (which get bundled for the browser/renderer). Don't add Node-only code to it; put Node-only constants (like resolved absolute paths) in the consuming script instead (see how `WHISPER_DIR_NAME` in config.ts becomes an absolute path locally in `03-transcribe.ts`/`install-whisper.ts`, not in config.ts itself).

### Rendering side (`src/pipeline/`)

`MasterClean.tsx` and `Story.tsx` are the two Remotion compositions the render step invokes via `npx remotion render`. Both use `EditedMedia.tsx` (stitches `<OffthreadVideo>`/`<Audio>` Sequences back-to-back per `KeptSegment`, i.e. the actual silence-removal happens here at render time, not by re-encoding). `Story.tsx` additionally overlays `Captions.tsx` (TikTok-style, current word highlighted, via `@remotion/captions`) and a "Parte NN/total" label. `MasterClean` has no captions by design - it's the full silence-removed cut with treated audio, not a captioned deliverable.

`08-render.ts` copies the source video and the enhanced audio into `public/pipeline/<slug>/` before rendering. This isn't optional or a style choice: Remotion's `<OffthreadVideo>`/`<Audio>` only reliably resolve assets through `staticFile()`/`public/`; both a plain `file://` path and a symlink into `public/` were tried and don't work consistently inside the ephemeral bundle `npx remotion render` builds. Don't try to switch this to a symlink or absolute path again without re-verifying against the actual render bundle.

## Known hardware-specific gotchas (this dev machine: Intel Mac)

- whisper.cpp's Metal/GPU backend hangs indefinitely on `ggml_metal_library_init` on this machine. Every whisper invocation passes `--no-gpu` (`WHISPER_ADDITIONAL_ARGS` in `config.ts`) - this is required, not optional, here.
- whisper pads every input clip to its internal ~30s processing window regardless of actual audio length. This means refining a 5-second low-confidence segment with the bigger `medium` model costs about the same as transcribing a full 30s window (~3-5min on this hardware). `scripts/lib/refine-transcript.ts` sorts flagged segments by confidence and caps how many get refined via `MAX_SEGMENTS_TO_REFINE` for exactly this reason - raising that cap has a real, multiplying time cost.
- `LOW_CONFIDENCE_THRESHOLD` (0.3) was tuned down from an initial 0.5 after finding that 0.5 flags the majority of segments in normal conversational PT-BR speech (many correctly-transcribed common/filler words score under 0.5). If confidence-threshold behavior looks wrong, check the actual confidence distribution before assuming the threshold is the bug.
- `03-transcribe.ts` writes `transcript.json`/`.srt` to disk **before** running the refinement pass, then overwrites after - so an interrupted/killed refinement pass doesn't lose the underlying transcription.
