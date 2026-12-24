import type { LearningTrackDefinition, ProblemCurriculumMapping, TopicDefinition } from "./types";

const RESEARCH_PREPARATION_NOTE =
  "Research-informed preparation aligned with CHED CMO No. 25 (s. 2015) and public study references — not an officially verified BatStateU BSCS syllabus. Track mappings are extensible and easy to revise.";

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
    subtitle: "Syntax, I/O, conditionals, loops, patterns, and arrays",
    description:
      "Reinforce first-semester programming concepts from basic variables and operators through control flow, nested loops, patterns, and 1D array manipulation.",
    orderIndex: 1,
    targetProblemCount: 60,
    status: "active",
    curriculumNote: RESEARCH_PREPARATION_NOTE,
    modules: [
      {
        slug: "syntax-io-operators",
        title: "Syntax, I/O & Operators",
        description: "Variables, typed constants, standard I/O, integer division, and modulo math.",
        orderIndex: 0,
      },
      {
        slug: "conditionals-branching",
        title: "Conditionals & Branching",
        description: "Multi-branch conditionals, switch-style mappings, and boolean logic.",
        orderIndex: 1,
      },
      {
        slug: "loops-patterns",
        title: "Loops, Nested Loops & Patterns",
        description: "Iteration, running accumulators, nested loops, and exact text patterns.",
        orderIndex: 2,
      },
      {
        slug: "arrays-manipulation",
        title: "Arrays & Array Manipulation",
        description: "1D array traversal, comparisons, cyclic shifts, and neighbor filtering.",
        orderIndex: 3,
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
  {
    slug: "io-operators",
    name: "I/O & Operators",
    description: "Standard input/output, variables, and integer arithmetic.",
    orderIndex: 0,
  },
  {
    slug: "conditionals",
    name: "Conditionals",
    description: "Branching, switch logic, and boolean expressions.",
    orderIndex: 1,
  },
  {
    slug: "loops-patterns",
    name: "Loops & Patterns",
    description: "Single/nested loops, accumulators, and text patterns.",
    orderIndex: 2,
  },
  {
    slug: "arrays",
    name: "Arrays",
    description: "1D array traversal, rotation, and indexing.",
    orderIndex: 3,
  },
  {
    slug: "functions",
    name: "Functions",
    description: "Modular helpers, parameters, return values, and scope.",
    orderIndex: 4,
  },
  {
    slug: "strings",
    name: "Strings",
    description: "Character scanning, normalization, and encoding.",
    orderIndex: 5,
  },
  {
    slug: "2d-arrays",
    name: "2D Arrays",
    description: "Matrix traversals and coordinate transforms.",
    orderIndex: 6,
  },
  {
    slug: "collections",
    name: "Sets & Maps",
    description: "Sets, dictionaries, hash maps, and deduplication.",
    orderIndex: 7,
  },
  {
    slug: "structs-records",
    name: "Structs & Records",
    description: "Composite records and multi-key sorting.",
    orderIndex: 8,
  },
  {
    slug: "pointers-references",
    name: "Pointers & References",
    description: "C++ pointer/reference in-place helpers.",
    orderIndex: 9,
  },
  {
    slug: "recursion",
    name: "Recursion",
    description: "Recursive recurrences and nested structure parsing.",
    orderIndex: 10,
  },
  {
    slug: "parsing-validation",
    name: "Parsing & Validation",
    description: "Defensive record parsing and error handling.",
    orderIndex: 11,
  },
  {
    slug: "binary-search",
    name: "Binary Search",
    description: "O(log n) lower bounds and monotonic answer search.",
    orderIndex: 12,
  },
  {
    slug: "sliding-window",
    name: "Sliding Window",
    description: "Two-pointer subarray windows and monotonic deques.",
    orderIndex: 13,
  },
  {
    slug: "linked-lists",
    name: "Linked Lists",
    description: "Cursor-based O(1) insertions and deletions.",
    orderIndex: 14,
  },
  {
    slug: "stacks",
    name: "Stacks",
    description: "LIFO matching and monotonic stacks.",
    orderIndex: 15,
  },
  {
    slug: "queues-deques",
    name: "Queues & Deques",
    description: "FIFO queues, BFS, and sliding-window deques.",
    orderIndex: 16,
  },
  {
    slug: "sorting",
    name: "Sorting",
    description: "Custom comparators, intervals, and merge sort.",
    orderIndex: 17,
  },
  {
    slug: "hashing",
    name: "Hashing",
    description: "Hash-table lookups and frequency tables.",
    orderIndex: 18,
  },
  {
    slug: "trees-bst",
    name: "Trees & BST",
    description: "Binary search trees and level-order traversal.",
    orderIndex: 19,
  },
  {
    slug: "heaps",
    name: "Heaps & Priority Queues",
    description: "Priority dispatching and top-k selection.",
    orderIndex: 20,
  },
  {
    slug: "graphs",
    name: "Graphs",
    description: "Adjacency lists, BFS, DFS, and topological sort.",
    orderIndex: 21,
  },
  {
    slug: "greedy",
    name: "Greedy",
    description: "Locally optimal choices with exchange proofs.",
    orderIndex: 22,
  },
  {
    slug: "dynamic-programming",
    name: "Dynamic Programming",
    description: "Overlapping subproblems and optimal substructure.",
    orderIndex: 23,
  },
  {
    slug: "number-theory",
    name: "Number Theory",
    description: "Primes, sieves, and prefix counting.",
    orderIndex: 24,
  },
  {
    slug: "bit-manipulation",
    name: "Bit Manipulation",
    description: "Bitwise XOR and binary representations.",
    orderIndex: 25,
  },
];

export const PROBLEM_CURRICULUM_MAPPINGS: readonly ProblemCurriculumMapping[] = [
  // CC101 (12)
  {
    slug: "campus-change-counter",
    placements: [
      { trackSlug: "cc101", moduleSlug: "syntax-io-operators", orderIndex: 0, isPrimary: true },
    ],
    topicSlugs: ["io-operators"],
    prerequisiteSlugs: [],
  },
  {
    slug: "temperature-band-converter",
    placements: [
      { trackSlug: "cc101", moduleSlug: "syntax-io-operators", orderIndex: 1, isPrimary: true },
    ],
    topicSlugs: ["io-operators", "conditionals"],
    prerequisiteSlugs: ["campus-change-counter"],
  },
  {
    slug: "receipt-discount-split",
    placements: [
      { trackSlug: "cc101", moduleSlug: "syntax-io-operators", orderIndex: 2, isPrimary: true },
    ],
    topicSlugs: ["io-operators"],
    prerequisiteSlugs: ["campus-change-counter"],
  },
  {
    slug: "grade-equivalent-mapper",
    placements: [
      { trackSlug: "cc101", moduleSlug: "conditionals-branching", orderIndex: 0, isPrimary: true },
    ],
    topicSlugs: ["conditionals"],
    prerequisiteSlugs: ["temperature-band-converter"],
  },
  {
    slug: "lab-access-gate",
    placements: [
      { trackSlug: "cc101", moduleSlug: "conditionals-branching", orderIndex: 1, isPrimary: true },
    ],
    topicSlugs: ["conditionals"],
    prerequisiteSlugs: ["grade-equivalent-mapper"],
  },
  {
    slug: "triangle-frame-check",
    placements: [
      { trackSlug: "cc101", moduleSlug: "conditionals-branching", orderIndex: 2, isPrimary: true },
    ],
    topicSlugs: ["conditionals", "io-operators"],
    prerequisiteSlugs: ["lab-access-gate"],
  },
  {
    slug: "step-stair-blueprint",
    placements: [
      { trackSlug: "cc101", moduleSlug: "loops-patterns", orderIndex: 0, isPrimary: true },
    ],
    topicSlugs: ["loops-patterns"],
    prerequisiteSlugs: ["grade-equivalent-mapper"],
  },
  {
    slug: "hollow-banner-box",
    placements: [
      { trackSlug: "cc101", moduleSlug: "loops-patterns", orderIndex: 1, isPrimary: true },
    ],
    topicSlugs: ["loops-patterns", "conditionals"],
    prerequisiteSlugs: ["step-stair-blueprint"],
  },
  {
    slug: "streak-power-table",
    placements: [
      { trackSlug: "cc101", moduleSlug: "loops-patterns", orderIndex: 2, isPrimary: true },
    ],
    topicSlugs: ["loops-patterns"],
    prerequisiteSlugs: ["step-stair-blueprint"],
  },
  {
    slug: "score-above-average",
    placements: [
      { trackSlug: "cc101", moduleSlug: "arrays-manipulation", orderIndex: 0, isPrimary: true },
    ],
    topicSlugs: ["arrays", "loops-patterns"],
    prerequisiteSlugs: ["streak-power-table"],
  },
  {
    slug: "shelf-left-shift",
    placements: [
      { trackSlug: "cc101", moduleSlug: "arrays-manipulation", orderIndex: 1, isPrimary: true },
    ],
    topicSlugs: ["arrays"],
    prerequisiteSlugs: ["score-above-average"],
  },
  {
    slug: "sensor-spike-filter",
    placements: [
      { trackSlug: "cc101", moduleSlug: "arrays-manipulation", orderIndex: 2, isPrimary: true },
    ],
    topicSlugs: ["arrays", "conditionals"],
    prerequisiteSlugs: ["score-above-average"],
  },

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
];
