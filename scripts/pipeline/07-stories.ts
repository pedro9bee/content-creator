import fs from "node:fs";
import path from "node:path";
import { mapWordsToEditedTimeline, type KeptSegment } from "../lib/timeline";
import {
  splitIntoStories,
  attachPreviews,
  type StoryCandidate,
} from "../lib/stories";
import type { Word } from "../lib/transcript";

export function stepSplitStories(
  segments: KeptSegment[],
  totalEditedDurationSeconds: number,
  words: Word[],
  workDir: string,
): StoryCandidate[] {
  console.log("[7/8] Dividindo em Stories (~15s, janela 12-18s)...");
  const editedWords = mapWordsToEditedTimeline(words, segments);
  const stories = splitIntoStories(totalEditedDurationSeconds, editedWords);
  const candidates = attachPreviews(stories, editedWords);

  fs.writeFileSync(
    path.join(workDir, "stories.json"),
    JSON.stringify(candidates, null, 2),
  );

  console.log(`[7/8] ${candidates.length} stories candidatos gerados.`);

  return candidates;
}
