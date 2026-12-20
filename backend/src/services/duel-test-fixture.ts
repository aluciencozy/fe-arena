import type { Question } from "../../../shared/domain.js";
import type { QuestionRepository } from "./question-bank.service.js";

const ids = ["c-1", "c-2", "c-3", "c-4", "d-1", "d-2", "d-3", "d-4", "m-1", "m-2"];
const questions = ids.map((id, index): Question => ({
  id: `q-beta-${id}`,
  topicId: "analysis-mathematics",
  type: "numeric",
  difficulty: "core",
  prompt: `Enter the result of ${index} − ${index}.`,
  explanation: "Subtracting a number from itself yields zero.",
  assumptions: ["Use exact arithmetic."],
  provenance: { source: "Test fixture", note: "Numeric fixture for the match protocol." },
  seconds: 60 + index,
  answer: 0,
  tolerance: 0,
}));

export const duelTestRepository: QuestionRepository = {
  list: () => [...questions],
  select: (_seed, count) => questions.slice(0, count),
  get: (id) => questions.find((question) => question.id === id),
};
