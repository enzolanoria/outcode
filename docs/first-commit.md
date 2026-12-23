# First Commit — Phase 03B

First Commit is an optional, provisional placement assessment for local learning. It is neither standardized nor academically certified. Allow about 5–10 minutes for 10 questions. There is no time limit or speed-based measure.

## Educational foundation

Question objectives use Remember, Understand, Apply, Analyze and Evaluate from the [revised Bloom taxonomy](https://www.cdc.gov/training-development/media/pdfs/2026/01/BloomsTaxonomy-of-Educational-Objectives.pdf). Create is deferred until executable challenges exist. The [ACM/IEEE-CS/AAAI CS2023 report](https://csed.acm.org/wp-content/uploads/2025/11/CS2023-Report.htm) informs coverage of software development, algorithmic foundations, data structures, programming language foundations and problem-solving. [Computational thinking](https://openstax.org/books/introduction-computer-science/pages/2-1-computational-thinking) informs decomposition, pattern recognition, abstraction and algorithm design. These references guide authoring and are independent of Outcode's proposed product scoring.

| Competency               | Easy | Medium | Hard | Total | Future weight |
| ------------------------ | ---: | -----: | ---: | ----: | ------------: |
| Programming fundamentals |    2 |      1 |    0 |     3 |           20% |
| Output prediction        |    1 |      1 |    1 |     3 |           25% |
| Bug identification       |    0 |      1 |    1 |     2 |           25% |
| Problem-solving logic    |    0 |      1 |    1 |     2 |           30% |
| Total                    |    3 |      4 |    3 |    10 |          100% |

Easy questions target basic concepts or a direct trace. Medium questions require interacting conditions, state or a multi-step trace. Hard questions require recursive tracing, invariants, edge cases or algorithm comparisons under constraints.

## Bank and selection

The server-only bank in apps/web/src/lib/first-commit/bank.ts has 20 stable question IDs, four distinct options for each item, a single indexed answer, explanation, objective, competency, difficulty, Bloom level and language dependency. Four easy fundamentals items support the two easy fundamentals slots. Every other slot has two alternatives. Questions are sampled without replacement inside each slot using a Fisher–Yates shuffle, and choices are shuffled independently with stable option IDs.

All options use original, concise wording and plausible misunderstandings. Each question specifies relevant bounds or assumptions. The bank was reviewed by tracing code and evaluating distractors against the stated objective. The two JavaScript variants for easy output prediction were independently executed in a Node test sandbox. Other languages and unanswered preferences get the same language-neutral statements or pseudocode; language preference does not affect category or difficulty.

| IDs         | Review outcome                                                                                      |
| ----------- | --------------------------------------------------------------------------------------------------- |
| fund-e1–e4  | Boolean state, repetition, parameter and integer count each directly fit the described requirement. |
| fund-m1–m2  | Assign the function return; enforce both inclusive bounds and unused status.                        |
| out-e1–e2   | Direct traces produce 7 and 2. Both JavaScript variants produce the same outputs.                   |
| out-m1–m2   | Filtered sum is 11; running a values are 3, 6, 10.                                                  |
| out-h1–h2   | Recursive sequence ends at 13; reset accumulator reaches 8.                                         |
| bug-m1–m2   | Include equality; initialize maximum from a real element.                                           |
| bug-h1–h2   | Advance low beyond mid; preserve the full seen set.                                                 |
| logic-m1–m2 | Frequency mapping; previous reading plus count.                                                     |
| logic-h1–h2 | Two advancing indices meet both bounds; maintain the largest two distinct values.                   |

## Interface and security

The authenticated route /first-commit requires a completed profile on the server. The begin action repeats that check and reads the preferred language from the profile. It returns only question IDs, statement, optional code, display language and shuffled choices. The answer key, explanations, cognitive metadata and difficulties stay in a server-only module. No question endpoint is needed beyond the authenticated server action.

The chosen question set and answers stay in component state while the player revisits questions or enters review. Leaving, signing out or refreshing can discard progress. In-app links and sign-out use the Cherry Protocol exit confirmation modal. The shared dialog retains the scrollbar gutter when locking the page to prevent layout shifts. Continue, close and Escape preserve progress. Returning to a cached history entry resets the unfinished assessment. The browser's native unload confirmation remains for refresh, tab close and external navigation, subject to browser support. No submission, result, timer, persistent attempt, retake feature or classification change is available in this phase.

## Phase 03C integration

Server-side scoring will require a trustworthy attempt and question/choice identities, ownership checks and the original answer mappings. The proposed competency weights above are product decisions. The planned classifications are Unranked before completion, Beginner below 40%, Intermediate from 40% to below 70%, Advanced from 70% to below 90%, and Expert from 90% through 100%. These boundaries are provisional and have no scientific validation. First Commit remains separate from competitive rankings.

## Development checks

Run the bank checks with `node --test apps/web/tests/first-commit.test.mjs` from the root using Node 22.15+ in the 22.x release line or Node 24+. They cover required metadata, distinct choices, valid keys, independent competency and difficulty quotas, slot coverage, 320 generated forms, fallback, public payload shape and both JavaScript variants.

For manual checks, sign in using a completed profile, select Explore First Commit on the dashboard, begin and answer several questions. Navigate backward and forward, revisit with the numbered buttons, and review answers. Confirm the exit prompt, try both palettes and a narrow viewport, then verify that signed-out access redirects to login. Review must indicate submission and scoring are unavailable.
