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
4. Type a message in **Mensaje** and click **Enviar**. The message should appear in the selected chat after the server confirms the send, and the field should clear. This version shows messages confirmed during the current visit. Message history and delivery in the second window are pending.
5. Reload `/chat` in the first window. The refresh cookie should restore the session so **Chats** loads again without asking for credentials. The conversation should still appear in the list.
6. In the first window, open **Mi cuenta** and click **Cerrar sesión**. The app should redirect to `/login`. Open `/chat` again and confirm that it redirects back to `/login`. The second window should still have its own session.

## Automated checks

Run these commands from `frontend`. The API check requires both servers to be running and creates two test accounts, a direct conversation, and one message in the local database.

```powershell
npm.cmd run check:api
npm.cmd test -- --watch=false
npm.cmd run build
```
