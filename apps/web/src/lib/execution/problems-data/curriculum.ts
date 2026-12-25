import { CC101_CURRICULUM_MAPPINGS } from "./cc101";
import type { LearningTrackDefinition, ProblemCurriculumMapping, TopicDefinition } from "./types";

const RESEARCH_PREPARATION_NOTE =
  "Research-informed preparation aligned with CHED CMO No. 25 (s. 2015) and public study references — not an officially verified BatStateU BSCS syllabus. Track mappings are extensible and easy to revise.";

const CC101_CURRICULUM_NOTE =
  "Aligned to the 8-lesson BatStateU CC101 CodeChum C++ lesson sequence (Programming Fundamentals through Arrays). Defaults to C++ while retaining Python and JavaScript where appropriate; all content remains open without locks.";

export const LEARNING_TRACKS: readonly LearningTrackDefinition[] = [
  {
    slug: "cc100",
    code: "CC100",
    title: "Web Fundamentals",
    subtitle: "HTML structure, semantic markup, CSS layout, and responsive design",
    description:
      "Prepare foundational HTML and CSS skills from first-semester computing. Interactive HTML/CSS challenges and the dedicated Web Playground are planned for an upcoming phase.",
    orderIndex: 0,
    targetProblemCount: 30,
    status: "upcoming",
    curriculumNote:
      "Upcoming Web Playground track — HTML/CSS execution and visual grading are not implemented yet.",
    modules: [
      {
        slug: "html-structure-semantics",
        title: "HTML Structure & Semantic Markup",
        description:
          "Document structure, semantic landmarks, headings, text, links, images, lists, tables, and accessible forms.",
        orderIndex: 0,
      },
      {
        slug: "css-layout-responsive",
        title: "CSS Layout & Responsive Design",
        description:
          "Selectors, specificity, box model, positioning, Flexbox, CSS Grid, and responsive media queries.",
        orderIndex: 1,
      },
    ],
  },
  {
    slug: "cc101",
    code: "CC101",
    title: "Programming Fundamentals",
    subtitle: "8-lesson C++ progression from output/input operations through 1D & 2D arrays",
    description:
      "Master first-semester C++ fundamentals in exact lesson order: Programming Fundamentals, Operators, Strings, Typecasting, Built-in Libraries, Selection Structures, Iterative Structures, and 1D/2D Arrays.",
    orderIndex: 1,
    targetProblemCount: 73,
    status: "active",
    curriculumNote: CC101_CURRICULUM_NOTE,
    modules: [
      {
        slug: "cc101-fundamentals",
        title: "Lesson 1: Programming Fundamentals",
        description:
          "Programming Language Overview, Output Operations, Basic Escape Sequences, and Input Operations.",
        orderIndex: 0,
      },
      {
        slug: "cc101-operators",
        title: "Lesson 2: Operators",
        description: "Arithmetic Operators, Assignment Operators, and Bitwise Operators.",
        orderIndex: 1,
      },
      {
        slug: "cc101-strings",
        title: "Lesson 3: Strings",
        description:
          "String Handling with cin, getline, concatenation, lengths, and character indexing.",
        orderIndex: 2,
      },
      {
        slug: "cc101-typecasting",
        title: "Lesson 4: Typecasting",
        description: "Implicit and explicit typecasting between int, double, and char.",
        orderIndex: 3,
      },
      {
        slug: "cc101-libraries",
        title: "Lesson 5: Built-in Libraries",
        description:
          "Pre-defined Character Functions (<cctype>), String Functions/Methods (<string>), and Math Functions (<cmath>).",
        orderIndex: 4,
      },
      {
        slug: "cc101-selection",
        title: "Lesson 6: Selection Structures",
        description:
          "Selection Structure, Relational & Boolean Operators, if, if...else, if...else if...else, switch, and Nested Decisions.",
        orderIndex: 5,
      },
      {
        slug: "cc101-iteration",
        title: "Lesson 7: Iterative Structures",
        description:
          "Iterative Structure, while Loop, do...while Loop, for Loop, Nested Loop, break, and continue.",
        orderIndex: 6,
      },
      {
        slug: "cc101-arrays",
        title: "Lesson 8: Arrays",
        description:
          "Arrays, One Dimensional Arrays, Multi Dimensional Arrays, and Array Traversal.",
        orderIndex: 7,
      },
    ],
  },
  {
    slug: "cc102",
    code: "CC102",
    title: "Advanced Computer Programming",
    subtitle: "Functions, strings, 2D arrays, collections, structs, recursion, and parsing",
    description:
      "Build second-semester readiness across both C++ and Python: modular functions, strings, multidimensional arrays, sets/dictionaries, records, pointer/reference concepts, recursion, and defensive text parsing.",
    orderIndex: 2,
    targetProblemCount: 70,
    status: "active",
    curriculumNote:
      "Supports both C++ and Python preparation because public BatStateU CC102 materials indicate Python may be used alongside C++. " +
      RESEARCH_PREPARATION_NOTE,
    modules: [
      {
        slug: "functions-strings",
        title: "Functions, Scope & Strings",
        description:
          "Reusable helpers, character normalization, run-length encoding, and frequency counts.",
        orderIndex: 0,
      },
      {
        slug: "matrices-collections",
        title: "2D Arrays & Collections",
        description:
          "Multidimensional arrays, rotations, Python sets/tuples, and dictionary/map tallies.",
        orderIndex: 1,
      },
      {
        slug: "structs-pointers-recursion",
        title: "Structs, Pointers & Recursion",
        description:
          "Structured records, C++ pointer/reference array helpers, recursive recurrences, and nested parsing.",
        orderIndex: 2,
      },
      {
        slug: "text-parsing-debugging",
        title: "Structured Text & Defensive Parsing",
        description: "Stream record validation, error handling, and boundary debugging.",
        orderIndex: 3,
      },
    ],
  },
  {
    slug: "cc103",
    code: "CC103",
    title: "Data Structures and Algorithms",
    subtitle:
      "Complexity, binary search, stacks/queues, sorting, hashing, trees, heaps, and graphs",
    description:
      "Progress systematically from Big O and searching into linear ADTs, O(n log n) sorting, hash maps, binary search trees, priority queues, and graph traversals.",
    orderIndex: 3,
    targetProblemCount: 90,
    status: "active",
    curriculumNote: RESEARCH_PREPARATION_NOTE,
    modules: [
      {
        slug: "complexity-search-windows",
        title: "Complexity, Binary Search & Windows",
        description:
          "Asymptotic efficiency, lower-bound binary search, answer-space search, and sliding windows.",
        orderIndex: 0,
      },
      {
        slug: "linear-adts",
        title: "Linked Lists, Stacks, Queues & Deques",
        description:
          "Balanced brackets, cursor list simulations, monotonic stacks, and sliding-window deques.",
        orderIndex: 1,
      },
      {
        slug: "sorting-hashing",
        title: "Sorting, Hashing & Maps",
        description:
          "Hash-table pair lookup, interval sorting, divide-and-conquer merge sort, and frequency ranking.",
        orderIndex: 2,
      },
      {
        slug: "trees-bst-heaps",
        title: "Trees, BSTs & Priority Queues",
        description:
          "Binary search tree insertion, BFS level-order traversal, and binary heap dispatching.",
        orderIndex: 3,
      },
      {
        slug: "graphs-bfs-dfs",
        title: "Graphs, BFS & DFS",
        description:
          "Grid shortest paths, connected components, and topological ordering with cycle detection.",
        orderIndex: 4,
      },
    ],
  },
  {
    slug: "explore",
    code: "EXPLORE",
    title: "Beyond the Curriculum",
    subtitle: "Greedy, dynamic programming, number theory, bit manipulation, and competitive prep",
    description:
      "Open-ended algorithmic problem solving for general learners and competitive programmers — no university track lock-in required.",
    orderIndex: 4,
    targetProblemCount: 50,
    status: "active",
    curriculumNote: null,
    modules: [
      {
        slug: "greedy-dp",
        title: "Greedy & Dynamic Programming",
        description:
          "Optimal interval scheduling, interval merging, and 1D dynamic programming states.",
        orderIndex: 0,
      },
      {
        slug: "math-bits",
        title: "Number Theory & Bit Manipulation",
        description: "Prime sieves with prefix queries and constant-space bitwise XOR tricks.",
        orderIndex: 1,
      },
      {
        slug: "applied-competitive",
        title: "Applied Competitive Challenges",
        description:
          "Cross-topic graph and interval challenges drawn from competitive programming.",
        orderIndex: 2,
      },
    ],
  },
];

export const CURRICULUM_TOPICS: readonly TopicDefinition[] = [
  // CC101 CodeChum C++ sub-topics (exact 8-lesson sequence)
  {
    slug: "cc101-output-ops",
    name: "Output Operations",
    description: "Basic C++ structure, cout formatting, and multi-line output.",
    orderIndex: 0,
  },
  {
    slug: "cc101-escape-sequences",
    name: "Escape Sequences",
    description: 'Formatting with \\n, \\t, \\", and \\\\ escape sequences.',
    orderIndex: 1,
  },
  {
    slug: "cc101-input-ops",
    name: "Input Operations",
    description: "Reading variables and mixed primitive inputs with cin.",
    orderIndex: 2,
  },
  {
    slug: "cc101-arithmetic-ops",
    name: "Arithmetic Operators",
    description: "Addition, subtraction, multiplication, integer division, and modulo.",
    orderIndex: 3,
  },
  {
    slug: "cc101-assignment-ops",
    name: "Assignment Operators",
    description: "Compound assignment updates (+=, -=, *=, /=, %=).",
    orderIndex: 4,
  },
  {
    slug: "cc101-bitwise-ops",
    name: "Bitwise Operators",
    description: "Bitwise &, |, ^, ~, <<, and >> flag and shift operations.",
    orderIndex: 5,
  },
  {
    slug: "cc101-string-handling",
    name: "String Handling",
    description: "Reading strings with cin/getline, concatenation, lengths, and indexing.",
    orderIndex: 6,
  },
  {
    slug: "cc101-typecasting",
    name: "Typecasting",
    description: "Explicit and implicit casts between int, double, and char.",
    orderIndex: 7,
  },
  {
    slug: "cc101-char-functions",
    name: "Character Functions",
    description: "Pre-defined <cctype> functions: toupper, tolower, isalpha, isdigit.",
    orderIndex: 8,
  },
  {
    slug: "cc101-string-functions",
    name: "String Methods",
    description: "Pre-defined <string> methods: substr, find, and replace.",
    orderIndex: 9,
  },
  {
    slug: "cc101-math-functions",
    name: "Math Functions",
    description: "Pre-defined <cmath> functions: sqrt, pow, abs, ceil, floor, round.",
    orderIndex: 10,
  },
  {
    slug: "cc101-relational-boolean",
    name: "Relational & Boolean Ops",
    description: "Relational comparisons and logical &&, ||, ! expressions.",
    orderIndex: 11,
  },
  {
    slug: "cc101-if-else",
    name: "if / else Branching",
    description: "Selection structures with if, if...else, and if...else if...else.",
    orderIndex: 12,
  },
  {
    slug: "cc101-switch",
    name: "switch Statements",
    description: "Multi-way selection using switch, case, break, and default.",
    orderIndex: 13,
  },
  {
    slug: "cc101-nested-decision",
    name: "Nested Decisions",
    description: "Multi-level nested selection rules and priority ordering.",
    orderIndex: 14,
  },
  {
    slug: "cc101-while-loop",
    name: "while Loops",
    description: "Condition-controlled and sentinel-controlled while loops.",
    orderIndex: 15,
  },
  {
    slug: "cc101-do-while-loop",
    name: "do...while Loops",
    description: "Post-test do...while loops guaranteed to run at least once.",
    orderIndex: 16,
  },
  {
    slug: "cc101-for-loop",
    name: "for Loops",
    description: "Counter-controlled iteration and running accumulators.",
    orderIndex: 17,
  },
  {
    slug: "cc101-nested-loop",
    name: "Nested Loops",
    description: "Nested row/column iteration, patterns, and trial division.",
    orderIndex: 18,
  },
  {
    slug: "cc101-break-continue",
    name: "break & continue",
    description: "Early loop termination with break and item skipping with continue.",
    orderIndex: 19,
  },
  {
    slug: "cc101-1d-arrays",
    name: "1D Arrays",
    description: "Fixed one-dimensional array indexing, updates, and shifts.",
    orderIndex: 20,
  },
  {
    slug: "cc101-2d-arrays",
    name: "Multi-Dimensional Arrays",
    description: "Two-dimensional matrix indexing, diagonals, transposes, and row/col scans.",
    orderIndex: 21,
  },
  {
    slug: "cc101-array-traversal",
    name: "Array Traversal",
    description: "Multi-pass array traversal, searching, prefixes, and neighbor checks.",
    orderIndex: 22,
  },
  // General & CC102/CC103/Explore topics
  {
    slug: "arrays",
    name: "Arrays",
    description: "Array algorithms, indexing, and rotations.",
    orderIndex: 23,
  },
  {
    slug: "functions",
    name: "Functions",
    description: "Modular helpers, parameters, return values, and scope.",
    orderIndex: 24,
  },
  {
    slug: "strings",
    name: "Strings",
    description: "Character scanning, normalization, and encoding.",
    orderIndex: 25,
  },
  {
    slug: "2d-arrays",
    name: "2D Arrays",
    description: "Matrix traversals and coordinate transforms.",
    orderIndex: 26,
  },
  {
    slug: "collections",
    name: "Sets & Maps",
    description: "Sets, dictionaries, hash maps, and deduplication.",
    orderIndex: 27,
  },
  {
    slug: "structs-records",
    name: "Structs & Records",
    description: "Composite records and multi-key sorting.",
    orderIndex: 28,
  },
  {
    slug: "pointers-references",
    name: "Pointers & References",
    description: "C++ pointer/reference in-place helpers.",
    orderIndex: 29,
  },
  {
    slug: "recursion",
    name: "Recursion",
    description: "Recursive recurrences and nested structure parsing.",
    orderIndex: 30,
  },
  {
    slug: "parsing-validation",
    name: "Parsing & Validation",
    description: "Defensive record parsing and error handling.",
    orderIndex: 31,
  },
  {
    slug: "binary-search",
    name: "Binary Search",
    description: "O(log n) lower bounds and monotonic answer search.",
    orderIndex: 32,
  },
  {
    slug: "sliding-window",
    name: "Sliding Window",
    description: "Two-pointer subarray windows and monotonic deques.",
    orderIndex: 33,
  },
  {
    slug: "linked-lists",
    name: "Linked Lists",
    description: "Cursor-based O(1) insertions and deletions.",
    orderIndex: 34,
  },
  {
    slug: "stacks",
    name: "Stacks",
    description: "LIFO matching and monotonic stacks.",
    orderIndex: 35,
  },
  {
    slug: "queues-deques",
    name: "Queues & Deques",
    description: "FIFO queues, BFS, and sliding-window deques.",
    orderIndex: 36,
  },
  {
    slug: "sorting",
    name: "Sorting",
    description: "Custom comparators, intervals, and merge sort.",
    orderIndex: 37,
  },
  {
    slug: "hashing",
    name: "Hashing",
    description: "Hash-table lookups and frequency tables.",
    orderIndex: 38,
  },
  {
    slug: "trees-bst",
    name: "Trees & BST",
    description: "Binary search trees and level-order traversal.",
    orderIndex: 39,
  },
  {
    slug: "heaps",
    name: "Heaps & Priority Queues",
    description: "Priority dispatching and top-k selection.",
    orderIndex: 40,
  },
  {
    slug: "graphs",
    name: "Graphs",
    description: "Adjacency lists, BFS, DFS, and topological sort.",
    orderIndex: 41,
  },
  {
    slug: "greedy",
    name: "Greedy",
    description: "Locally optimal choices with exchange proofs.",
    orderIndex: 42,
  },
  {
    slug: "dynamic-programming",
    name: "Dynamic Programming",
    description: "Overlapping subproblems and optimal substructure.",
    orderIndex: 43,
  },
  {
    slug: "number-theory",
    name: "Number Theory",
    description: "Primes, sieves, and prefix counting.",
    orderIndex: 44,
  },
  {
    slug: "bit-manipulation",
    name: "Bit Manipulation",
    description: "Bitwise XOR and binary representations.",
    orderIndex: 45,
  },
  {
    slug: "backtracking",
    name: "Backtracking",
    description: "Constraint-pruned recursive search and combinatorial enumeration.",
    orderIndex: 46,
  },
];

export const PROBLEM_CURRICULUM_MAPPINGS: readonly ProblemCurriculumMapping[] = [
  // CC101 (73 problems across 8 exact CodeChum C++ lessons: 8/9/6/5/9/12/12/12)
  ...CC101_CURRICULUM_MAPPINGS,

  // CC102 (12)
  {
    slug: "slug-line-normalizer",
    placements: [
      { trackSlug: "cc102", moduleSlug: "functions-strings", orderIndex: 0, isPrimary: true },
    ],
    topicSlugs: ["functions", "strings"],
    prerequisiteSlugs: ["score-above-average"],
  },
  {
    slug: "run-length-badge",
    placements: [
      { trackSlug: "cc102", moduleSlug: "functions-strings", orderIndex: 1, isPrimary: true },
    ],
    topicSlugs: ["functions", "strings"],
    prerequisiteSlugs: ["slug-line-normalizer"],
  },
  {
    slug: "anagram-pair-audit",
    placements: [
      { trackSlug: "cc102", moduleSlug: "functions-strings", orderIndex: 2, isPrimary: true },
    ],
    topicSlugs: ["strings", "arrays"],
    prerequisiteSlugs: ["run-length-badge"],
  },
  {
    slug: "seating-grid-totals",
    placements: [
      { trackSlug: "cc102", moduleSlug: "matrices-collections", orderIndex: 0, isPrimary: true },
    ],
    topicSlugs: ["2d-arrays"],
    prerequisiteSlugs: ["score-above-average"],
  },
  {
    slug: "matrix-quarter-turn",
    placements: [
      { trackSlug: "cc102", moduleSlug: "matrices-collections", orderIndex: 3, isPrimary: true },
    ],
    topicSlugs: ["2d-arrays"],
    prerequisiteSlugs: ["seating-grid-totals"],
  },
  {
    slug: "roster-tag-reconciler",
    placements: [
      { trackSlug: "cc102", moduleSlug: "matrices-collections", orderIndex: 1, isPrimary: true },
    ],
    topicSlugs: ["collections"],
    prerequisiteSlugs: ["anagram-pair-audit"],
  },
  {
    slug: "inventory-ledger-tally",
    placements: [
      { trackSlug: "cc102", moduleSlug: "matrices-collections", orderIndex: 4, isPrimary: true },
    ],
    topicSlugs: ["collections", "sorting"],
    prerequisiteSlugs: ["anagram-pair-audit"],
  },
  {
    slug: "student-rank-board",
    placements: [
      {
        trackSlug: "cc102",
        moduleSlug: "structs-pointers-recursion",
        orderIndex: 0,
        isPrimary: true,
      },
    ],
    topicSlugs: ["structs-records", "sorting"],
    prerequisiteSlugs: ["inventory-ledger-tally"],
  },
  {
    slug: "range-reverse-ops",
    placements: [
      {
        trackSlug: "cc102",
        moduleSlug: "structs-pointers-recursion",
        orderIndex: 1,
        isPrimary: true,
      },
    ],
    topicSlugs: ["pointers-references", "arrays"],
    prerequisiteSlugs: ["shelf-left-shift"],
  },
  {
    slug: "collatz-step-depth",
    placements: [
      {
        trackSlug: "cc102",
        moduleSlug: "structs-pointers-recursion",
        orderIndex: 2,
        isPrimary: true,
      },
    ],
    topicSlugs: ["recursion", "functions"],
    prerequisiteSlugs: ["slug-line-normalizer"],
  },
  {
    slug: "nested-folder-depth",
    placements: [
      {
        trackSlug: "cc102",
        moduleSlug: "structs-pointers-recursion",
        orderIndex: 3,
        isPrimary: true,
      },
    ],
    topicSlugs: ["recursion", "strings"],
    prerequisiteSlugs: ["collatz-step-depth"],
  },
  {
    slug: "log-record-sanitizer",
    placements: [
      { trackSlug: "cc102", moduleSlug: "text-parsing-debugging", orderIndex: 0, isPrimary: true },
    ],
    topicSlugs: ["parsing-validation", "strings"],
    prerequisiteSlugs: ["slug-line-normalizer"],
  },

  // CC103 (12 new + 4 existing retained = 16)
  {
    slug: "first-threshold-index",
    placements: [
      {
        trackSlug: "cc103",
        moduleSlug: "complexity-search-windows",
        orderIndex: 0,
        isPrimary: true,
      },
    ],
    topicSlugs: ["binary-search", "arrays"],
    prerequisiteSlugs: ["score-above-average"],
  },
  {
    slug: "cable-cut-planner",
    placements: [
      {
        trackSlug: "cc103",
        moduleSlug: "complexity-search-windows",
        orderIndex: 1,
        isPrimary: true,
      },
    ],
    topicSlugs: ["binary-search"],
    prerequisiteSlugs: ["first-threshold-index"],
  },
  {
    slug: "subarray-window-cap",
    placements: [
      {
        trackSlug: "cc103",
        moduleSlug: "complexity-search-windows",
        orderIndex: 2,
        isPrimary: true,
      },
    ],
    topicSlugs: ["sliding-window", "arrays"],
    prerequisiteSlugs: ["score-above-average"],
  },
  {
    slug: "bracket-audit",
    placements: [
      { trackSlug: "cc103", moduleSlug: "linear-adts", orderIndex: 0, isPrimary: true },
      { trackSlug: "cc102", moduleSlug: "functions-strings", orderIndex: 3, isPrimary: false },
    ],
    topicSlugs: ["stacks", "strings"],
    prerequisiteSlugs: ["slug-line-normalizer"],
  },
  {
    slug: "playlist-cursor-sim",
    placements: [{ trackSlug: "cc103", moduleSlug: "linear-adts", orderIndex: 1, isPrimary: true }],
    topicSlugs: ["linked-lists", "stacks"],
    prerequisiteSlugs: ["bracket-audit"],
  },
  {
    slug: "next-warmer-reading",
    placements: [{ trackSlug: "cc103", moduleSlug: "linear-adts", orderIndex: 2, isPrimary: true }],
    topicSlugs: ["stacks", "arrays"],
    prerequisiteSlugs: ["bracket-audit"],
  },
  {
    slug: "sliding-peak-monitor",
    placements: [{ trackSlug: "cc103", moduleSlug: "linear-adts", orderIndex: 3, isPrimary: true }],
    topicSlugs: ["queues-deques", "sliding-window"],
    prerequisiteSlugs: ["subarray-window-cap", "next-warmer-reading"],
  },
  {
    slug: "pair-signal",
    placements: [
      { trackSlug: "cc103", moduleSlug: "sorting-hashing", orderIndex: 0, isPrimary: true },
      { trackSlug: "cc102", moduleSlug: "matrices-collections", orderIndex: 2, isPrimary: false },
    ],
    topicSlugs: ["hashing", "collections", "arrays"],
    prerequisiteSlugs: ["score-above-average"],
  },
  {
    slug: "deploy-windows",
    placements: [
      { trackSlug: "cc103", moduleSlug: "sorting-hashing", orderIndex: 1, isPrimary: true },
      { trackSlug: "explore", moduleSlug: "greedy-dp", orderIndex: 2, isPrimary: false },
    ],
    topicSlugs: ["sorting", "greedy"],
    prerequisiteSlugs: ["student-rank-board"],
  },
  {
    slug: "inversion-audit-count",
    placements: [
      { trackSlug: "cc103", moduleSlug: "sorting-hashing", orderIndex: 2, isPrimary: true },
    ],
    topicSlugs: ["sorting", "recursion"],
    prerequisiteSlugs: ["collatz-step-depth", "deploy-windows"],
  },
  {
    slug: "top-k-frequent-tags",
    placements: [
      { trackSlug: "cc103", moduleSlug: "sorting-hashing", orderIndex: 3, isPrimary: true },
    ],
    topicSlugs: ["hashing", "sorting", "heaps"],
    prerequisiteSlugs: ["pair-signal"],
  },
  {
    slug: "bst-level-order-audit",
    placements: [
      { trackSlug: "cc103", moduleSlug: "trees-bst-heaps", orderIndex: 0, isPrimary: true },
    ],
    topicSlugs: ["trees-bst", "queues-deques"],
    prerequisiteSlugs: ["nested-folder-depth"],
  },
  {
    slug: "task-priority-dispatcher",
    placements: [
      { trackSlug: "cc103", moduleSlug: "trees-bst-heaps", orderIndex: 1, isPrimary: true },
    ],
    topicSlugs: ["heaps", "queues-deques"],
    prerequisiteSlugs: ["top-k-frequent-tags"],
  },
  {
    slug: "relay-grid",
    placements: [
      { trackSlug: "cc103", moduleSlug: "graphs-bfs-dfs", orderIndex: 0, isPrimary: true },
      { trackSlug: "explore", moduleSlug: "applied-competitive", orderIndex: 0, isPrimary: false },
    ],
    topicSlugs: ["graphs", "queues-deques", "2d-arrays"],
    prerequisiteSlugs: ["seating-grid-totals", "bst-level-order-audit"],
  },
  {
    slug: "campus-network-clusters",
    placements: [
      { trackSlug: "cc103", moduleSlug: "graphs-bfs-dfs", orderIndex: 1, isPrimary: true },
    ],
    topicSlugs: ["graphs", "queues-deques"],
    prerequisiteSlugs: ["relay-grid"],
  },
  {
    slug: "course-prereq-order",
    placements: [
      { trackSlug: "cc103", moduleSlug: "graphs-bfs-dfs", orderIndex: 2, isPrimary: true },
      { trackSlug: "explore", moduleSlug: "applied-competitive", orderIndex: 1, isPrimary: false },
    ],
    topicSlugs: ["graphs", "heaps"],
    prerequisiteSlugs: ["campus-network-clusters", "task-priority-dispatcher"],
  },

  // Explore (4 new + cross-placements above)
  {
    slug: "room-booking-greedy",
    placements: [{ trackSlug: "explore", moduleSlug: "greedy-dp", orderIndex: 0, isPrimary: true }],
    topicSlugs: ["greedy", "sorting"],
    prerequisiteSlugs: ["deploy-windows"],
  },
  {
    slug: "coin-way-counter",
    placements: [{ trackSlug: "explore", moduleSlug: "greedy-dp", orderIndex: 1, isPrimary: true }],
    topicSlugs: ["dynamic-programming"],
    prerequisiteSlugs: ["room-booking-greedy"],
  },
  {
    slug: "coprime-range-sieve",
    placements: [{ trackSlug: "explore", moduleSlug: "math-bits", orderIndex: 1, isPrimary: true }],
    topicSlugs: ["number-theory", "arrays"],
    prerequisiteSlugs: ["score-above-average"],
  },
  {
    slug: "unique-signal-xor",
    placements: [{ trackSlug: "explore", moduleSlug: "math-bits", orderIndex: 0, isPrimary: true }],
    topicSlugs: ["bit-manipulation", "arrays"],
    prerequisiteSlugs: ["score-above-average"],
  },

  // Phase 07D Competitive Hard Pool Expansion (14 tri-language Hard problems: 7 CC103 + 7 Explore)
  {
    slug: "bipartite-shift-split",
    placements: [
      { trackSlug: "cc103", moduleSlug: "graphs-bfs-dfs", orderIndex: 3, isPrimary: true },
      { trackSlug: "explore", moduleSlug: "applied-competitive", orderIndex: 2, isPrimary: false },
    ],
    topicSlugs: ["graphs", "queues-deques"],
    prerequisiteSlugs: ["campus-network-clusters"],
  },
  {
    slug: "critical-relay-bridges",
    placements: [
      { trackSlug: "cc103", moduleSlug: "graphs-bfs-dfs", orderIndex: 4, isPrimary: true },
    ],
    topicSlugs: ["graphs", "recursion"],
    prerequisiteSlugs: ["campus-network-clusters"],
  },
  {
    slug: "weighted-fiber-route",
    placements: [
      { trackSlug: "cc103", moduleSlug: "graphs-bfs-dfs", orderIndex: 5, isPrimary: true },
      { trackSlug: "explore", moduleSlug: "applied-competitive", orderIndex: 3, isPrimary: false },
    ],
    topicSlugs: ["graphs", "heaps"],
    prerequisiteSlugs: ["relay-grid", "task-priority-dispatcher"],
  },
  {
    slug: "zero-one-toll-grid",
    placements: [
      { trackSlug: "explore", moduleSlug: "applied-competitive", orderIndex: 4, isPrimary: true },
    ],
    topicSlugs: ["graphs", "queues-deques", "2d-arrays"],
    prerequisiteSlugs: ["relay-grid", "sliding-peak-monitor"],
  },
  {
    slug: "knapsack-budget-load",
    placements: [{ trackSlug: "explore", moduleSlug: "greedy-dp", orderIndex: 3, isPrimary: true }],
    topicSlugs: ["dynamic-programming"],
    prerequisiteSlugs: ["coin-way-counter"],
  },
  {
    slug: "strict-rising-chain",
    placements: [{ trackSlug: "explore", moduleSlug: "greedy-dp", orderIndex: 4, isPrimary: true }],
    topicSlugs: ["dynamic-programming", "binary-search"],
    prerequisiteSlugs: ["coin-way-counter", "first-threshold-index"],
  },
  {
    slug: "deadline-profit-slots",
    placements: [{ trackSlug: "explore", moduleSlug: "greedy-dp", orderIndex: 5, isPrimary: true }],
    topicSlugs: ["greedy", "heaps", "sorting"],
    prerequisiteSlugs: ["room-booking-greedy", "task-priority-dispatcher"],
  },
  {
    slug: "fuel-stop-minimizer",
    placements: [{ trackSlug: "explore", moduleSlug: "greedy-dp", orderIndex: 6, isPrimary: true }],
    topicSlugs: ["greedy", "heaps"],
    prerequisiteSlugs: ["room-booking-greedy", "task-priority-dispatcher"],
  },
  {
    slug: "tree-diameter-span",
    placements: [
      { trackSlug: "cc103", moduleSlug: "trees-bst-heaps", orderIndex: 2, isPrimary: true },
    ],
    topicSlugs: ["trees-bst", "graphs", "queues-deques"],
    prerequisiteSlugs: ["bst-level-order-audit", "campus-network-clusters"],
  },
  {
    slug: "running-median-stream",
    placements: [
      { trackSlug: "cc103", moduleSlug: "trees-bst-heaps", orderIndex: 3, isPrimary: true },
    ],
    topicSlugs: ["heaps", "sorting"],
    prerequisiteSlugs: ["task-priority-dispatcher"],
  },
  {
    slug: "blocked-queens-placement",
    placements: [
      { trackSlug: "explore", moduleSlug: "applied-competitive", orderIndex: 5, isPrimary: true },
    ],
    topicSlugs: ["backtracking", "recursion"],
    prerequisiteSlugs: ["nested-folder-depth"],
  },
  {
    slug: "target-sum-combos",
    placements: [
      { trackSlug: "explore", moduleSlug: "applied-competitive", orderIndex: 6, isPrimary: true },
    ],
    topicSlugs: ["backtracking", "recursion", "sorting"],
    prerequisiteSlugs: ["collatz-step-depth", "deploy-windows"],
  },
  {
    slug: "exact-pattern-positions",
    placements: [
      {
        trackSlug: "cc103",
        moduleSlug: "complexity-search-windows",
        orderIndex: 3,
        isPrimary: true,
      },
    ],
    topicSlugs: ["strings", "arrays"],
    prerequisiteSlugs: ["subarray-window-cap"],
  },
  {
    slug: "min-cover-window",
    placements: [
      {
        trackSlug: "cc103",
        moduleSlug: "complexity-search-windows",
        orderIndex: 4,
        isPrimary: true,
      },
    ],
    topicSlugs: ["strings", "sliding-window", "hashing"],
    prerequisiteSlugs: ["subarray-window-cap", "pair-signal"],
  },
];
