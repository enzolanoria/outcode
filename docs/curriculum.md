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

| Track   | Title                          | Status   | Initial problems\* | Long-term target | Focus                                                                                                     |
| ------- | ------------------------------ | -------- | ------------------ | ---------------- | --------------------------------------------------------------------------------------------------------- |
| CC100   | Web Fundamentals               | Upcoming | 0                  | 30               | Semantic HTML, forms/tables, CSS box model, Flexbox, Grid, responsive layouts (Web Playground planned)    |
| CC101   | Programming Fundamentals       | Active   | 12                 | 60               | C++ / Python / JS syntax, I/O, operators, conditionals, switch, loops, nested patterns, 1D arrays         |
| CC102   | Advanced Computer Programming  | Active   | 12 primary (14)    | 70               | Functions, scope, strings, 2D matrices, sets/maps, C++ pointers/structs, Python collections, recursion    |
| CC103   | Data Structures and Algorithms | Active   | 16                 | 90               | Binary search, sliding window, linked lists, stacks, queues, deques, sorting, hashing, BST, heaps, graphs |
| Explore | Beyond the Curriculum          | Active   | 4 primary (7)      | 50               | Greedy, dynamic programming, number theory/sieve, bit manipulation, and competitive challenges            |
| **All** | **Unique published problems**  | —        | **44**             | **300**          | Single source of truth per problem; cross-track placements never duplicate problem rows or test cases     |

\*Parenthesized counts include cross-track placements (for example, `pair-signal` and `bracket-audit` have primary placement in CC103 and secondary placement in CC102; `deploy-windows`, `relay-grid`, and `course-prereq-order` appear in both CC103 and Explore).

## Dual-language CC102 preparation

Because first-semester CC101 uses C++ (CodeChum) while available CC102 review material indicates Python may be used in second-semester CC102, Outcode intentionally supports both **C++** and **Python** (plus **JavaScript** for language-independent challenges):

- 42 of the 44 problems accept Python 3, C++ (GCC), and JavaScript (Node.js).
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

- **Verified catalog integrity:** All **44** unique problems and **329** test cases (**102** public, **227** hidden; every problem has at least 2 public and 5 hidden cases) are verified against independent reference solvers (`CURATED_REFERENCE_SOLVERS`) with 0 mismatches, exact `starterCode` / `supportedLanguages` parity, non-harder prerequisite alignment, and a 3-color DFS check confirming 0 circular prerequisites.
- **Remaining limitations:**
  - Real code execution and public execution remain disabled (`EXECUTION_ENGINE=disabled`, `EXECUTION_PUBLIC_ENABLED=false`) pending isolated sandbox provisioning and security verification.
  - Durable autosaving, refresh recovery, multi-tab draft conflicts, and advanced visual debugging belong to Phase 06D.
  - Monaco ships selective ESM bundles for Python, C++, and JavaScript with local `editor.worker.js` and custom snippets (not full language-server semantic type checking).
  - BatStateU BSCS course alignment is research-informed preparation rather than an officially verified university syllabus.
