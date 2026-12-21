import type { Question } from "../../../shared/domain.js";

const august = "https://www.cs.ucf.edu/registration/exm/fall2026/FE-Aug26.pdf";
const may = "https://www.cs.ucf.edu/registration/exm/sum2026/FE-May26.pdf";
const january = "https://www.cs.ucf.edu/registration/exm/spr2026/FE-Jan26.pdf";

export const productionC: Question[] = [
  {
    id: "q-beta-c-5", topicId: "arrays-memory", type: "code-output", language: "c",
    difficulty: "core", seconds: 90, published: true,
    prompt: "Trace the two pointers. What three integers are printed?",
    code: `int a[] = {4, 7, 10, 13, 16};
int *p = a + 1;
int *q = a + 4;
*p = *q - *(q - 2);
q[-1] += *p;
printf("%d %d %d", *p, q[-1], (int)(q - p));`,
    output: ["6 19 3"],
    explanation: "p points to a[1] and q to a[4]. The first assignment stores 16 - 10 = 6 in a[1]. q[-1] is a[3], so it becomes 13 + 6 = 19. Both pointers are in the same array and q-p is 3.",
    assumptions: ["Pointer arithmetic is within the displayed array; printf is declared."],
    provenance: { source: january, note: "January 17, 2026 · A1 · Pointer-based access to dynamically stored items" },
  },
  {
    id: "q-beta-c-6", topicId: "arrays-memory", type: "code-output", language: "c",
    difficulty: "stretch", seconds: 90, published: true,
    prompt: "What does the caller print after alter returns?",
    code: `void alter(int **slot, int *other) {
    **slot += 2;
    *slot = other;
    **slot *= 3;
}
int a = 4, b = 5;
int *p = &a;
alter(&p, &b);
printf("%d %d %d", a, b, *p);`,
    output: ["6 15 15"],
    explanation: "At entry, *slot is p and **slot is a, so the first statement changes a to 6. Assigning other through *slot makes p point to b. The final statement changes b from 5 to 15; p therefore reads 15.",
    assumptions: ["The caller passes the address of p and the address of b. Both remain valid throughout the call."],
    provenance: { source: august, note: "August 29, 2026 · A1 · Aliased pointers in dynamically allocated records" },
  },
  {
    id: "q-beta-c-7", topicId: "binary-trees", type: "code-output", language: "c",
    difficulty: "core", seconds: 90, published: true,
    prompt: `What does the call print? Give one space-separated line.

The tree is:
        31
       /  \\
     14    47
    / \\      \\
   8  22      59`,
    code: `typedef struct Node {
    int data, size;
    struct Node *left, *right;
} Node;
int updateAndPrint(Node *root) {
    if (root == NULL) return 0;
    int left = updateAndPrint(root->left);
    int right = updateAndPrint(root->right);
    root->size = 1 + left + right;
    printf("%d:%d ", root->data, root->size);
    return root->size;
}
updateAndPrint(root);`,
    output: ["8:1 22:1 14:3 59:1 47:2 31:6"],
    explanation: "The recursive calls finish the left subtree and then the right subtree before printing each node, so the order is postorder. Leaves have size 1; node 14 has size 3, node 47 has size 2, and the root has size 6.",
    assumptions: ["The displayed tree is the complete tree rooted at root; printf is declared."],
    provenance: { source: may, note: "May 16, 2026 · B1 · Recursive subtree-size updates" },
  },
  {
    id: "q-beta-c-8", topicId: "arrays-memory", type: "code-output", language: "c",
    difficulty: "stretch", seconds: 100, published: true,
    prompt: "What five values are printed after the Record copy and updates?",
    code: `typedef struct {
    int *data;
    int tag;
} Record;
int values[] = {2, 4, 6};
Record first = {values, 7};
Record copy = first;
copy.data[1] += first.tag;
copy.tag = 9;
first.data++;
printf("%d %d %d %d %d",
       first.data[0], copy.data[1], first.tag, copy.tag, first.data[1]);`,
    output: ["11 11 7 9 6"],
    explanation: "The struct assignment copies both fields, including the pointer, so first.data and copy.data initially point to the same array. Updating copy.data[1] changes values[1] to 11. The tags are separate integer fields, and incrementing first.data changes only that pointer; it now points at values[1], whose next element is 6.",
    assumptions: ["The array and both structs remain alive for the entire snippet; printf is declared."],
    provenance: { source: august, note: "August 29, 2026 · A1 · Struct copies that share a dynamically allocated name" },
  },
  {
    id: "q-beta-c-9", topicId: "heaps", type: "code-output", language: "c",
    difficulty: "stretch", seconds: 105, published: true,
    prompt: "What does this bottom-up heap construction print? Give the seven values at indices 1 through 7, separated by spaces.",
    code: `void down(int a[], int n, int i) {
    while (2 * i <= n) {
        int child = 2 * i;
        if (child + 1 <= n && a[child + 1] < a[child])
            child++;
        if (a[i] <= a[child]) break;
        int temp = a[i];
        a[i] = a[child];
        a[child] = temp;
        i = child;
    }
}
int a[] = {0, 14, 6, 10, 3, 8, 12, 1};
int n = 7;
for (int i = n / 2; i >= 1; i--)
    down(a, n, i);
for (int i = 1; i <= n; i++)
    printf("%d ", a[i]);`,
    output: ["1 3 10 6 8 12 14"],
    explanation: "Starting at index 3, 10 swaps with its smaller child 1, then index 2 swaps 6 with 3. At index 1, 14 swaps with 1 and then with 10. The resulting array is a min heap: 1 3 10 6 8 12 14.",
    assumptions: ["The array is 1-indexed and contains distinct integers; the leading element at index 0 is unused."],
    provenance: { source: august, note: "August 29, 2026 · B2 · Bottom-up min-heap construction" },
  },
  {
    id: "q-beta-c-10", topicId: "hash-tables", type: "code-output", language: "c",
    difficulty: "core", seconds: 90, published: true,
    prompt: "What integer is printed by h(\"cab\", 97)? Assume ASCII.",
    code: `int h(const char *s, int m) {
    int res = 0, power = 1;
    for (int i = 0; s[i] != '\\0'; i++) {
        int value = s[i] - 'a' + 1;
        res = (res + value * power) % m;
        power = (power * 27) % m;
    }
    return res;
}
printf("%d", h("cab", 97));`,
    output: ["33"],
    explanation: "The letter values are c=3, a=1, b=2, so the sum is 3 + 1·27 + 2·27² = 1488. Reducing modulo 97 gives 33.",
    assumptions: ["Input letters are lowercase English letters; for the call shown, m is 97 so intermediate products fit in int; printf is declared."],
    provenance: { source: january, note: "January 17, 2026 · B2 · Iterative string hashing under a modulus" },
  },
  {
    id: "q-beta-c-11", topicId: "analysis-mathematics", type: "code-output", language: "c",
    difficulty: "core", seconds: 100, published: true,
    prompt: "Give the four rows printed by this pairwise-minimum reduction, one row per line.",
    code: `int a[8] = {9, 4, 7, 6, 2, 8, 1, 5};
int b[4], c[2], d[1];
int *rows[] = {a, b, c, d};
for (int level = 1; level < 4; level++) {
    int previousLength = 8 >> (level - 1);
    for (int j = 0; j < previousLength / 2; j++) {
        int x = rows[level - 1][2 * j];
        int y = rows[level - 1][2 * j + 1];
        rows[level][j] = x < y ? x : y;
    }
}
for (int level = 0; level < 4; level++) {
    int length = 8 >> level;
    for (int j = 0; j < length; j++)
        printf("%d%s", rows[level][j], j + 1 == length ? "\\n" : " ");
}`,
    output: ["9 4 7 6 2 8 1 5", "4 6 2 1", "4 1", "1"],
    explanation: "Each row compares adjacent pairs from the previous row: (9,4), (7,6), (2,8), and (1,5) produce 4, 6, 2, 1. Repeating the same reduction gives 4, 1, then 1.",
    assumptions: ["All arrays have the displayed capacities; printf is declared."],
    provenance: { source: may, note: "May 16, 2026 · C1 · Repeated pairwise reduction of an array" },
  },
  {
    id: "q-beta-c-12", topicId: "recursion", type: "code-output", language: "c",
    difficulty: "stretch", seconds: 90, published: true,
    prompt: "What is the complete output of this C code?",
    code: `void visit(int n, int *state) {
    if (n == 0) {
        *state += 2;
        printf("%d ", *state);
        return;
    }
    *state += n;
    printf("%d ", *state);
    visit(n - 1, state);
    *state -= n / 2;
    printf("%d ", *state);
}
int state = 1;
visit(3, &state);
printf("|%d", state);`,
    output: ["4 6 7 9 9 8 7 |7"],
    explanation: "On descent, state changes 1→4→6→7; the base case adds 2 and prints 9. During unwinding, integer division gives 1/2=0, then 2/2=1 and 3/2=1, so the remaining prints are 9, 8, and 7. The final print shows the same state value, 7.",
    assumptions: ["Each recursive call and statement executes in the order shown; printf is declared."],
    provenance: { source: august, note: "August 29, 2026 · D1 · Recursive calls and state changes while unwinding" },
  },
  {
    id: "q-beta-c-13", topicId: "arrays-memory", type: "code-output", language: "c",
    difficulty: "core", seconds: 90, published: true,
    prompt: "What does the string mutation print? Include the vertical bar.",
    code: `char s[] = "pineapple";
char *p = s + 4;
p[1] = 'X';
s[0] = p[3];
p++;
p[2] = '!';
printf("%s|%s", s, p);`,
    output: ["lineaXp!e|Xp!e"],
    explanation: "p starts at s[4]. The first write replaces s[5] with X, then s[0] receives the l from s[7]. After p advances to s[5], p[2] replaces s[7] with !. The p at s[6] is unchanged. The full string is lineaXp!e and the suffix starts at X.",
    assumptions: ["s is a writable, null-terminated character array; all indexed writes stay within it; printf is declared."],
    provenance: { source: january, note: "January 17, 2026 · B2 · C string indexing in an iterative hash loop" },
  },
  {
    id: "q-beta-c-14", topicId: "recursion", type: "code-output", language: "c",
    difficulty: "core", seconds: 75, published: true,
    prompt: "What does rows(4) print? Give the exact output, including the final vertical bar.",
    code: `void seq(int n) {
    if (n == 0) return;
    seq(n - 1);
    printf("%d", n);
}
void rows(int n) {
    if (n == 0) return;
    rows(n - 1);
    seq(n);
    putchar('|');
}
rows(4);`,
    output: ["1|12|123|1234|"],
    explanation: "The call to rows(n - 1) prints all smaller rows first. Then seq(n) prints 1 through n with no separators, followed by one vertical bar. The four rows therefore concatenate as 1|12|123|1234|.",
    assumptions: ["The calls are made as shown, and printf and putchar are declared."],
    provenance: { source: may, note: "May 16, 2026 · D1 · Composing recursive sequence and row printers" },
  },
  {
    id: "q-beta-c-15", topicId: "arrays-memory", type: "code-output", language: "c",
    difficulty: "core", seconds: 100, published: true,
    prompt: "What does this program print? Assume the allocation succeeds.",
    code: `int starsOnPlanet(int id) {
    return (5 * id + 1) % 8;
}
int *buildOddStarLog(int route[], int routeLen, int *outSize) {
    int *log = calloc(routeLen + 1, sizeof *log);
    int used = 0;
    for (int i = 0; i < routeLen; i++) {
        int stars = starsOnPlanet(route[i]);
        if (stars % 2 == 1)
            log[used++] = stars;
    }
    log[used] = -1;
    *outSize = used;
    return log;
}
int route[] = {4, 1, 6, 3, 2};
int size;
int *log = buildOddStarLog(route, 5, &size);
printf("size=%d values:", size);
for (int i = 0; i <= size; i++)
    printf(" %d", log[i]);
free(log);`,
    output: ["size=3 values: 5 7 3 -1"],
    explanation: "The helper returns 5, 6, 7, 0, 3 for the route in order. The odd results retained are 5, 7, and 3, so the valid count is 3 and the sentinel follows at the next position.",
    assumptions: ["The allocation succeeds; route and outSize are valid; printf, calloc, and free are declared."],
    provenance: { source: may, note: "May 16, 2026 · A1 · Filtering computed values into a sentinel-terminated allocation" },
  },
  {
    id: "q-beta-c-16", topicId: "heaps", type: "code-output", language: "c",
    difficulty: "core", seconds: 90, published: true,
    prompt: "After appending 3 at index 6 of the valid 1-indexed min heap, what does the call print?",
    code: `void up(int a[], int i) {
    if (i <= 1) return;
    int parent = i / 2;
    if (a[parent] <= a[i]) return;
    int temp = a[parent];
    a[parent] = a[i];
    a[i] = temp;
    up(a, parent);
}
int a[] = {0, 2, 5, 4, 9, 8, 3};
up(a, 6);
for (int i = 1; i <= 6; i++)
    printf("%d ", a[i]);`,
    output: ["2 5 3 9 8 4"],
    explanation: "The inserted 3 is smaller than its parent 4 at index 3, so those values swap. It is then compared with 2 at index 1; since 2 is smaller, it stays at index 3.",
    assumptions: ["Indices 1 through 5 initially contain a valid min heap; index 6 contains the newly appended value."],
    provenance: { source: may, note: "May 16, 2026 · B2 · Recursive percolate-up in a min heap" },
  },
  {
    id: "q-beta-c-17", topicId: "linked-lists", type: "code-output", language: "c",
    difficulty: "stretch", seconds: 105, published: true,
    prompt: "What sequence of values is printed after mystery is called on the list 10 → 20 → 30 → 40 → 50 → 60 → 70?",
    code: `typedef struct Node {
    int value;
    struct Node *next;
} Node;
Node *mystery(Node *head) {
    Node *second, *rest, *tail;
    if (head == NULL || head->next == NULL) return head;
    second = head->next;
    rest = mystery(second->next);
    head->next = rest;
    tail = head;
    while (tail->next != NULL) tail = tail->next;
    tail->next = second;
    second->next = NULL;
    return head;
}
Node n1 = {10, NULL}, n2 = {20, NULL}, n3 = {30, NULL};
Node n4 = {40, NULL}, n5 = {50, NULL}, n6 = {60, NULL}, n7 = {70, NULL};
n1.next = &n2; n2.next = &n3; n3.next = &n4;
n4.next = &n5; n5.next = &n6; n6.next = &n7;
for (Node *p = mystery(&n1); p != NULL; p = p->next)
    printf("%d ", p->value);`,
    output: ["10 30 50 70 60 40 20"],
    explanation: "At each recursive level, the first node is retained at the front and its second node is saved for the end. The deepest call leaves 70, then the calls unwind to produce 50→70→60, 30→50→70→60→40, and finally 10→30→50→70→60→40→20.",
    assumptions: ["The input is a finite, acyclic, singly linked list with the displayed values."],
    provenance: { source: january, note: "January 17, 2026 · A2 · Recursive rearrangement of a singly linked list" },
  },
  {
    id: "q-beta-c-18", topicId: "recursion", type: "code-output", language: "c",
    difficulty: "core", seconds: 90, published: true,
    prompt: "What integer does derangements(6) return and print?",
    code: `int derangements(int n) {
    if (n == 0) return 1;
    if (n == 1) return 0;
    return (n - 1) * (derangements(n - 1) + derangements(n - 2));
}
printf("%d", derangements(6));`,
    output: ["265"],
    explanation: "The recurrence gives D0=1, D1=0, D2=1, D3=2, D4=9, D5=44, and D6=5(44+9)=265.",
    assumptions: ["n is a non-negative integer no greater than 6; int can represent the result; printf is declared."],
    provenance: { source: august, note: "August 29, 2026 · D1 · Recursive derangement counts" },
  },
  {
    id: "q-beta-c-19", topicId: "binary-trees", type: "code-output", language: "c",
    difficulty: "core", seconds: 75, published: true,
    prompt: `What does printReverseInorder(root) print? Give one space-separated line.

The binary-search tree is:
          42
        /    \\
      18      68
     /  \\    /  \\
    9   27  54   81`,
    code: `typedef struct Node {
    int value;
    struct Node *left, *right;
} Node;
void printReverseInorder(Node *root) {
    if (root == NULL) return;
    printReverseInorder(root->right);
    printf("%d ", root->value);
    printReverseInorder(root->left);
}
printReverseInorder(root);`,
    output: ["81 68 54 42 27 18 9"],
    explanation: "The traversal visits the right subtree, the node, and then the left subtree. Because this is a binary-search tree, that order prints its keys from largest to smallest.",
    assumptions: ["The displayed tree is a valid binary-search tree with distinct integer keys; printf is declared."],
    provenance: { source: january, note: "January 17, 2026 · B1 · Right-root-left tree traversal output" },
  },
  {
    id: "q-beta-c-20", topicId: "arrays-memory", type: "code-output", language: "c",
    difficulty: "core", seconds: 90, published: true,
    prompt: "What two unsigned integers does this bit-scanning loop print?",
    code: `unsigned x = 0xB6u;
unsigned count = 0, positions = 0, bit = 0;
while (x != 0) {
    if (x & 1u) {
        count++;
        positions += bit;
    }
    x >>= 1;
    bit++;
}
printf("%u %u", count, positions);`,
    output: ["5 19"],
    explanation: "The loop examines bits from low to high. 0xB6 has set bits at positions 1, 2, 4, 5, and 7, so it counts 5 bits and sums their positions to 19.",
    assumptions: ["The loop uses unsigned arithmetic and examines the value 0xB6u; printf is declared."],
    provenance: { source: august, note: "August 29, 2026 · D3 · Bitwise inspection of encoded answers" },
  },
];
