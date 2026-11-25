# Chat App — Build Spec

A WhatsApp-style messaging app: username-based accounts, password login with JWT,
a REST API, real-time messaging, group chats, and support for any attachment type.

This document is written to be handed directly to a developer who is **new to Spring and new to Angular**.
It tells you *what* to build and *in what order*, with enough contract detail (entities, endpoints,
schema) that you don't have to invent the shape of things yourself. Where something is a common
beginner trap, it's flagged with **⚠️ Gotcha**.

---

## 1. Goals & scope

**Must have**
- Accounts identified by **username** (not phone number), with display name + optional avatar.
- **Password login** → server returns a **JWT**; all protected API calls send that token.
- **REST API** for everything except the live message stream.
- **Direct (1:1) chats** and **group chats**.
- **Attachments of any type** (images, PDFs, zips, whatever) — store + download, don't restrict.
- **Real-time delivery** — a message appears for the other person without a manual refresh.

**Explicitly out of scope (v1)** — keep these off the table so the junior doesn't drown:
- Phone/SMS, contacts sync, end-to-end encryption, voice/video calls.
- Message reactions, replies/threads, forwarding, message search.
- Multi-device sync, push notifications to a phone.

Some of these are listed as **stretch** phases at the end. Ship the core first.

---

## 2. Decisions made for you

These are chosen to be the *boring, well-documented* path so a beginner can find tutorials when stuck.
Change any of them if you have a reason — they're noted so you know what's a decision vs. a requirement.

| Area | Choice | Why |
|---|---|---|
| Backend | Spring Boot 3.x, Java 21 | LTS, huge docs surface |
| Build | Maven (Gradle is fine too) | Either works; pick one and don't mix |
| DB | PostgreSQL | Real relational DB; matches what you'll use in prod |
| Persistence | Spring Data JPA (Hibernate) | Least code for a beginner |
| Auth | Spring Security + JWT access token (HS256) + rotating refresh token | Stateless calls, revocable sessions |
| Real-time | STOMP over WebSocket (`spring-boot-starter-websocket`) | First-class Spring support, simple client |
| File storage | Local disk in v1, behind a `FileStorage` interface | Swap to MinIO/S3 later without touching callers |
| Frontend | Angular 21, standalone components, signals, new control flow | Matches house style |
| HTTP client | Angular `HttpClient` + interceptors | Built-in, no extra deps |
| Styling | Plain CSS or PrimeNG (house style) | Don't over-invest in UI for v1 |

---

## 3. Architecture at a glance

```
┌─────────────────┐         REST (JSON)          ┌──────────────────────┐
│   Angular SPA   │ ───────────────────────────► │   Spring Boot API    │
│                 │ ◄─────────────────────────── │                      │
│  - auth guard   │      WebSocket (STOMP)        │  - Security + JWT    │
│  - http intcpt  │ ◄──────────────────────────► │  - REST controllers  │
│  - stomp client │                               │  - STOMP broker      │
└─────────────────┘                               │  - JPA repositories  │
                                                   └──────────┬───────────┘
                                                              │
                                              ┌───────────────┴───────────────┐
                                              │                               │
                                        ┌─────▼──────┐                 ┌──────▼──────┐
                                        │ PostgreSQL │                 │  File store │
                                        │            │                 │ (disk→MinIO)│
                                        └────────────┘                 └─────────────┘
```

**Two channels, on purpose:**
- **REST** for everything request/response: login, listing chats, fetching message history, uploading files, managing groups.
- **WebSocket (STOMP)** *only* for the live push: "a new message arrived in a chat you're in."

A message is still **saved via the persistence layer and broadcast over STOMP** — the WebSocket is a delivery
mechanism, not the source of truth. History always comes from REST. This separation keeps the junior from
trying to make WebSockets do everything.

---

## 4. Data model

Seven tables. This is the heart of the app — get this right and the rest follows.

### Entities

**`users`**
| column | type | notes |
|---|---|---|
| id | UUID (PK) | |
| username | varchar, **unique**, lowercased | the login + the @handle |
| display_name | varchar | shown in UI |
| password_hash | varchar | BCrypt, **never** plaintext |
| avatar_url | varchar, nullable | |
| created_at | timestamptz | |

**`conversations`** — both 1:1 and groups live here
| column | type | notes |
|---|---|---|
| id | UUID (PK) | |
| type | enum `DIRECT` \| `GROUP` | |
| name | varchar, nullable | groups only |
| avatar_url | varchar, nullable | groups only |
| direct_key | varchar, nullable, **unique** | see ⚠️ below |
| created_by | UUID → users.id | |
| created_at | timestamptz | |

**`conversation_members`** — who is in which chat
| column | type | notes |
|---|---|---|
| id | UUID (PK) | |
| conversation_id | UUID → conversations.id | |
| user_id | UUID → users.id | |
| role | enum `ADMIN` \| `MEMBER` | group admin can add/remove/rename |
| joined_at | timestamptz | |
| last_read_message_id | UUID, nullable | drives unread counts |
| **unique** (conversation_id, user_id) | | a user is in a chat at most once |

**`messages`**
| column | type | notes |
|---|---|---|
| id | UUID (PK) | |
| conversation_id | UUID → conversations.id | indexed |
| sender_id | UUID → users.id | null for SYSTEM messages |
| type | enum `TEXT` \| `ATTACHMENT` \| `SYSTEM` | |
| content | text, nullable | the text body (or null for pure-attachment) |
| created_at | timestamptz | indexed, used for ordering + pagination |
| edited_at | timestamptz, nullable | |
| deleted_at | timestamptz, nullable | soft delete |

**`attachments`** — metadata only; bytes live in the file store
| column | type | notes |
|---|---|---|
| id | UUID (PK) | |
| message_id | UUID → messages.id | |
| original_filename | varchar | |
| content_type | varchar | as reported, but don't trust it (see §8) |
| size_bytes | bigint | |
| storage_key | varchar | UUID-based key on disk / object store |
| created_at | timestamptz | |

**`refresh_tokens`** — long-lived sessions; lets you revoke and rotate (the access JWT stays stateless)
| column | type | notes |
|---|---|---|
| id | UUID (PK) | |
| user_id | UUID → users.id | indexed |
| token_hash | varchar | SHA-256 of the opaque token — **never store the raw token** |
| family_id | UUID | all tokens from one login share a family (for reuse detection) |
| expires_at | timestamptz | e.g. 30 days out |
| revoked_at | timestamptz, nullable | set on rotation, logout, or reuse detection |
| created_at | timestamptz | |

> **⚠️ Gotcha — duplicate 1:1 chats.** Without a guard you'll create a *new* direct conversation
> every time two people start chatting. Fix: for a `DIRECT` conversation, set `direct_key` to the two
> user IDs sorted and joined, e.g. `min(idA,idB) + ":" + max(idA,idB)`. Put a **unique constraint** on it.
> "Open a chat with @bob" then becomes *get-or-create by `direct_key`*. Groups leave `direct_key` null.

### Relationships
- A `user` has many `conversation_members`; a `conversation` has many `conversation_members`.
- A `conversation` has many `messages`; a `message` has 0..N `attachments`.
- A 1:1 chat is just a `GROUP`-less conversation with exactly **two** members.
- A `user` has many `refresh_tokens` (one live one per logged-in device/session).

---

## 5. Authentication

### Registration & login
- `POST /api/auth/register` — create user, hash password with **BCrypt** (`PasswordEncoder`).
- `POST /api/auth/login` — verify password, then issue **two** tokens (see below).

### Two-token model
You issue a **short-lived access token** and a **long-lived refresh token**. This is the standard,
correct setup and it's worth doing from day one — retrofitting it later means touching the interceptor,
the auth service, and every place that assumed a single token.

**Access token** — a stateless JWT, the thing sent on every API call.
- Algorithm **HS256** with a server secret (env var, *not* committed).
- Claims: `sub` = user id, `username`, `iat`, `exp`. **Short TTL** — 15 minutes.
- Sent as `Authorization: Bearer <token>`. The server never looks it up in the DB; it just verifies the signature + expiry.

**Refresh token** — an opaque random string (not a JWT), used *only* to get a new access token.
- Long TTL — e.g. **30 days**. Stored **hashed** in `refresh_tokens` so it can be revoked.
- Lives in an **`httpOnly`, `Secure`, `SameSite` cookie** — JavaScript can't read it, which keeps it out of reach of XSS. The access token, by contrast, lives only in memory (a field/signal in the auth service), never `localStorage`.

### The refresh flow
1. `POST /api/auth/refresh` — browser automatically sends the refresh cookie. Server hashes it, looks it up, checks it's not expired/revoked.
2. Server issues a **new access token** *and* a **new refresh token**, revoking the old one (`revoked_at`). This is **rotation** — a refresh token is single-use.
3. New refresh token goes back as a fresh cookie; new access token in the JSON body.

> **⚠️ Gotcha — refresh-token rotation + reuse detection.** Because each refresh token is single-use, if
> an *already-rotated* (revoked) token is ever presented again, that's a signal it was stolen and replayed.
> The correct response: revoke the **entire `family_id`**, forcing that user to log in again. The
> `family_id` column exists for exactly this. Basic rotation is the must-have; reuse detection is a few
> extra lines on top and worth adding the same day.

### Server validation
Protected requests are authenticated by a **`OncePerRequestFilter`** that parses the *access* token and
sets the `SecurityContext`:

Skeleton of the filter (the bit beginners always fumble):

```java
public class JwtAuthFilter extends OncePerRequestFilter {
  @Override
  protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
      throws ServletException, IOException {
    String header = req.getHeader("Authorization");
    if (header != null && header.startsWith("Bearer ")) {
      String token = header.substring(7);
      try {
        var claims = jwtService.parse(token);            // throws if invalid/expired
        var auth = new UsernamePasswordAuthenticationToken(
            claims.userId(), null, List.of());           // principal = userId
        SecurityContextHolder.getContext().setAuthentication(auth);
      } catch (JwtException ignored) { /* leave unauthenticated → 401 downstream */ }
    }
    chain.doFilter(req, res);
  }
}
```

> **⚠️ Gotcha — logout has to revoke server-side.** Since the access token is stateless, "logout" can't
> just delete it client-side and call it done — it'd still be valid until it expires. Logout must hit
> `POST /api/auth/logout`, which **revokes the refresh token** (and clears the cookie) so the session
> can't be renewed. The short access-token TTL bounds the window where the orphaned access token still works.

> **⚠️ Gotcha — CORS *with credentials*.** The Angular dev server (`localhost:4200`) and the API
> (`localhost:8080`) are different origins. Because the refresh token rides in a cookie, you need
> `allowCredentials = true` on the server **and** `withCredentials: true` on the Angular requests that
> touch `/auth/*`. With credentials on, you **cannot** use a wildcard `*` allowed-origin — you must name
> the exact frontend origin. Getting this half-right is the classic afternoon-eating bug.

---

## 6. REST API reference

All routes except `auth/*` require `Authorization: Bearer <token>`. JSON in, JSON out (except uploads/downloads).

### Auth
| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/api/auth/register` | `{username, displayName, password}` | `201` user |
| POST | `/api/auth/login` | `{username, password}` | `{accessToken, user}` + refresh cookie |
| POST | `/api/auth/refresh` | — (refresh cookie) | `{accessToken}` + rotated refresh cookie |
| POST | `/api/auth/logout` | — (refresh cookie) | `204`; revokes refresh token, clears cookie |
| GET | `/api/users/me` | — | current user |

The access token comes back in the JSON **body** (the client holds it in memory); the refresh token is
set as an `httpOnly` cookie by the server and never appears in JS-readable response data.

### Users
| Method | Path | Notes |
|---|---|---|
| GET | `/api/users?search=bo` | find users by username prefix (for "start a chat") |
| GET | `/api/users/{id}` | public profile |

### Conversations
| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/api/conversations` | — | my chats, with last message + unread count |
| POST | `/api/conversations/direct` | `{username}` | **get-or-create** a 1:1 chat |
| POST | `/api/conversations/group` | `{name, memberUsernames[]}` | creates group, caller becomes ADMIN |
| GET | `/api/conversations/{id}` | — | details + members (must be a member) |
| GET | `/api/conversations/{id}/messages?before={msgId}&limit=30` | — | history, newest-first, **keyset pagination** |
| POST | `/api/conversations/{id}/messages` | `{content}` | send a text message |
| POST | `/api/conversations/{id}/read` | `{lastReadMessageId}` | mark read → updates unread count |

### Groups (subset of conversations)
| Method | Path | Notes |
|---|---|---|
| POST | `/api/conversations/{id}/members` | `{username}` — ADMIN only. Returns 200 with the added user or 409 if already a member |
| DELETE | `/api/conversations/{id}/members/{userId}` | ADMIN, or self-leave. Returns 204 on success or 409 if the last administrator would leave |
| PUT | `/api/conversations/{id}/members/{userId}/admin` | ADMIN only. Promotes an existing member. Returns 204 even if the member is already an admin |
| PATCH | `/api/conversations/{id}` | rename / change avatar — ADMIN |

### Attachments
| Method | Path | Notes |
|---|---|---|
| POST | `/api/conversations/{id}/attachments` | **multipart** upload → creates an `ATTACHMENT` message |
| GET | `/api/attachments/{id}` | authenticated download (membership-checked) |

> **⚠️ Gotcha — authorization is per-conversation.** Every one of these handlers must verify the caller
> is a **member of the conversation** before doing anything. Centralize this in one method
> (`assertMember(userId, conversationId)`) and call it everywhere. The most common security bug in chat
> apps is letting user A fetch user B's messages by guessing an ID.

> **⚠️ Gotcha — pagination.** Don't use `page=1,2,3` offset paging for an infinite-scroll message list;
> new messages shift the offsets. Use **keyset** paging: "give me 30 messages older than this message id."

---

## 7. Real-time messaging (STOMP over WebSocket)

The flow for sending a message:

1. Client `POST`s the message via REST **or** sends over STOMP — pick one path for *sending*.
   Recommended for v1: **send via REST**, because you already need that endpoint and it keeps the
   "persistence happens in the controller" story simple.
2. The server persists the message, then **broadcasts** it over STOMP to everyone in the conversation.
3. Each connected client is subscribed to its conversations and receives the push, appending it to the UI.

### Server setup
- `@EnableWebSocketMessageBroker`, register endpoint `/ws`, enable a simple in-memory broker on `/topic`.
- After saving a message, publish it:
  `messagingTemplate.convertAndSend("/topic/conversation." + conversationId, messageDto);`

### Client subscribes to
`/topic/conversation.{id}` for each conversation the user is a member of.

> **⚠️ Gotcha — authenticating the WebSocket.** The browser's WebSocket API can't set an
> `Authorization` header. Send the JWT in the **STOMP `CONNECT` frame headers** (or as a query param on
> `/ws`) and validate it in a `ChannelInterceptor` on the inbound channel. Reject the connection if the
> token is bad. Skipping this means anyone can subscribe to any conversation's topic.

> **⚠️ Gotcha — in-memory broker doesn't scale past one instance.** That's *fine* for v1 and for the
> homelab. Note it in the README so future-you knows the upgrade path is an external broker
> (RabbitMQ/Redis) when you run multiple backend instances.

---

## 8. Attachments ("any type")

"Any type" means: don't whitelist extensions, just store the bytes and the metadata. But "any type"
does **not** mean "no rules":

- **Size cap** — configurable (`spring.servlet.multipart.max-file-size`), e.g. 50 MB. Reject oversize with `413`.
- **Store under a random key**, never the user's filename. Keep `original_filename` only as metadata for display.
- **Don't trust the client's `Content-Type`.** Store what they sent, but on download **force**
  `Content-Disposition: attachment` so the browser saves rather than renders. Serving a user-uploaded
  `.html` inline is a stored-XSS hole.
- **Membership check on download** — `/api/attachments/{id}` must verify the caller is in the
  conversation that owns the message that owns the attachment.

### The storage seam
Define one interface and inject it everywhere; v1 ships the disk implementation:

```java
public interface FileStorage {
  String store(InputStream data, String contentType);  // returns storage_key
  Resource load(String storageKey);
  void delete(String storageKey);
}
```

`LocalDiskFileStorage` writes to a configured directory. Later, a `MinioFileStorage` drops in with **zero
changes to controllers**. (MinIO is a clean S3-compatible target for the homelab.)

---

## 9. Backend package structure

Group by feature, not by layer — easier for a beginner to navigate, and it scales.

```
com.example.chat
├── ChatApplication.java
├── config/            # SecurityConfig, WebSocketConfig, CorsConfig
├── auth/              # AuthController, JwtService, JwtAuthFilter, dtos
├── user/              # User entity, UserRepository, UserController, UserService
├── conversation/      # Conversation + Member entities, repos, controller, service
├── message/           # Message entity, repo, controller, service, MessageBroadcaster
├── attachment/        # Attachment entity, repo, controller, FileStorage impls
└── common/            # error handling (@ControllerAdvice), shared dtos, enums
```

Keep controllers thin (parse + delegate), put rules in services, keep entities free of business logic.

---

## 10. Frontend structure (Angular)

```
src/app/
├── core/
│   ├── auth/           # auth.service (login/logout/token), auth.guard, auth.interceptor
│   ├── api/            # typed http services: users.api, conversations.api, messages.api
│   └── realtime/       # stomp.service (connect, subscribe per conversation)
├── features/
│   ├── auth/           # login + register pages
│   ├── chat-list/      # left pane: list of conversations + unread badges
│   ├── conversation/   # right pane: message list, composer, attachment button
│   └── group/          # create group, manage members
├── shared/             # message bubble, avatar, file-chip components
└── app.routes.ts
```

Key pieces a beginner should build in this order:
- **`auth.service`** — holds the access token **in memory** (a signal), exposes `login`/`logout`/`refresh`.
  On app start, call `refresh()` once: if the refresh cookie is still valid the user is silently logged
  back in, otherwise route to `/login`. This is what makes "stay logged in across reloads" work without
  putting any token in `localStorage`.
- **`auth.interceptor`** — attaches the in-memory `Bearer` access token to outgoing requests, and on a
  `401` response **calls `/auth/refresh` once, then retries the original request** with the new token. If
  the refresh itself fails, log out and redirect. Requests to `/auth/*` must be sent with
  `withCredentials: true` so the refresh cookie is included.
- **`auth.guard`** — blocks routes when there's no valid session; redirects to `/login`.
- **`stomp.service`** — wraps the STOMP client; exposes a `messages$` stream per conversation. Connect
  *after* login, disconnect on logout.
- Use **signals** for UI state (current conversation, message list, unread counts) and the new
  `@if`/`@for` control flow.

> **⚠️ Gotcha — the refresh retry loop.** Make sure a failed `/auth/refresh` does **not** itself trigger
> another refresh attempt, and that simultaneous 401s don't fire N parallel refreshes. Guard with a
> single in-flight refresh (share one `Observable`/promise) so concurrent requests wait on the same
> refresh and retry once it resolves.

> **⚠️ Gotcha — token on the WebSocket.** The HTTP interceptor does **not** cover the STOMP connection.
> Pass the token explicitly when you connect the STOMP client (see §7).

---

## 11. Security checklist

Hand this to the junior as a definition-of-done for the auth/permissions work:

- [ ] Passwords stored only as BCrypt hashes.
- [ ] JWT secret comes from config/env, never committed.
- [ ] Access token TTL is short (~15 min); refresh token is the only long-lived credential.
- [ ] Refresh tokens stored **hashed**, never raw; delivered in an `httpOnly` `Secure` `SameSite` cookie.
- [ ] Refresh is **single-use** (rotated on every use); reused/revoked tokens revoke the whole family.
- [ ] Logout revokes the refresh token server-side and clears the cookie.
- [ ] Access token kept in memory on the client, never in `localStorage`.
- [ ] Every REST handler that touches a conversation calls `assertMember(...)`.
- [ ] Attachment download checks membership before streaming bytes.
- [ ] Downloads sent with `Content-Disposition: attachment`.
- [ ] Upload size capped; oversize rejected cleanly.
- [ ] WebSocket connection rejects missing/invalid tokens; subscriptions are membership-checked.
- [ ] CORS restricted to the known frontend origin(s).
- [ ] No raw entities returned from controllers — map to DTOs (don't leak `password_hash`).
- [ ] Generic error responses (don't leak stack traces or "user not found" vs "wrong password" distinctions on login).

---

## 12. Build phases (the order to actually do it in)

Each phase ends with something **working and demoable**. Don't start a phase before the previous one runs.

**Phase 0 — Skeletons.** Spring Boot app that starts + connects to Postgres. Angular app that serves a
blank authenticated-looking shell. Wire CORS. Confirm the two talk (a `/api/ping` → 200).

**Phase 1 — Auth.** Register, login, the **access + refresh two-token flow** (issue both on login, rotate
on `/auth/refresh`, revoke on `/auth/logout`), `auth.service` with in-memory access token + silent refresh
on startup, `auth.guard`, `auth.interceptor` with refresh-on-401 retry, `GET /users/me`. Done when: log in,
refresh the page, still logged in (via silent refresh); let the access token expire and the next call
transparently refreshes and succeeds; logout makes refresh fail; a protected route 401s without a token.

**Phase 2 — Direct chat over REST.** User search, get-or-create direct conversation, send text message,
list message history with keyset pagination, list my conversations. **No real-time yet** — a manual
refresh button is fine. Done when two users can message via two browser tabs (with refresh).

**Phase 3 — Real-time.** Add STOMP. Messages now appear live without refresh. Authenticate the socket.
Done when a message sent in tab A appears in tab B instantly.

**Phase 4 — Attachments.** Multipart upload → attachment message, authenticated download, the
`FileStorage` interface + disk impl, attachment bubble in the UI. Done when you can send a PDF and the
other person can download it.

**Phase 5 — Groups.** Create group, add/remove members, admin role, rename, system messages
("X added Y"). The 1:1 UI mostly already works since groups share the conversation model. Done when a
3-person group chat works end to end.

**Phase 6 — Polish (stretch).** Unread counts + read markers (you already stored `last_read_message_id`),
online presence, typing indicators, avatars, soft-delete a message. Pick what's worth the time.
---

## 15. Definition of done (v1)

Two users can register, log in, find each other by username, exchange text and file attachments in real
time in both 1:1 and group chats, with all access properly authorized. Everything above the WebSocket
push goes through the REST API. That's the app.


