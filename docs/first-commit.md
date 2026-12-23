# First Commit — Phases 03B and 03C

First Commit is an optional, provisional placement assessment for local learning. It is neither standardized nor academically certified. Allow about 5–10 minutes for 10 questions. There is no time limit or speed-based measure.

## Educational foundation

Question objectives use Remember, Understand, Apply, Analyze and Evaluate from the [revised Bloom taxonomy](https://www.cdc.gov/training-development/media/pdfs/2026/01/BloomsTaxonomy-of-Educational-Objectives.pdf). Create is deferred until executable challenges exist. The [ACM/IEEE-CS/AAAI CS2023 report](https://csed.acm.org/wp-content/uploads/2025/11/CS2023-Report.htm) informs coverage of software development, algorithmic foundations, data structures, programming language foundations and problem-solving. [Computational thinking](https://openstax.org/books/introduction-computer-science/pages/2-1-computational-thinking) informs decomposition, pattern recognition, abstraction and algorithm design. These references guide authoring and are independent of Outcode's proposed product scoring.

| Competency               | Easy | Medium | Hard | Total | Weight |
| ------------------------ | ---: | -----: | ---: | ----: | -----: |
| Programming fundamentals |    2 |      1 |    0 |     3 |    20% |
| Output prediction        |    1 |      1 |    1 |     3 |    25% |
| Bug identification       |    0 |      1 |    1 |     2 |    25% |
| Problem-solving logic    |    0 |      1 |    1 |     2 |    30% |
| Total                    |    3 |      4 |    3 |    10 |   100% |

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

The authenticated route /first-commit requires a completed profile. Both the begin and submit actions repeat that check and derive player identity from the authenticated server session. The begin action uses the profile language and returns an attempt ID with public question IDs, statement, optional code, display language and shuffled choices. Completed players receive only their saved result. The answer key is held in the server-only bank and in a private database snapshot.

The chosen question set and answers stay in component state while the player revisits questions or enters review. Leaving, signing out or refreshing can discard progress. In-app links and sign-out use the Cherry Protocol exit confirmation modal. The shared dialog retains the scrollbar gutter when locking the page to prevent layout shifts. Continue, close and Escape preserve progress. Returning to a cached history entry resets the unfinished assessment. The browser's native unload confirmation remains for refresh, tab close and external navigation, subject to browser support. One attempt per player persists the authorized questions and choice ordering, so returning players get the same form. Unfinished answers themselves are discarded when leaving or refreshing.

## Phase 03C integration

The server validates exactly 10 distinct question/choice pairs against the authenticated player’s stored attempt. It rejects unknown IDs, invalid choices, repeated or missing answers and extra client scoring fields. Each correct answer earns its category weight divided by the category question count. Scores are stored as integer units of one-sixth of a percentage point (600 units = 100%); classification uses those exact units. Only displayed percentages are rounded.

Classifications are Unranked before completion, Beginner below 40%, Intermediate from 40% to below 70%, Advanced from 70% to below 90%, and Expert from 90% through 100%. The weights and boundaries are provisional product decisions with no scientific validation. Competitive rankings are separate.

The unique player key limits each player to one attempt. One transaction claims an unfinished attempt and saves submitted choices, exact score, correct counts by category, classification, completion timestamp and the profile classification. Concurrent submissions cannot overwrite a completed attempt. The first valid completion wins, and subsequent valid submissions return that saved result. Profile editing remains independent. Players can revisit saved results from the dashboard.

## Development checks

Run the bank checks with `node --test apps/web/tests/first-commit.test.mjs` from the root using Node 22.15+ in the 22.x release line or Node 24+. They cover required metadata, distinct choices, valid keys, independent competency and difficulty quotas, slot coverage, 320 generated forms, fallback, public payload shape and both JavaScript variants.

Scoring tests also cover the exact classification boundaries, all 144 possible category totals, malformed and unauthorized answer choices, and the safe rendering payload.

For the PostgreSQL integration test, generate the Prisma client, set OUTCODE_TEST_DATABASE_URL to an existing development database with permission to create schemas, then run `node --test apps/web/tests/first-commit-db.test.mjs`. The test creates and cleans up an isolated schema, applies all migrations and verifies profile preservation, concurrent starts and submissions, ownership, rollback, uniqueness, saved answers and classification, and result retrieval after reconnecting. It skips when the test database URL is absent.

For authenticated HTTP security checks, run `pnpm build` and then `node --test apps/web/tests/first-commit-security.test.mjs` with `OUTCODE_TEST_DATABASE_URL` set to a local development database. The test starts a temporary loopback production server, creates disposable players, submits forged and concurrent requests, verifies the stored results and profile classifications, and removes the test accounts.

Apply the migration locally with `pnpm db:migrate` and regenerate via `pnpm db:generate`. For manual verification:

1. Sign out and visit `/first-commit` and `/dashboard`; both should redirect to login. Sign in with an existing completed profile or create a test player.
2. Confirm an unassessed player displays Unranked. Begin First Commit and navigate backward, forward, and through the numbered buttons. Switch themes and test a narrow viewport. Confirm the exit prompt and that leaving loses answers while reopening returns the same questions.
3. Review with missing answers; Submit assessment should be disabled. Answer the remaining questions and submit. Confirm the loading state followed by the score, provisional classification, four category results and practice feedback.
4. Return to the dashboard. Check the persisted classification and View First Commit results link, then reload and sign out/in to verify the same results. Confirm the profile editor preserves the classification.
5. With two tabs of the same unfinished player, submit different valid answers close together; the first accepted outcome should appear in both sessions. Completed players should only be able to view results.
