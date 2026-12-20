import type { Question } from "../../../shared/domain.js";

const august = "https://www.cs.ucf.edu/registration/exm/fall2026/FE-Aug26.pdf";

export const pilotC: Question[] = [
  {
    id: "q-beta-c-1", topicId: "arrays-memory", type: "multiple-choice",
    difficulty: "stretch", seconds: 90, published: true,
    prompt: `Each allocation succeeds. Which cleanup frees every allocation exactly once without invalid access?

typedef struct { int *data; } Row;
Row *a = malloc(sizeof *a);
Row *b = malloc(sizeof *b);
a->data = malloc(4 * sizeof(int));
*b = *a;
b->data += 2;
Row *t = a;
a = b;
b = t;`,
    options: [
      { id: "a", label: "free(a->data); free(a); free(b);" },
      { id: "b", label: "free(b); free(b->data); free(a);" },
      { id: "c", label: "free(a); free(b->data); free(b);" },
      { id: "d", label: "free(b->data); free(a->data); free(a); free(b);" },
    ],
    answer: "c",
    explanation: "The struct copy shares one array. After the swap, a holds the interior pointer and b holds the allocation base. Freeing a releases only its struct; b still gives access to the array base. Then release the array and b. A frees an interior address, B reads a freed struct, and D tries to free a second pointer into the same array.",
    assumptions: ["Standard C; all three allocations succeed."],
    provenance: { source: august, note: "August 29, 2026 · A1 · Shared allocations and cleanup" },
  },
  {
    id: "q-beta-c-2", topicId: "recursion", type: "code-output", language: "c",
    difficulty: "stretch", seconds: 105, published: true,
    prompt: "What does rows(4) print? Enter one line of space-separated integers.",
    code: `void trail(int n) {
    if (n < 1) return;
    printf("%d ", n);
    trail(n - 2);
    printf("%d ", n + 1);
}
void rows(int n) {
    if (!n) return;
    if (n % 2) trail(n);
    rows(n - 1);
    if (n % 2 == 0) trail(n);
}`,
    output: ["3 1 2 4 1 2 2 3 4 2 3 5"],
    explanation: "Odd rows print on descent (3, 1), even rows on return (2, 4). Each trail prints n before its recursive call, n+1 after. The four blocks are [3 1 2 4], [1 2], [2 3], [4 2 3 5].",
    assumptions: ["Ignore trailing spaces; printf is declared."],
    provenance: { source: "https://www.cs.ucf.edu/registration/exm/sum2026/FE-May26.pdf", note: "May 16, 2026 · D1 · Composing recursive output functions" },
  },
  {
    id: "q-beta-c-3", topicId: "linked-lists", type: "short-answer", answerFormat: "c-token",
    difficulty: "core", seconds: 75, published: true,
    prompt: `Move node p one position toward the head of a doubly linked list. Both neighbors exist. Fill the blank with the shortest expression using only p and ->prev or ->next, with no spaces.

void moveLeft(Node **head, Node *p) {
    Node *a = p->prev;
    a->next = p->next;
    p->next->prev = a;
    p->prev = a->prev;
    p->next = a;
    a->prev = p;
    if (p->prev)
        _____ = p;
    else
        *head = p;
}`,
    answers: ["p->prev->next"],
    explanation: "Start with X ↔ a ↔ p ↔ Y. After reconnecting a to Y, p->prev is X and p->next is a. X must now point forward to p, so assign p->prev->next. If X does not exist, p becomes the head.",
    assumptions: ["The list is linear and correctly linked before the call."],
    provenance: { source: august, note: "August 29, 2026 · A2 · Doubly linked list insertion and head updates" },
  },
  {
    id: "q-beta-c-4", topicId: "arrays-memory", type: "code-output", language: "c",
    difficulty: "stretch", seconds: 90, published: true,
    prompt: "What does the final call print? Give two decimal integers separated by a space.",
    code: `unsigned score(unsigned x, unsigned key,
               unsigned mask) {
    unsigned bits = ~(x ^ key) & mask;
    unsigned count = 0;
    while (bits) {
        bits &= bits - 1;
        count++;
    }
    return count;
}
printf("%u %u", score(0xCA, 0x96, 0xF3),
                score(0xCA, 0x69, 0x4E));`,
    output: ["4 3"],
    explanation: "XOR marks differences; complement and mask keep selected matches. CA xor 96 = 5C, so A3 & F3 = A3 (10100011). CA xor 69 = A3, so 5C & 4E = 4C (01001100). Each iteration clears one set bit, giving counts 4 and 3.",
    assumptions: ["The call is in main, with printf declared. Hex values are shown without the 0x prefix in the solution."],
    provenance: { source: august, note: "August 29, 2026 · D3 · Scoring packed answers with bitwise operators" },
  },
];
