import type { SilenceInterval } from "./silence";
import type { Word } from "./transcript";

export type EditedWord = Word & { editedStartMs: number; editedEndMs: number };

export type KeptSegment = {
  originalStart: number;
  originalEnd: number;
};

export type Timeline = {
  params: {
    silenceMinDurationSeconds: number;
    thresholdDb: number;
    preRollMs: number;
    postRollMs: number;
  };
  totalOriginalDurationSeconds: number;
  totalEditedDurationSeconds: number;
  segments: KeptSegment[];
};

function mergeOverlapping(segments: KeptSegment[]): KeptSegment[] {
  if (segments.length === 0) return [];
  const sorted = [...segments].sort((a, b) => a.originalStart - b.originalStart);
  const merged: KeptSegment[] = [sorted[0]];

  for (const seg of sorted.slice(1)) {
    const last = merged[merged.length - 1];
    if (seg.originalStart <= last.originalEnd) {
      last.originalEnd = Math.max(last.originalEnd, seg.originalEnd);
    } else {
      merged.push({ ...seg });
    }
  }

  return merged;
}

/**
 * Silences -> segments to keep, in original-video time (seconds).
 */
export function silencesToKeptSegments(
  silences: SilenceInterval[],
  durationSeconds: number,
  preRollMs: number,
  postRollMs: number,
): KeptSegment[] {
  const preRollSec = preRollMs / 1000;
  const postRollSec = postRollMs / 1000;
  const sortedSilences = [...silences].sort(
    (a, b) => a.startSeconds - b.startSeconds,
  );

  const raw: KeptSegment[] = [];
  let cursor = 0;

  for (const silence of sortedSilences) {
    if (silence.startSeconds > cursor) {
      raw.push({
        originalStart: cursor,
        // keep a bit of the tail after speech, into the silence
        originalEnd: Math.min(durationSeconds, silence.startSeconds + postRollSec),
      });
    }
    // resume a bit earlier than the exact detected speech onset
    cursor = Math.max(0, silence.endSeconds - preRollSec);
  }

  if (cursor < durationSeconds) {
    raw.push({ originalStart: cursor, originalEnd: durationSeconds });
  }

  return mergeOverlapping(raw);
}

/**
 * Pushes segment boundaries outward so they never land inside a
 * transcribed word - only in silence/gaps between words.
 */
export function snapSegmentsToWordBoundaries(
  segments: KeptSegment[],
  words: Word[],
): KeptSegment[] {
  const snapped = segments.map((seg) => {
    let { originalStart, originalEnd } = seg;
    const startMs = originalStart * 1000;
    const endMs = originalEnd * 1000;

    const wordAtStart = words.find(
      (w) => w.startMs < startMs && startMs < w.endMs,
    );
    if (wordAtStart) {
      originalStart = wordAtStart.startMs / 1000;
    }

    const wordAtEnd = words.find((w) => w.startMs < endMs && endMs < w.endMs);
    if (wordAtEnd) {
      originalEnd = wordAtEnd.endMs / 1000;
    }

    return { originalStart, originalEnd };
  });

  return mergeOverlapping(snapped);
}

export function totalDuration(segments: KeptSegment[]): number {
  return segments.reduce(
    (sum, s) => sum + (s.originalEnd - s.originalStart),
    0,
  );
}

/**
 * Maps a timestamp in the original video to its position in the edited
 * (silence-removed) timeline. Timestamps that fall inside a removed
 * silence are clamped to the cut point.
 */
export function originalToEditedSeconds(
  segments: KeptSegment[],
  originalSeconds: number,
): number {
  let edited = 0;
  for (const seg of segments) {
    if (originalSeconds <= seg.originalStart) {
      return edited;
    }
    if (originalSeconds < seg.originalEnd) {
      return edited + (originalSeconds - seg.originalStart);
    }
    edited += seg.originalEnd - seg.originalStart;
  }
  return edited;
}

/**
 * Returns the slice of `segments` (in original-video time) that makes up
 * the [editedStart, editedEnd) range of the edited (silence-removed)
 * timeline. Segments that only partially overlap the range are clipped.
 */
export function sliceKeptSegmentsByEditedRange(
  segments: KeptSegment[],
  editedStart: number,
  editedEnd: number,
): KeptSegment[] {
  const result: KeptSegment[] = [];
  let cursor = 0;

  for (const seg of segments) {
    const segLen = seg.originalEnd - seg.originalStart;
    const editedSegStart = cursor;
    const editedSegEnd = cursor + segLen;

    const overlapStart = Math.max(editedStart, editedSegStart);
    const overlapEnd = Math.min(editedEnd, editedSegEnd);

    if (overlapStart < overlapEnd) {
      result.push({
        originalStart: seg.originalStart + (overlapStart - editedSegStart),
        originalEnd: seg.originalStart + (overlapEnd - editedSegStart),
      });
    }

    cursor = editedSegEnd;
    if (cursor >= editedEnd) break;
  }

  return result;
}

/**
 * Maps transcript words onto the edited (silence-removed) timeline, in
 * milliseconds. Words that were fully inside a removed silence are dropped.
 */
export function mapWordsToEditedTimeline(
  words: Word[],
  segments: KeptSegment[],
): EditedWord[] {
  const result: EditedWord[] = [];

  for (const word of words) {
    const centerSeconds = (word.startMs + word.endMs) / 2000;
    const containingSegment = segments.find(
      (s) => centerSeconds >= s.originalStart && centerSeconds <= s.originalEnd,
    );
    if (!containingSegment) continue;

    const editedStartSeconds = originalToEditedSeconds(segments, word.startMs / 1000);
    const editedEndSeconds = originalToEditedSeconds(segments, word.endMs / 1000);

    result.push({
      ...word,
      editedStartMs: editedStartSeconds * 1000,
      editedEndMs: editedEndSeconds * 1000,
    });
  }

  return result;
}

/**
 * Words (in edited-timeline time) fully contained within
 * [startSeconds, endSeconds) - used both for building a story's text
 * preview and for building its story-local caption words at render time.
 */
export function wordsInStoryRange(
  editedWords: EditedWord[],
  startSeconds: number,
  endSeconds: number,
): EditedWord[] {
  const startMs = startSeconds * 1000;
  const endMs = endSeconds * 1000;
  return editedWords.filter(
    (w) => w.editedStartMs >= startMs && w.editedEndMs <= endMs,
  );
}
