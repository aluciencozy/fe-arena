import type { Question } from "../../../shared/domain.js";

const august = "https://www.cs.ucf.edu/registration/exm/fall2026/FE-Aug26.pdf";
const may = "https://www.cs.ucf.edu/registration/exm/sum2026/FE-May26.pdf";
const january = "https://www.cs.ucf.edu/registration/exm/spr2026/FE-Jan26.pdf";

export const productionMath: Question[] = [
  {
    id: "q-beta-m-3", topicId: "analysis-mathematics", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "core", seconds: 75, published: true,
    prompt: `A reduction starts with 2^k input values. Level 0 copies all input values. Each later level compares adjacent pairs and stores one result per pair, continuing until one result remains.

For k = 9, enter two space-separated integers: the number of values copied at level 0, then the total number of pair comparisons across all later levels.`,
    answers: ["512 511"],
    explanation: "Level 0 copies 2^9 = 512 values. The later levels compare 256 + 128 + … + 1 pairs, a geometric sum of 2^9 − 1 = 511.",
    assumptions: ["Every pair comparison produces exactly one stored value; there is no extra comparison at the final level."],
    provenance: { source: may, note: "May 16, 2026 · Section C · Problem 1 · Repeated pairwise array reduction" },
  },
  {
    id: "q-beta-m-4", topicId: "analysis-mathematics", type: "numeric", tolerance: 0,
    difficulty: "stretch", seconds: 100, published: true,
    prompt: `Find the exact value of

Σ (2i^3 + 3i^2 + i), for i = 1 through 18.`,
    answer: 64980,
    explanation: "Using Σi = 171, Σi² = 2109, and Σi³ = 171² = 29241 gives 2(29241) + 3(2109) + 171 = 64980.",
    assumptions: ["The summation includes both endpoints 1 and 18."],
    provenance: { source: may, note: "May 16, 2026 · Section C · Problem 3 · Evaluating a polynomial summation" },
  },
  {
    id: "q-beta-m-5", topicId: "analysis-mathematics", type: "numeric", tolerance: 0,
    difficulty: "stretch", seconds: 110, published: true,
    prompt: `For integer n > 1, T(n) = 2T(n − 1) + 3n, with T(1) = 3.

What is T(8)?`,
    answer: 1506,
    explanation: "Unrolling gives T(8) = 2^7·3 + 3(8 + 2·7 + 4·6 + 8·5 + 16·4 + 32·3 + 64·2) = 384 + 3·374 = 1506.",
    assumptions: ["The recurrence is applied at each integer n from 2 through 8."],
    provenance: { source: january, note: "January 17, 2026 · Section C · Problem 3 · Solving a recurrence exactly" },
  },
  {
    id: "q-beta-m-6", topicId: "analysis-mathematics", type: "numeric", tolerance: 0,
    difficulty: "stretch", seconds: 100, published: true,
    prompt: `A recursive routine starts at (n, m) = (32, 5). Each call with m > 0 makes two calls with parameters (n/2, m − 1) and performs exactly m loop iterations. Calls with m = 0 perform no loop iterations.

How many loop-body executions occur over the entire recursion tree?`,
    answer: 57,
    explanation: "At depths 0 through 4, the node counts are 1, 2, 4, 8, 16 and each node performs 5, 4, 3, 2, 1 iterations respectively. The total is 5 + 8 + 12 + 16 + 16 = 57.",
    assumptions: ["Each non-leaf call makes both recursive calls, and the loop count is the call's incoming m."],
    provenance: { source: january, note: "January 17, 2026 · Section C · Problem 1 · Recursion with a parameter-dependent loop" },
  },
  {
    id: "q-beta-m-7", topicId: "analysis-mathematics", type: "numeric", tolerance: 0,
    difficulty: "stretch", seconds: 90, published: true,
    prompt: `A job takes exactly c·n²√n seconds, with constant c. It takes 5 seconds at n = 2,000. A new implementation divides c by 4.

What is the largest integer n the new implementation can process in 40 seconds?`,
    answer: 8000,
    explanation: "At 2,000 the new implementation takes 5/4 seconds. The budget allows a runtime factor of 40/(5/4) = 32. The size factor r satisfies r^(5/2) = 32, so r = 4. Runtime increases with n, making 4·2,000 = 8,000 the limit.",
    assumptions: ["The stated runtime model is exact at both input sizes; other overhead is ignored."],
    provenance: { source: january, note: "January 17, 2026 · Section C · Problem 2 · Scaling an n²√n runtime" },
  },
  {
    id: "q-beta-m-8", topicId: "analysis-mathematics", type: "numeric", tolerance: 0,
    difficulty: "stretch", seconds: 100, published: true,
    prompt: `A set has 9 distinct elements. Every subset is printed once, and printing a subset of size r visits exactly r elements.

How many element-visits occur in total across all subsets, including the empty subset?`,
    answer: 2304,
    explanation: "Each element appears in exactly 2^8 subsets. Across 9 elements, the total visits are 9·2^8 = 2304; the empty subset contributes zero.",
    assumptions: ["Subsets are the ordinary distinct subsets of the set, and each printed element counts as one visit."],
    provenance: { source: august, note: "August 29, 2026 · Section C · Problem 1 · Total work to print every subset" },
  },
  {
    id: "q-beta-m-9", topicId: "analysis-mathematics", type: "numeric", tolerance: 0,
    difficulty: "stretch", seconds: 90, published: true,
    prompt: `Two initially empty arrays receive 37 appends each. A starts at capacity 0 and grows by one slot whenever full. B starts at capacity 1 and doubles whenever full. Every growth copies each existing element once.

How many fewer element copies does B make than A? Ignore writes of newly appended elements.`,
    answer: 603,
    explanation: "A copies 0 through 36 elements in successive growths: 36·37/2 = 666. B copies 1 + 2 + 4 + 8 + 16 + 32 = 63 elements as capacity reaches 64. The difference is 666 − 63 = 603.",
    assumptions: ["Every growth copies the entire current array exactly once; the initial empty allocation copies zero elements."],
    provenance: { source: august, note: "August 29, 2026 · Section C · Problem 1 · Reallocating an exactly full array before each append" },
  },
  {
    id: "q-beta-m-10", topicId: "analysis-mathematics", type: "numeric", tolerance: 0,
    difficulty: "stretch", seconds: 80, published: true,
    prompt: `Runtime is exactly a + c·2^n milliseconds for fixed constants a and c. It takes 13 ms at n = 12 and 28 ms at n = 14.

How many milliseconds does it take at n = 19?`,
    answer: 648,
    unit: "ms",
    explanation: "Let x = c·2^12. Subtract a + x = 13 from a + 4x = 28 to get 3x = 15, so x = 5 and a = 8. At n = 19 only the exponential part scales: 8 + 5·128 = 648 ms.",
    assumptions: ["The fixed overhead a is paid once per run."],
    provenance: { source: may, note: "May 16, 2026 · Section C · Problem 2 · Scaling an exponential runtime" },
  },
];
