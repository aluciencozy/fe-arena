import type { Question } from "../../../shared/domain.js";

const august = "https://www.cs.ucf.edu/registration/exm/fall2026/FE-Aug26.pdf";
const may = "https://www.cs.ucf.edu/registration/exm/sum2026/FE-May26.pdf";
const january = "https://www.cs.ucf.edu/registration/exm/spr2026/FE-Jan26.pdf";

export const productionDSA: Question[] = [
  {
    id: "q-beta-d-5", topicId: "hash-tables", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "core", seconds: 85, published: true,
    prompt: `An empty table has 7 slots numbered 0 through 6. Hash a lowercase word by evaluating its letters left to right:
    h = (h * 3 + value(letter)) mod 7, starting with h = 0, where value(a)=1 through value(z)=26.
    Insert ant, bee, cat, dog in that order using linear probing: on collision, try the next slot, wrapping from 6 to 0.

    Enter the final slot index of each word in insertion order.`,
    answers: ["1 3 2 4"],
    explanation: "The home slots are ant: 1, bee: 3, cat: 1, and dog: 4. Cat collides with ant and takes slot 2; the other two home slots are free.",
    assumptions: ["The table starts empty; probing advances one slot modulo 7."],
    provenance: { source: january, note: "January 17, 2026 · Section B · Question 2 · Hash functions" },
  },
  {
    id: "q-beta-d-6", topicId: "tries", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "stretch", seconds: 95, published: true,
    prompt: `A character trie contains only map, maps, mad, mat, and maze. Each node stores a terminal flag. After deletion, prune every unused node except the root.
    Delete maps, map, mad, mat, and maze in that order. After each deletion, count only nodes freed during that deletion.
    Enter the five counts in order.`,
    answers: ["1 1 1 1 4"],
    explanation: "Deleting maps frees only its final s node; map then frees p. The mad and mat branches each lose one final node. Deleting maze removes e and z, then its now-empty nonterminal ma and m nodes.",
    assumptions: ["A node is freed only when it is nonterminal and has no children; the root is retained."],
    provenance: { source: may, note: "May 16, 2026 · Section B · Question 3 · Trie deletion and pruning" },
  },
  {
    id: "q-beta-d-7", topicId: "sorting", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "stretch", seconds: 90, published: true,
    prompt: `Partition this array once using its first element as the pivot:
    42 17 38 9 42 5 31 17

    Keep elements strictly less than the pivot in their original relative order, then place the pivot, then keep all other elements in their original relative order. Use zero-based indices.
    Enter the resulting array followed by the pivot's final index.`,
    answers: ["17 38 9 5 31 17 42 42 6"],
    explanation: "Six values are strictly below 42 and retain their order. The pivot lands at index 6; the other 42 follows it because values equal to the pivot go in the latter group.",
    assumptions: ["The partition is stable within each group, and equal values go after the pivot."],
    provenance: { source: august, note: "August 29, 2026 · Section D · Question 2 · Partition-based sorting" },
  },
  {
    id: "q-beta-d-8", topicId: "binary-trees", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "stretch", seconds: 100, published: true,
    prompt: `Insert these distinct keys into an initially empty BST in order:
    45 21 68 12 32 55 79 27 36

    Delete 21 by replacing it with its inorder successor, then removing the successor's original node. Enter the final preorder traversal.`,
    answers: ["45 27 12 32 36 68 55 79"],
    explanation: "The inorder successor of 21 is 27, the minimum key in its right subtree. Moving 27 into 21's position leaves 32 with right child 36; the right subtree of 45 is unchanged.",
    assumptions: ["BST keys are distinct; preorder visits node, left subtree, then right subtree."],
    provenance: { source: january, note: "January 17, 2026 · Section B · Question 1 · BST traversal" },
  },
  {
    id: "q-beta-d-9", topicId: "stacks", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "core", seconds: 85, published: true,
    prompt: `Evaluate the postfix expression:
    9 2 3 * + 20 4 / - 7 +

    For each operator, in expression order, record the two operands popped from the stack, listing the top-of-stack operand first. Enter all popped operands as one space-separated sequence.`,
    answers: ["3 2 6 9 4 20 5 15 7 10"],
    explanation: "The operators pop (3,2), (6,9), (4,20), (5,15), and (7,10). Their results are 6, 15, 5, 10, and 17, leaving 17 as the final expression value.",
    assumptions: ["For subtraction and division, the first popped value is the right operand."],
    provenance: { source: january, note: "January 17, 2026 · Section A · Question 3 · Stack-based expression processing" },
  },
  {
    id: "q-beta-d-10", topicId: "linked-lists", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "core", seconds: 80, published: true,
    prompt: `A singly linked list contains:
    8 → 3 → 6 → 1 → 4 → 9 → 2

    Traverse it once, appending even-valued nodes to one new list and odd-valued nodes to another. Preserve the original relative order within each list, then concatenate the even list before the odd list.
    Enter the resulting node values.`,
    answers: ["8 6 4 2 3 1 9"],
    explanation: "The even subsequence is 8, 6, 4, 2 and the odd subsequence is 3, 1, 9. Concatenating them in that order gives the result.",
    assumptions: ["Nodes are relinked without changing their values; both subsequences are stable."],
    provenance: { source: may, note: "May 16, 2026 · Section A · Question 2 · Linked-list traversal" },
  },
  {
    id: "q-beta-d-11", topicId: "sorting", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "stretch", seconds: 90, published: true,
    prompt: `Run insertion sort in ascending order on:
    14 6 11 3 9 2

    Count one shift whenever an existing array value moves one position to the right; do not count placing the saved key. Enter the shift count followed by the final sorted array.`,
    answers: ["12 2 3 6 9 11 14"],
    explanation: "Each shift corresponds to an inversion. The six keys contribute 5 + 2 + 3 + 1 + 1 = 12 inversions, so insertion sort makes 12 shifts.",
    assumptions: ["Insertion sort is stable and shifts only values strictly greater than the saved key."],
    provenance: { source: may, note: "May 16, 2026 · Section D · Question 2 · Insertion-sort work" },
  },
  {
    id: "q-beta-d-12", topicId: "recursion", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "core", seconds: 85, published: true,
    prompt: `Trace this function call with integer division:
    void trace(int n) {
        if (n == 0) return;
        print(n % 10);
        trace(n / 2);
        print(n % 10);
    }

    Starting with trace(26), enter the printed digits in order.`,
    answers: ["6 3 6 3 1 1 3 6 3 6"],
    explanation: "The calls receive 26, 13, 6, 3, and 1. Their first prints are 6, 3, 6, 3, 1; the recursive call returns and prints those same digits in reverse call order.",
    assumptions: ["Each print emits one decimal digit followed by a space; integer division truncates toward zero."],
    provenance: { source: may, note: "May 16, 2026 · Section D · Question 1 · Recursive execution" },
  },
  {
    id: "q-beta-d-13", topicId: "hash-tables", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "stretch", seconds: 90, published: true,
    prompt: `An empty hash table has 11 slots, numbered 0 through 10. Insert keys 22, 33, 44, and 55 in that order using double hashing:
    h1(k) = k mod 11
    h2(k) = 1 + (k mod 10)
    probe i uses (h1(k) + i·h2(k)) mod 11, for i = 0, 1, 2, …

    Enter the slot used for each key in insertion order.`,
    answers: ["0 4 5 6"],
    explanation: "Each key has home slot 0. Key 22 uses it; the next keys have step sizes 4, 5, and 6, so their first available slots are 4, 5, and 6.",
    assumptions: ["A probe stops at the first empty slot; no keys are deleted."],
    provenance: { source: january, note: "January 17, 2026 · Section B · Question 2 · Hash-table probing" },
  },
  {
    id: "q-beta-d-14", topicId: "binary-trees", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "stretch", seconds: 90, published: true,
    prompt: `A binary tree has these edges:
    18: left 7, right 25
    7: left 3, right 12
    25: left 21, right 31
    12: right 14

    A traversal prints a node first. It then visits left before right when the node value is even, and right before left when it is odd. Enter the printed sequence starting at 18.`,
    answers: ["18 7 12 14 3 25 31 21"],
    explanation: "At 18, visit the left subtree first. At 7, visit 12 before 3; 12 visits its right child 14. At 25, visit 31 before 21.",
    assumptions: ["Unlisted child links are null; the rule applies independently at every node."],
    provenance: { source: august, note: "August 29, 2026 · Section B · Question 1 · Binary-tree traversal" },
  },
  {
    id: "q-beta-d-15", topicId: "stacks", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "stretch", seconds: 95, published: true,
    prompt: `A queue uses two empty stacks. +x pushes x onto IN. A minus pops OUT, first moving every item from IN to OUT if OUT is empty. Each move costs one pop and one push.

+8 +4 +7 − +9 − +3 − − +2 −

Enter the values removed in order, followed by the total number of stack pushes and pops combined, including transfers.`,
    answers: ["8 4 7 9 3 21"],
    explanation: "The first minus transfers 8, 4 and 7. The next two pops empty OUT, leaving 9 and 3 in IN. Transfer those two at the fourth minus. The final +2 stays in IN. Count 6 incoming pushes, 5 outgoing pops and 2 operations for each of 5 transferred items: 6 + 5 + 10 = 21.",
    assumptions: ["Moving items reverses their stack order; testing for emptiness costs no pushes or pops."],
    provenance: { source: january, note: "Original two-stack queue exercise · Related: January 17, 2026 · Section A · Question 3 · Stack operations" },
  },
  {
    id: "q-beta-d-16", topicId: "avl-trees", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "stretch", seconds: 100, published: true,
    prompt: `Insert 50, 20, 70, 10, 30, and 25, in that order, into an initially empty AVL tree. Rebalance after each insertion.
    Enter the final preorder traversal.`,
    answers: ["30 20 10 25 50 70"],
    explanation: "Inserting 25 makes the root 50 left-heavy while its left child 20 is right-heavy. A left rotation at 20 followed by a right rotation at 50 gives root 30, with 20 and 50 as its children.",
    assumptions: ["AVL balance factor is left height minus right height; empty subtrees have height 0."],
    provenance: { source: august, note: "August 29, 2026 · Section B · Question 3 · AVL rebalancing" },
  },
  {
    id: "q-beta-d-17", topicId: "heaps", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "stretch", seconds: 105, published: true,
    prompt: `A 1-based min-heap currently stores:
    4 9 7 12 14 10 8 15

    Insert 3, then 11, then 1, percolating each new value up before the next insertion. Enter the final heap array.`,
    answers: ["1 3 7 9 4 10 8 15 12 14 11"],
    explanation: "The 3 rises through 12, 9, and 4. The 11 swaps with 14. The 1 then rises through 11, 4, and 3; all other array positions remain as shown by those swaps.",
    assumptions: ["The starting array is a valid min-heap; equal keys, if any, would not swap."],
    provenance: { source: may, note: "May 16, 2026 · Section B · Question 2 · Min-heap percolate-up" },
  },
  {
    id: "q-beta-d-18", topicId: "sorting", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "core", seconds: 85, published: true,
    prompt: `Merge these two already sorted runs using the standard merge procedure:
    2 7 9 11
    1 8 10 12 13

    Count one comparison whenever both runs still have an unconsumed value and their front values are compared. Enter the comparison count followed by the merged run.`,
    answers: ["7 1 2 7 8 9 10 11 12 13"],
    explanation: "The comparisons are 2:1, 2:8, 7:8, 9:8, 9:10, 11:10, and 11:12. The first run then empties, so 12 and 13 are copied without further comparisons.",
    assumptions: ["When equal, the left run would be chosen; all values here are distinct."],
    provenance: { source: january, note: "January 17, 2026 · Section D · Question 2 · Sorting algorithm traces" },
  },
  {
    id: "q-beta-d-19", topicId: "queues", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "core", seconds: 80, published: true,
    prompt: `A circular queue has capacity 9. It currently contains 5 items, with the front at index 6. Indices advance modulo 9; enqueue writes at the next free rear slot, and dequeue reads at the front.

    Perform: dequeue, enqueue, enqueue, dequeue, enqueue, dequeue.
    Enter the array index used by each operation in order.`,
    answers: ["6 2 3 7 4 8"],
    explanation: "The occupied slots start at 6, 7, 8, 0, and 1, so the next write is at 2. After each operation the front or rear advances modulo 9, producing indices 6, 2, 3, 7, 4, 8.",
    assumptions: ["The queue does not resize; each enqueue adds one item and each dequeue removes one."],
    provenance: { source: may, note: "May 16, 2026 · Section A · Question 3 · Queue array-index tracing" },
  },
  {
    id: "q-beta-d-20", topicId: "linked-lists", type: "short-answer", answerFormat: "numeric-sequence",
    difficulty: "core", seconds: 85, published: true,
    prompt: `A doubly linked list contains:
    11 ↔ 4 ↔ 18 ↔ 7 ↔ 2 ↔ 13 ↔ 9

    Reverse the links between positions 2 and 6 inclusive, using 1-based positions. Enter the resulting list from its head.`,
    answers: ["11 13 2 7 18 4 9"],
    explanation: "The segment 4, 18, 7, 2, 13 is reversed in place to 13, 2, 7, 18, 4. The nodes at positions 1 and 7 remain at the ends.",
    assumptions: ["Only the segment's link order changes; the node values are not modified."],
    provenance: { source: may, note: "May 16, 2026 · Section A · Question 2 · Linked-list operations" },
  },
];
