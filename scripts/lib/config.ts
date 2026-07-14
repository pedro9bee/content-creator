// Plain constants only (no `node:*` imports) - this file is also imported
// by Remotion compositions in src/pipeline/, which get bundled for the
// browser/renderer and can't handle Node built-ins.

export const WHISPER_CPP_VERSION = "1.9.1";
export const WHISPER_DIR_NAME = "whisper.cpp";

export const WHISPER_MODEL_PRIMARY = "small" as const;
export const WHISPER_MODEL_FALLBACK = "base" as const;
export const WHISPER_MODEL_REFINE = "medium" as const;
export const WHISPER_LANGUAGE = "pt" as const;
// This Intel Mac's Metal/GPU backend hangs indefinitely on
// `ggml_metal_library_init`. Force pure-CPU (BLAS/Accelerate) inference.
export const WHISPER_ADDITIONAL_ARGS = ["--no-gpu"];

// Automatic correction of low-confidence transcription: words below this
// confidence get their sentence re-transcribed with WHISPER_MODEL_REFINE
// (local, no cost). If still low-confidence afterwards and OPENAI_API_KEY
// is set, ENABLE_AI_REVIEW asks OPENAI_MODEL for a targeted correction.
//
// 0.5 sounds like a natural bar but isn't: on real conversational PT-BR audio
// whisper's `small` model routinely scores plenty of *correctly* transcribed
// common/filler words below it, so 0.5 flags the majority of all segments
// (confirmed: 259 of ~450 on a real 23min video). 0.3 catches genuine misses
// (proper nouns etc., which scored 0.15-0.30 in testing) without flagging
// most of the transcript. MAX_SEGMENTS_TO_REFINE is a hard time budget: only
// the worst-confidence segments (up to this many) get the expensive medium
// re-transcription (~3-5min each on this hardware - whisper pads every clip
// to its internal ~30s window regardless of actual length).
export const LOW_CONFIDENCE_THRESHOLD = 0.3;
export const MAX_SEGMENTS_TO_REFINE = 40;
export const REFINE_SLICE_PADDING_MS = 300;
export const ENABLE_MEDIUM_REFINEMENT = true;
export const ENABLE_AI_REVIEW = true;
export const OPENAI_MODEL = "gpt-4o-mini";
export const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";

export const WORK_DIR_NAME = "work";
export const OUTPUT_DIR_NAME = "output";

// Long-audio chunking for transcription
export const TRANSCRIBE_CHUNK_SECONDS = 15 * 60;

// Silence detection defaults (configurable)
export const SILENCE_MIN_DURATION = 0.6; // seconds
export const SILENCE_THRESHOLD_DB = -35; // dB
export const SILENCE_PRE_ROLL_MS = 200; // margin before speech
export const SILENCE_POST_ROLL_MS = 300; // margin after speech

// Story splitting
export const STORY_TARGET_SECONDS = 15;
export const STORY_MIN_SECONDS = 12;
export const STORY_MAX_SECONDS = 18;

// Final render
export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;
export const STORY_FPS = 30;
export const VIDEO_CRF = 23;
export const AUDIO_BITRATE = "160k";
