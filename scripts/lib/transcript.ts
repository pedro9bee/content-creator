import type { Caption } from "@remotion/captions";

export type Word = {
  text: string;
  startMs: number;
  endMs: number;
  confidence: number | null;
  // Set only when this word was re-transcribed by the low-confidence
  // refinement pass; absent means it's the original whisper `small` output.
  source?: "whisper-medium" | "gpt-4o-mini";
};

export type Segment = {
  text: string;
  startMs: number;
  endMs: number;
  words: Word[];
};

const SENTENCE_END_RE = /[.!?…]$/;
// A gap between words long enough to be considered a natural pause.
const SEGMENT_PAUSE_MS = 700;
const MAX_SEGMENT_MS = 6000;
const MAX_SEGMENT_WORDS = 14;

/**
 * whisper.cpp's tokenizer splits some words into BPE sub-tokens (e.g. "ata" + "ques").
 * Only tokens that start with a leading space begin a new word; others are continuations.
 * We merge them so cut points and captions never land inside a word.
 */
export function mergeTokensToWords(tokens: Caption[]): Word[] {
  const words: Word[] = [];

  for (const token of tokens) {
    const startsNewWord = token.text.startsWith(" ") || words.length === 0;
    const trimmed = token.text.trim();
    if (trimmed === "") {
      continue;
    }

    if (startsNewWord) {
      words.push({
        text: trimmed,
        startMs: token.startMs,
        endMs: token.endMs,
        confidence: token.confidence,
      });
    } else {
      const last = words[words.length - 1];
      last.text += trimmed;
      last.endMs = token.endMs;
      if (last.confidence !== null && token.confidence !== null) {
        last.confidence = Math.min(last.confidence, token.confidence);
      }
    }
  }

  return words;
}

/**
 * Groups words into readable segments (for transcript.srt / story boundary search),
 * breaking on sentence-ending punctuation, long pauses, or size limits.
 */
export function groupWordsIntoSegments(words: Word[]): Segment[] {
  const segments: Segment[] = [];
  let current: Word[] = [];

  const flush = () => {
    if (current.length === 0) return;
    segments.push({
      text: current.map((w) => w.text).join(" "),
      startMs: current[0].startMs,
      endMs: current[current.length - 1].endMs,
      words: current,
    });
    current = [];
  };

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const prev = current[current.length - 1];
    const gapMs = prev ? word.startMs - prev.endMs : 0;

    if (prev && gapMs >= SEGMENT_PAUSE_MS) {
      flush();
    }

    current.push(word);

    const durationMs = current[current.length - 1].endMs - current[0].startMs;
    const endsSentence = SENTENCE_END_RE.test(word.text);

    if (
      endsSentence ||
      durationMs >= MAX_SEGMENT_MS ||
      current.length >= MAX_SEGMENT_WORDS
    ) {
      flush();
    }
  }

  flush();

  return segments;
}

/**
 * Converts a flat, chronologically-sorted word list into `Caption[]`,
 * re-adding the leading space between words (mergeTokensToWords stripped it).
 */
export function wordsToCaptions(
  words: { text: string; startMs: number; endMs: number; confidence: number | null }[],
): Caption[] {
  return words.map((w, index) => ({
    text: index === 0 ? w.text : ` ${w.text}`,
    startMs: w.startMs,
    endMs: w.endMs,
    timestampMs: null,
    confidence: w.confidence,
  }));
}

export function segmentsToSrtLines(segments: Segment[]): Caption[][] {
  return segments.map((segment) =>
    segment.words.map((w, index) => ({
      // serializeSrt joins token text with no separator, so re-add the
      // space between words that mergeTokensToWords stripped off.
      text: index === 0 ? w.text : ` ${w.text}`,
      startMs: w.startMs,
      endMs: w.endMs,
      timestampMs: null,
      confidence: w.confidence,
    })),
  );
}
