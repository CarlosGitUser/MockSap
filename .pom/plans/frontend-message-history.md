# feat: frontend-message-history
brainstorm: none
status: done

## Goal
Load message history when a conversation is first opened and fetch older pages using the server's nextBefore cursor. Preserve confirmed sends, stable message identity and per-conversation loading/error state.

## Touches
- frontend/src/app/core/chat/chat-api.ts — normalize history messageId to the existing message model
- frontend/src/app/core/chat/chat-api.spec.ts — verify initial and before query parameters
- frontend/src/app/features/chat/chat-page.ts — load history on selection, merge pages and display loading/retry/older controls
- frontend/src/app/features/chat/chat-page.spec.ts — verify pagination, retries, isolation and send/history races

## Steps
- [x] 1. Add the history API client — done when: `cd frontend; npm test -- --watch=false --include=src/app/core/chat/chat-api.spec.ts`
- [x] 2. Integrate per-conversation history state and controls — done when: `cd frontend; npm run build`
- [x] 3. Cover cursor pagination and concurrent responses — done when: `cd frontend; npm test -- --watch=false --include=src/app/features/chat/chat-page.spec.ts`
- [x] 4. Full verification — done when: `cd frontend; npm test -- --watch=false; if ($LASTEXITCODE -eq 0) { npm run build }`

## Notes
- Preserve the existing uncommitted backend and otherParticipant changes.
- The initial request omits before and asks for 30 messages. Later requests use the server's nextBefore verbatim.
- Cache successfully loaded history per conversation for this page visit.
- Reverse each descending server page for display. Merge by ID while preserving sends completed during the request.
- Scope pending results and retries by conversation ID. Guard repeated loads.
- Pom tools are connected to another repository. Use local search and file reads for this workspace.

## Review
reviewed: 2026-11-18
### Changed
- Include empty pages, retry cursor preservation, duplicate IDs and send/history races in verification.
- Normalize history responses inside ChatApi so existing send callers retain their message shape.
### Unresolved
- None. Implementation is authorized.

## Verification
- All 33 frontend tests passed, including history normalization, cursor parameters, chronological display, retries, conversation isolation and both send/history response orders.
- Production build passed.
- git diff --check passed.
- Final review checked the backend DTO contract, existing send callers, per-conversation request guards, cursor preservation and duplicate IDs. No actionable findings.
- Live walkthrough on 2026-11-18 used Brave, Angular on 127.0.0.1:4200, Spring Boot on port 8080 and local PostgreSQL 16.
- A test conversation with 65 messages loaded in cumulative pages of 30, 60 and 65, with no duplicate entries. The older-history button disappeared at the beginning of the conversation.
- Sending from the browser produced a 66th message. After a full page reload, the sent message appeared exactly once in the latest page and the draft was empty.
- Two local fixture accounts and their test conversation remain available for inspection.
