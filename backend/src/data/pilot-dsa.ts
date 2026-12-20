import type { Question } from "../../../shared/domain.js";

const august = "https://www.cs.ucf.edu/registration/exm/fall2026/FE-Aug26.pdf";
const may = "https://www.cs.ucf.edu/registration/exm/sum2026/FE-May26.pdf";

export const pilotDSA: Question[] = [
  {
    id: "q-beta-d-1", topicId: "stacks", type: "short-answer", difficulty: "stretch",
    seconds: 95, published: true,
    prompt: `Convert to postfix. Enter only the operators, in their output order, with no spaces.

A - B * (C + D ^ E ^ F) / G + H * I

^ is right-associative exponentiation. Then come * and /, then + and -, both levels left-associative.`,
    answers: ["^^+*/-*+"],
    explanation: "The two powers stay stacked until the closing parenthesis: D E F ^ ^. Pop + next. Division pops the earlier multiplication. The next + pops / and then -. Finish H I * and pop + last. Full postfix: A B C D E F ^ ^ + * G / - H I * +.",
    assumptions: ["Operands are single symbols."],
    provenance: { source: august, note: "August 29, 2026 · A3 · Infix conversion and stack state" },
  },
  {
    id: "q-beta-d-2", topicId: "avl-trees", type: "multiple-choice", difficulty: "stretch",
    seconds: 105, published: true,
    prompt: `An AVL tree has preorder
40 20 10 30 25 35 60 50

Delete 50 and rebalance. What is the new preorder?`,
    options: [
      { id: "a", label: "20 10 40 30 25 35 60" },
      { id: "b", label: "30 20 10 25 40 35 60" },
      { id: "c", label: "40 20 10 30 25 35 60" },
      { id: "d", label: "30 20 10 35 40 25 60" },
    ],
    answer: "b",
    explanation: "Deleting 50 leaves 60 a leaf. Node 40 is now two levels heavier on the left, and its child 20 leans right toward 30. Rotate left at 20, then right at 40. The subtrees rooted at 25 and 35 attach to 20 and 40 respectively. A stops after a single right rotation, C skips rebalancing, and D swaps the two middle subtrees, breaking search order.",
    assumptions: ["Distinct keys; standard AVL rotations and binary search ordering."],
    provenance: { source: august, note: "August 29, 2026 · B3 · AVL deletion and rebalancing" },
  },
  {
    id: "q-beta-d-3", topicId: "queues", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "core", seconds: 80, published: true,
    prompt: `A circular queue of capacity 11 holds four items. The front is at index 8 (zero-based); indices advance by one modulo 11.

Repeat 37 times: enqueue twice, dequeue twice.
Then enqueue, dequeue, enqueue, dequeue, dequeue.

Give the five array indices written or read by the final five operations, space-separated.`,
    answers: ["9 5 10 6 7"],
    explanation: "Each cycle advances both pointers by two. The front becomes (8 + 74) mod 11 = 5. Four items remain, so the next write is at 9. The two writes use 9 and 10; the three reads use 5, 6 and 7. Interleave them in operation order.",
    assumptions: ["No resizing; a dequeue reads the front before advancing it."],
    provenance: { source: may, note: "May 16, 2026 · A3 · Circular queue slot tracing" },
  },
  {
    id: "q-beta-d-4", topicId: "heaps", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "stretch", seconds: 100, published: true,
    prompt: `Build a min-heap from this 1-based array by sifting down from index 4 through 1, in that order. Then remove the minimum, replacing it with the last element and restoring heap order.

19 8 15 4 11 2 7 6 3

Enter the eight remaining values in array order, space-separated.`,
    answers: ["3 4 7 6 11 15 19 8"],
    explanation: "Sift 4 past 3, 15 past 2, then 8 past 3 and 4. Sift 19 past 2 and 7. The heap is [2 3 7 4 11 15 19 6 8]. Replace 2 with 8, which sinks past 3, 4 and 6. The other branch stays untouched.",
    assumptions: ["At each step swap with the smaller child if necessary."],
    provenance: { source: august, note: "August 29, 2026 · B2 · Bottom-up heap construction" },
  },
];

export const pilotMath: Question[] = [
  {
    id: "q-beta-m-1", topicId: "analysis-mathematics", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "stretch", seconds: 110, published: true,
    prompt: `T(n) = 3T(n/2) + 2T(n/4) + 4n.

Expand every recursive term once more, then collect:
T(n) = A·T(n/4) + B·T(n/8) + C·T(n/16) + D·n

Enter A B C D as space-separated integers. Assume n is a large power of two.`,
    answers: ["9 12 4 12"],
    explanation: "The half-size branch contributes 9T(n/4) + 6T(n/8) + 6n. The quarter-size branch contributes 6T(n/8) + 4T(n/16) + 2n. Both paths to n/8 count. Add the original 4n to get 12n of nonrecursive work.",
    assumptions: ["Both substitutions occur above the base case."],
    provenance: { source: august, note: "August 29, 2026 · C3 · Expanding unequal subproblems" },
  },
  {
    id: "q-beta-m-2", topicId: "analysis-mathematics", type: "numeric", tolerance: 0,
    difficulty: "core", seconds: 90, published: true,
    prompt: `A job takes exactly 20 ms of setup plus c·n·(log₂ n)² ms of processing. At n = 1024 the whole job takes 145 ms.

How many milliseconds does the whole job take at n = 16384, with the same c?`,
    answer: 3940, unit: "ms",
    explanation: "Processing alone takes 145 − 20 = 125 ms. The size ratio is 16 and the logs are 10 and 14. Scale only processing: 125 × 16 × (14/10)² = 3920 ms. Add setup once: 3940 ms.",
    assumptions: ["The model is exact; the fixed setup cost is independent of n."],
    provenance: { source: august, note: "August 29, 2026 · C2 · Scaling linear times log-squared runtime" },
  },
];
