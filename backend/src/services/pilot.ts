import { seededShuffle, type Question } from "../../../shared/domain.js";
import { questionRepository } from "./question-bank.service.js";

export const selectDuel = (seed: string, avoid: readonly string[] = []): Question[] => {
  const recent = new Set(avoid);
  const pool = seededShuffle(questionRepository.list(), seed)
    .sort((a, b) => Number(recent.has(a.id)) - Number(recent.has(b.id)));
  const selected: Question[] = [];
  let choices = 0;
  for (const [category, count] of [["c", 2], ["d", 2], ["m", 1]] as const) {
    let remaining = count;
    for (const q of pool) {
      if (!q.id.startsWith(`q-beta-${category}-`)) continue;
      if (q.type === "multiple-choice") {
        if (choices === 2) continue;
        choices++;
      }
      selected.push(q);
      if (--remaining === 0) break;
    }
    if (remaining) return [];
  }
  return seededShuffle(selected, `${seed}:order`);
};
