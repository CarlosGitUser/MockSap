# MockSap Angular frontend

## Run locally on Windows

Install Node.js 24 and JDK 21, then start Docker Desktop. For a fresh checkout, create `mocksap/.env` from `mocksap/.env.example` and set `JWT_SECRET` to a Base64-encoded random 64-byte value. See the [backend development guide](../mocksap/DESARROLLO.md) for configuration details.

From the repository root, start Spring Boot and PostgreSQL in PowerShell.

```powershell
.\mocksap\start-dev.ps1
```

Wait for [the health endpoint](http://localhost:8080/api/actuator/health) to return `"status": "UP"`. In a second PowerShell window, start Angular from the repository root.

```powershell
cd frontend
npm.cmd ci
npm.cmd start
```

Open [MockSap on localhost](http://localhost:4200). Angular forwards `/api` requests to Spring Boot on port 8080. Use `localhost` throughout the browser test so the refresh cookie works with the default local configuration.

## Test with two accounts

Use a regular window and a private window, or two separate browser profiles, so each account has its own cookies. The interface labels below are in Spanish.

1. In the regular window, open [the login page](http://localhost:4200/login). Click **Crear una cuenta**, fill in **Usuario**, **Nombre visible**, and **Contraseña**, then click **Registrarme**. After registration, the app signs you in and opens **Chats** at `/chat`.
2. In the private window, repeat the registration with a different username. Keep both windows open.
3. In the first window, enter the second account's username or its prefix under **Buscar usuarios** and click **Buscar**. Select the matching user to open a direct conversation. Selecting the same user again reuses that conversation.
4. Type a message in **Mensaje** in the first window and click **Enviar**. The conversation should appear in the second window's list. Open it, send another message from the first window and verify that it appears live once in each window. The sender's field should clear.
5. In the second window, open DevTools **Network** and select **Offline**. Wait for its `/api/ws` connection to close, then send another message from the first window. Return the second window to **No throttling** and keep the chat open. After a new `/api/ws` connection opens, verify that the missed message appears once and that the next message arrives live.
6. Reload `/chat` in the first window. The refresh cookie should restore the session so **Chats** loads again without asking for credentials. The conversation should still appear in the list.
7. In the first window, open **Mi cuenta** and click **Cerrar sesión**. The chat's WebSocket closes when you leave that page. Confirm that visiting `/chat` after signing out redirects to `/login` and that the second window still has its own session.

See the [Chrome DevTools Network reference](https://developer.chrome.com/docs/devtools/network/reference/#offline) for the offline setting.

If the active WebSocket stays open in **Offline**, use the development console in the second window to close it while keeping the chat mounted. Angular's development tools expose the page instance, and StompJS attempts to reconnect after `forceDisconnect()`.

```js
const chat = ng.getComponent(document.querySelector('app-chat-page'));
chat.realtime.client.forceDisconnect();
```

## Test groups with three accounts

Once Spring Boot and Angular are running as described above, use three separate browser profiles on localhost:4200. Register a different account in each profile so each has its own session.

1. With account A, select **Nuevo grupo**, name the group, search for B, select **Agregar**, and select **Crear grupo**. Open the group as B. Under **Integrantes**, confirm that A is an administrator and B is a member.
2. With A, search for C under **Agregar integrante por nombre de usuario** and select **Agregar**. Reload C's chat list, open the group, and check that all three accounts appear under **Integrantes**.
3. Send a message as A. Reload /chat as C and open the group to verify that the message appears in the history.
4. Select **Salir del grupo** as A while A is the only administrator. The group should stay open and show that another administrator is required.
5. With A, select **Hacer administrador** for C, then **Expulsar** for B and confirm. Reload /chat as B and verify that the group is absent from the list.
6. Select **Salir del grupo** as A and verify that the group disappears from A's list. Reopen **Integrantes** as C and confirm that C remains the only administrator.

## Automated checks

Run these commands from `frontend`. Both `check` commands require Spring Boot, PostgreSQL and Angular to be running as described above. The API check creates three unique test accounts and exercises direct and group chats. The realtime check creates two unique test accounts and a direct chat in the local database.

```powershell
npm.cmd run check:api
npm.cmd run check:realtime
npm.cmd test -- --watch=false
npm.cmd run build
```

`check:realtime` connects the recipient to `ws://localhost:4200/api/ws`, subscribes to `/user/queue/messages` and confirms delivery with a bounded series of test messages. It then sends a separate HTTP request from the sender and checks that the `201` response and the recipient's STOMP `MESSAGE` have the same `id`, `conversationId` and `content`. Success prints `Tiempo real OK` and the message ID. The test data remains in the local database.
