import {
  STORY_TARGET_SECONDS,
  STORY_MIN_SECONDS,
  STORY_MAX_SECONDS,
} from "./config";
import { wordsInStoryRange, type EditedWord } from "./timeline";

export type Story = {
  index: number;
  total: number;
  editedStartSeconds: number;
  editedEndSeconds: number;
};

/**
 * A story candidate as written to work/<slug>/stories.json for manual
 * review: same numeric range as `Story`, plus a `keep` decision and a
 * readable text preview so a human (or an AI agent) can judge whether the
 * ~15s clip stands on its own before it gets rendered.
 */
export type StoryCandidate = Story & {
  keep?: boolean; // absent/true = keep, false = discard
  text: string;
};

export function attachPreviews(
  stories: Story[],
  editedWords: EditedWord[],
): StoryCandidate[] {
  return stories.map((s) => ({
    index: s.index,
    total: s.total,
    keep: true,
    text: wordsInStoryRange(editedWords, s.editedStartSeconds, s.editedEndSeconds)
      .map((w) => w.text)
      .join(" "),
    editedStartSeconds: s.editedStartSeconds,
    editedEndSeconds: s.editedEndSeconds,
  }));
}

/**
 * Filters out rejected candidates and renumbers the survivors sequentially
 * (chronologically, not by array order - a reviewer might reorder the JSON
 * by hand while editing it) so "Parte NN/total" reflects what's actually
 * delivered.
 */
export function selectKeptStories(candidates: StoryCandidate[]): Story[] {
  const kept = candidates
    .filter((c) => c.keep !== false)
    .sort((a, b) => a.editedStartSeconds - b.editedStartSeconds);
  const total = kept.length;

  return kept.map((c, i) => ({
    index: i + 1,
    total,
    editedStartSeconds: c.editedStartSeconds,
    editedEndSeconds: c.editedEndSeconds,
  }));
}

const SENTENCE_END_RE = /[.!?…]$/;
const PUNCTUATION_RE = /[,;:\-–—]$/;
const PAUSE_MS = 300;

type Candidate = {
  endSeconds: number;
  tier: number; // lower is better
  distanceFromTarget: number;
};

function findBoundary(
  words: EditedWord[],
  cursorSeconds: number,
): number {
  const windowStart = cursorSeconds + STORY_MIN_SECONDS;
  const windowEnd = cursorSeconds + STORY_MAX_SECONDS;
  const target = cursorSeconds + STORY_TARGET_SECONDS;

  const inWindow = words.filter((w) => {
    const endSeconds = w.editedEndMs / 1000;
    return endSeconds >= windowStart && endSeconds <= windowEnd;
  });

  if (inWindow.length === 0) {
    // No word boundary in range (unlikely) - just cut at the target.
    return target;
  }

  const candidates: Candidate[] = inWindow.map((w, i) => {
    const endSeconds = w.editedEndMs / 1000;
    const next = inWindow[i + 1];
    const gapMs = next ? next.editedStartMs - w.editedEndMs : Infinity;

    let tier = 4; // word boundary fallback
    if (SENTENCE_END_RE.test(w.text)) tier = 1;
    else if (PUNCTUATION_RE.test(w.text)) tier = 2;
    else if (gapMs >= PAUSE_MS) tier = 3;

    return {
      endSeconds,
      tier,
      distanceFromTarget: Math.abs(endSeconds - target),
    };
  });

  const bestTier = Math.min(...candidates.map((c) => c.tier));
  const bestCandidates = candidates.filter((c) => c.tier === bestTier);
  bestCandidates.sort((a, b) => a.distanceFromTarget - b.distanceFromTarget);

  return bestCandidates[0].endSeconds;
}

export function splitIntoStories(
  totalEditedDurationSeconds: number,
  words: EditedWord[],
): Story[] {
  const boundaries: number[] = [0];
  let cursor = 0;

  while (cursor < totalEditedDurationSeconds) {
    const remaining = totalEditedDurationSeconds - cursor;
    if (remaining <= STORY_MAX_SECONDS) {
      boundaries.push(totalEditedDurationSeconds);
      break;
    }
    const boundary = findBoundary(words, cursor);
    boundaries.push(boundary);
    cursor = boundary;
  }

  const total = boundaries.length - 1;
  const stories: Story[] = [];
  for (let i = 0; i < total; i++) {
    stories.push({
      index: i + 1,
      total,
      editedStartSeconds: boundaries[i],
      editedEndSeconds: boundaries[i + 1],
    });
  }

  return stories;
}
