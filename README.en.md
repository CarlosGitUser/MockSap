# MockSap

[Español](README.md) · **English**

A real-time messaging app built with **Java 21, Spring Boot 4, Angular 21, and PostgreSQL 16**. Chat one-on-one or in groups, share files, and catch up on missed messages after a connection drops.

[Run locally](#run-locally) · [Design decisions](#design-decisions) · [Tests](#tests) · [API](#api)

![MockSap chat showing online status, unread counts, and a shared PDF](docs/chat.png)

*The Angular interface is in Spanish. This screenshot uses fictional data.*

## Features

- **Direct messages.** Find someone by username. Opening a chat from either account brings up the same conversation.
- **Groups.** Create a group, invite members, rename it, and promote another administrator. The last administrator must appoint a successor before leaving.
- **Messages and attachments.** Send text or share a file of up to 50 MB with an optional caption. Only current conversation members can download files.
- **Presence and read status.** The conversation list shows the latest activity and each user's unread count. If you have two chat tabs open, closing one keeps you online.

## Run locally

Install **JDK 21**, **Node.js 24** with npm, and **Docker** with Compose v2. The repository includes the Maven Wrapper. Make sure ports `4200`, `8080`, and `5433` are available.

```bash
git clone https://github.com/CarlosGitUser/MockSap.git
cd MockSap
node setup.mjs
```

The [setup script](setup.mjs) creates `mocksap/.env` with a random PostgreSQL password and JWT signing key. It leaves an existing file untouched. Keep the same credentials while reusing the database volume.

**Terminal 1 · Backend and PostgreSQL**

On Windows, run this in PowerShell from the repository root.

```powershell
.\mocksap\start-dev.ps1
```

On Linux or macOS, run these commands from the repository root.

```bash
cd mocksap
docker compose up -d --wait db
./mvnw spring-boot:run
```

Wait for the [API health endpoint](http://localhost:8080/api/actuator/health) to report `UP`.

**Terminal 2 · Angular**

Open a second terminal at the repository root.

```bash
cd frontend
npm ci
npm start
```

Open [localhost:4200](http://localhost:4200). The Angular development server forwards HTTP and WebSocket requests to Spring Boot. If PowerShell blocks `npm.ps1`, use `npm.cmd`.

### Try it with two accounts

1. Register two accounts in separate browser profiles. A regular window and a private window work well. Select **Crear una cuenta** to register.
2. In the first window, find the second account under **Buscar usuarios**. Send a message and use **Adjuntar** to share a file. Check the unread count in the second window before opening the chat.
3. Open the conversation, select **Descargar** to download the attachment, and reload the page. Check that you stay signed in, the attachment is still available, and the unread count stays cleared.
4. Close the last chat tab for one account. The other account should see the last connection time under **Última conexión**.

To stop the app, press `Ctrl+C` in both terminals and run `docker compose stop db` from `mocksap/`. PostgreSQL keeps the message history in its volume. Files live separately in `mocksap/data/attachments/`. To reuse files from an earlier installation, set `ATTACHMENT_PATH` in `mocksap/.env` to their existing directory.

## Design decisions

```mermaid
flowchart LR
  UI[Angular · Signals] -->|REST · JSON and multipart| API[Spring Boot]
  API -->|JPA| DB[(PostgreSQL)]
  API -->|FileStorage| Files[(Local disk)]
  API -->|Committed message| Broker[STOMP broker]
  Broker -->|Private queues| UI
```

### What happens when the connection drops?

The client sends messages over HTTP. Spring stores each message and publishes it to each member's private queue after the transaction commits. On reconnect, Angular fetches the history back to the last known message. It merges messages by ID so the HTTP response, STOMP event, and history entry produce a single chat bubble.

[After-commit delivery](mocksap/src/main/java/com/learning/mocksap/message/MessageRealTimePublisher.java) · [History recovery](frontend/src/app/features/chat/chat-page.ts) · [Message ordering](frontend/src/app/features/chat/message-order.ts)

### How do unread counts work?

A single PostgreSQL query returns the latest message preview and unread count for each conversation. Each member has a separate read marker. Both history pagination and read tracking order messages by timestamp, using the message ID to break ties. A delayed request cannot move a read marker backward.

[Conversation summaries](mocksap/src/main/java/com/learning/mocksap/conversation/repository/ConversationRepository.java) · [Read marker updates](mocksap/src/main/java/com/learning/mocksap/message/MessageRepository.java)

### Who can access the data?

- The client keeps the access JWT in memory. The server rotates the refresh token in an `HttpOnly` cookie and revokes the token family if it detects reuse. [Session management](mocksap/src/main/java/com/learning/mocksap/auth/AuthService.java)
- Spring validates the JWT when the STOMP client connects. Clients can subscribe only to their own message and presence queues. Users can see each other's online status only if they share a conversation. [STOMP authorization](mocksap/src/main/java/com/learning/mocksap/auth/JwtStompInterceptor.java) · [Presence](mocksap/src/main/java/com/learning/mocksap/presence/PresenceService.java)
- Files use UUID storage keys. The download endpoint checks membership and sets `Content-Disposition: attachment`. If an upload transaction rolls back, the service deletes the file. [Attachment service](mocksap/src/main/java/com/learning/mocksap/attachment/AttachmentService.java)

## Tests

With Docker running and the Angular dependencies installed, start at the repository root.

```bash
cd frontend
npm test -- --watch=false
npm run build
cd ../mocksap
./mvnw -B -ntp -Dsmoke=true test
```

On Windows, set `JAVA_HOME` to JDK 21 and replace the last command with `.\mvnw.cmd -B -ntp "-Dsmoke=true" test`.

| Layer | What the tests cover |
| --- | --- |
| [Spring Boot and PostgreSQL](mocksap/src/test/java/com/learning/mocksap) | Testcontainers starts temporary databases to verify queries, permissions, sessions, and persistence. |
| [WebSocket](mocksap/src/test/java/com/learning/mocksap/PresenceTests.java) | Real connections exercise the first connection, the last tab closing, and isolation between users. |
| [Angular](frontend/src/app/features/chat/chat-page.spec.ts) | Vitest covers interactions, drafts, reconnection, read tracking, and out-of-order messages. |
| [HTTP and STOMP client](frontend/scripts/check-api.mjs) | With `-Dsmoke=true`, Node connects to the test server, compares uploaded and downloaded bytes, and verifies that a removed member loses access. |

The [GitHub Actions workflow](.github/workflows/ci.yml) runs these checks on every push and pull request. To test the Angular proxy manually with both servers running, follow the [frontend guide](frontend/README.md).

## API

All REST routes use the `/api` prefix. Chat operations require `Authorization: Bearer <token>`.

| Operation | Endpoint |
| --- | --- |
| List conversations, latest activity, and unread counts | `GET /conversations` |
| Open a direct chat or create a group | `POST /conversations/direct` · `POST /conversations/group` |
| Fetch an earlier page of messages | `GET /conversations/{id}/messages?before={messageId}&limit=30` |
| Send text or mark messages as read | `POST /conversations/{id}/messages` · `POST /conversations/{id}/read` |
| Upload and download a file | `POST /conversations/{id}/attachments` · `GET /attachments/{id}` |
| Fetch initial presence information | `GET /presence` |

The client connects to `/api/ws` and subscribes to `/user/queue/messages` and `/user/queue/presence`. The [Angular API client](frontend/src/app/core/chat/chat-api.ts) defines the types and remaining chat operations.

## Scope

This version runs on a single backend instance. The STOMP broker and active sessions live in memory. Running multiple instances would require shared presence state and coordination of message delivery. Hibernate updates the local database schema. A production deployment should use versioned migrations and back up both the database volume and the attachment directory.

[Windows development setup (Spanish)](mocksap/DESARROLLO.md) · [Manual group and reconnection tests](frontend/README.md)
