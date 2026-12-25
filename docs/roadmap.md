# outcode roadmap

Phases 01, 02, 03A, 03B, 03C, 04 (04A–04D), 05 (05A–05D), 06 (06A–06E), and 07 (07A–07D) are implemented for local development. Phase 04 delivers private multiplayer rooms, invite codes, host controls, staged matches, room-scoped avatars, and HTTP lobby synchronization; Phase 05 adds the standalone Socket.IO realtime server, PostgreSQL `LISTEN/NOTIFY` bridge, single-use HMAC ticket auth, multi-tab presence, server-clock alignment, and automatic HTTP polling fallback; Phase 06 adds the versioned problem and curriculum library, standalone durable PostgreSQL execution worker, fullscreen Monaco coding workbench, durable drafts and visual debugging tools, and an opt-in local VM Piston execution sandbox; Phase 07 delivers end-to-end **Code Rush** competitive multiplayer matches with server-authoritative lifecycle and post-lock `clock_timestamp()` deadlines, deterministic scoring and trigger-enforced immutable standings, a fullscreen 3-pane responsive match arena, an expanded **119-problem** catalog (**880** active test cases; **15** tri-language Hard problems), and verified 2/4/8-player live reliability and fault recovery on `outcode_test` while keeping real and public execution disabled by default. The remaining phases are proposed work. The order describes dependencies and carries no release dates.

| Phase     | Scope                                   |
| --------- | --------------------------------------- |
| Phase 01  | Foundation and landing page             |
| Phase 02  | Authentication and player profiles      |
| Phase 03A | Player dashboard                        |
| Phase 03B | First Commit bank and interface         |
| Phase 03C | First Commit scoring and classification |
| Phase 04  | Multiplayer room system                 |
| Phase 05  | Real-time multiplayer infrastructure    |
| Phase 06  | Code editor and execution engine        |
| Phase 07  | Code Rush                               |
| Phase 08  | Bug Hunt and Code Relay                 |
| Phase 09  | Match results and replay                |
| Phase 10  | Rankings and progression                |
| Phase 11  | Friends and clubs                       |
| Phase 12  | Additional game modes                   |
| Phase 13  | Testing and deployment                  |

Blind Code, Output Oracle, Pixel Perfect and Boss Battle are planned for later phases. Match history, analytics and progression depend on verified match results. Verify each phase independently.

First Commit has an optional, server-scored placement assessment that assigns a provisional classification. Competitive rank, rating and progression remain separate future features.
