# Curriculum Practice Library

Outcode's practice library organizes programming challenges into database-backed learning tracks, ordered modules, topics, and optional prerequisites designed primarily to support first-year BS Computer Science students at Batangas State University while remaining open and useful for general learners and competitive programmers.

## Research references and syllabus disclaimer

> [!IMPORTANT]
> The exact official Batangas State University BSCS course syllabi are unavailable. Treat Outcode's track and module mappings as **research-informed preparation**, not an officially verified institutional syllabus. All curriculum mappings live in relational PostgreSQL tables and `apps/web/src/lib/execution/problems-data/curriculum.ts` so they can be revised without duplicating problems or altering immutable `ProblemRevision` history.

Curriculum alignment was informed by:

1. **CHED Course Specifications (CMO No. 02, Series of 2014)** — Philippine Commission on Higher Education computing program course specifications (`https://legacy.ched.gov.ph/wp-content/uploads/2017/10/CMO-02-2014.pdf`).
2. **CHED Revised PSGs for BSCS, BSIS, and BSIT (CMO No. 25, Series of 2015)** — Common Computing core progression across Introduction to Computing, Computer Programming 1, Computer Programming 2, and Data Structures and Algorithms (`https://www.scribd.com/document/408361195/15-CMO-25-s2015-Revised-PSGs-for-BSCS-BSIS-and-BSIT-programs-pdf`).
3. **BatStateU CC102 Study Material** — Publicly referenced BatStateU CC102 review pointers indicating Python coverage (lists, tuples, dictionaries, sets, recursion, file/error concepts) alongside C++ (`https://www.scribd.com/document/1057847829/CC102-IT-Pointers-to-Review-pdf`).

## Learning tracks and targets

| Track   | Title                          | Status   | Current problems\* | Long-term target | Focus                                                                                                                         |
| ------- | ------------------------------ | -------- | ------------------ | ---------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| CC100   | Web Fundamentals               | Upcoming | 0                  | 30               | Semantic HTML, forms/tables, CSS box model, Flexbox, Grid, responsive layouts (Web Playground planned)                        |
| CC101   | Programming Fundamentals       | Active   | 73                 | 73               | Exact 8-lesson CodeChum C++ sequence (Fundamentals, Operators, Strings, Typecasting, Libraries, Selection, Iteration, Arrays) |
| CC102   | Advanced Computer Programming  | Active   | 12 primary (14)    | 70               | Functions, scope, strings, 2D arrays, sets/maps, C++ pointers/structs, Python collections, recursion                          |
| CC103   | Data Structures and Algorithms | Active   | 16                 | 90               | Binary search, sliding window, linked lists, stacks, queues, deques, sorting, hashing, BST, heaps, graphs                     |
| Explore | Beyond the Curriculum          | Active   | 4 primary (7)      | 50               | Greedy, dynamic programming, number theory/sieve, bit manipulation, and competitive challenges                                |
| **All** | **Unique published problems**  | —        | **105**            | **313**          | Single source of truth per problem; cross-track placements never duplicate problem rows or test cases                         |

\*Parenthesized counts include cross-track placements (for example, `pair-signal` and `bracket-audit` have primary placement in CC103 and secondary placement in CC102; `deploy-windows`, `relay-grid`, and `course-prereq-order` appear in both CC103 and Explore).

## Exact BatStateU CC101 8-lesson sequence

CC101 follows the exact 8-lesson CodeChum C++ progression, defaulting to **C++ (GCC)** while retaining Python 3 and JavaScript (Node.js) support:

| Lesson   | Title                    | Problems | Topics Covered                                                                                                           |
| -------- | ------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------ |
| Lesson 1 | Programming Fundamentals | 8        | Programming Language Overview, Output Operations, Basic Escape Sequences, Input Operations                               |
| Lesson 2 | Operators                | 9        | Arithmetic Operators, Assignment Operators, Bitwise Operators                                                            |
| Lesson 3 | Strings                  | 6        | String Handling (`cin`, `getline`, concatenation, length, fixed indexing)                                                |
| Lesson 4 | Typecasting              | 5        | Implicit and explicit casting (`int`, `double`, `char`, ASCII)                                                           |
| Lesson 5 | Built-in Libraries       | 9        | Pre-defined Character (`<cctype>`), String (`<string>`), and Math (`<cmath>`) Functions/Methods                          |
| Lesson 6 | Selection Structures     | 12       | Selection Structure, Relational & Boolean Operators, `if`, `if...else`, `if...else if...else`, `switch`, Nested Decision |
| Lesson 7 | Iterative Structures     | 12       | Iterative Structure, `while`, `do...while`, `for`, Nested Loop, `break`, `continue`                                      |
| Lesson 8 | Arrays                   | 12       | Arrays, One Dimensional Arrays, Multi Dimensional Arrays, Array Traversal                                                |

Every CC101 problem is audited so it is solvable using only concepts from its current lesson and earlier lessons (no user-defined functions, recursion, pointers, `std::vector`, or advanced STL). Starter templates include only required beginner headers (`#include <iostream>`, etc.). During the Phase 06D.1 audit, `temperature-band-converter` was reclassified from Lesson 1 to Lesson 6 (Selection Structures) and the 12 existing CC101 problems received additive `version: 2` revisions with cleaned C++ starter templates while preserving `version: 1` revisions, drafts, and historical submissions untouched.

## Dual-language CC102 preparation

Because first-semester CC101 uses C++ (CodeChum) while available CC102 review material indicates Python may be used in second-semester CC102, Outcode intentionally supports both **C++** and **Python** (plus **JavaScript** for language-independent challenges):

- 103 of the 105 problems accept C++ (GCC), Python 3, and JavaScript (Node.js) (with CC101 defaulting to C++).
- 2 CC102 problems are explicitly language-focused:
  - `roster-tag-reconciler` — Python-only (sets, tuples, and dictionaries).
  - `range-reverse-ops` — C++-only (pointer/iterator range manipulation and references).
- `POST /api/submissions` and the workbench language selector enforce each problem's `supportedLanguages` list from PostgreSQL.

## Concept practice vs. I/O-enforced evaluation

Standard input/output judging validates functional correctness and asymptotic runtime/memory limits, **not** the internal syntax used by a player's solution. Whenever a challenge is designed to practice a specific technique (such as recursion, pointers/references, linked lists, stacks, or BSTs), Outcode explicitly labels it with a `conceptPracticeNote` in PostgreSQL and renders a transparent callout on `/practice/[slug]` stating that I/O grading checks outputs and limits rather than enforcing a specific implementation pattern.

## Non-locking progression and honest completion

- **Optional prerequisites:** `ProblemPrerequisite` records power the **Recommended next** queue and prerequisite links on problem statements, without locking general learners or experienced students out of any challenge.
- **Honest completion counts:** Track and module progress bars count only genuine non-simulated accepted submissions (`isSimulated === false`). Mock development passes are labeled separately as `Simulated pass`.
- **CC100 Web Playground:** Track metadata and two planned HTML/CSS modules are seeded in PostgreSQL with `status = 'upcoming'`. HTML/CSS execution and visual grading are intentionally deferred to a future phase.

## Verification & remaining limitations

- **Verified catalog integrity:** All **105** unique problems (**73** CC101 across 8 exact lessons `8/9/6/5/9/12/12/12`, **12** CC102 primary, **16** CC103, **4** Explore primary) and **768** test cases (**234** public, **534** hidden; every problem has at least 2 public and 5 hidden cases) are verified against independent reference solvers (`CURATED_REFERENCE_SOLVERS`) with 0 mismatches, exact `starterCode` / `supportedLanguages` parity, minimal-header CC101 C++ starter checks, non-harder prerequisite alignment, same/earlier lesson CC101 prerequisite ordering, and a 3-color DFS check confirming 0 circular prerequisites.
- **Remaining limitations:**
  - Real code execution and public execution remain disabled (`EXECUTION_ENGINE=disabled`, `EXECUTION_PUBLIC_ENABLED=false`) pending isolated sandbox provisioning and security verification (Phase 06E).
  - Reference-solution verification currently executes TypeScript reference solvers (`CURATED_REFERENCE_SOLVERS`) against all 768 test cases; actual compiled C++ (`g++`) reference-solution execution against the starter templates is deferred to Phase 06E once the isolated execution sandbox is provisioned.
  - Monaco ships selective ESM bundles for Python, C++, and JavaScript with local `editor.worker.js` and custom snippets (not full language-server semantic type checking).
  - Step-through breakpoints, live variable inspection, and call-stack debuggers remain deferred beyond Phase 06D (standard I/O sandbox execution does not support interactive DAP sessions).
  - BatStateU BSCS course alignment is research-informed preparation rather than an officially verified university syllabus.
