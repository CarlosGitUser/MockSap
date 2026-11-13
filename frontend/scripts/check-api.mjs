import { randomUUID } from 'node:crypto';

const api = 'http://localhost:4200/api';

function expect(condition, operation, detail) {
  if (!condition) throw new Error(`${operation}: ${detail}`);
}

async function request(operation, path, expectedStatus, { body, token } = {}) {
  let response;
  try {
    response = await fetch(`${api}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new Error(`${operation}: no se pudo acceder a ${api}${path}`);
  }

  expect(
    response.status === expectedStatus,
    operation,
    `HTTP ${response.status}; se esperaba HTTP ${expectedStatus}`,
  );
  try {
    return await response.json();
  } catch {
    throw new Error(`${operation}: la respuesta no contiene JSON válido`);
  }
}

async function registerAndLogin(label) {
  const username = `check-${label}-${randomUUID()}`;
  const password = randomUUID();
  const register = `Registrar cuenta ${label}`;
  const user = await request(register, '/auth/register', 201, {
    body: { username, password, displayName: `Prueba ${label}` },
  });
  expect(user?.id && user.username === username, register, 'usuario inesperado');

  const login = `Iniciar sesión con la cuenta ${label}`;
  const session = await request(login, '/auth/login', 200, { body: { username, password } });
  expect(
    typeof session?.accessToken === 'string' && session.accessToken.length > 0
      && session.user?.id === user.id,
    login,
    'sesión inesperada',
  );
  return { id: user.id, username, token: session.accessToken };
}

async function check() {
  const health = await request('Salud de Spring Boot', '/actuator/health', 200);
  expect(health?.status === 'UP', 'Salud de Spring Boot', 'estado distinto de UP');

  const sender = await registerAndLogin('a');
  const recipient = await registerAndLogin('b');
  const { token } = sender;
  const profile = await request('Consultar perfil', '/users/me', 200, { token });
  expect(profile?.id === sender.id, 'Consultar perfil', 'el perfil no coincide con la sesión');

  const matches = await request(
    'Buscar destinatario',
    `/users?search=${encodeURIComponent(recipient.username.slice(0, -4))}`,
    200,
    { token },
  );
  expect(
    Array.isArray(matches) && matches.some((user) => user.id === recipient.id),
    'Buscar destinatario',
    'la búsqueda no devolvió la segunda cuenta',
  );

  const directRequest = { token, body: { username: recipient.username } };
  const direct = await request('Crear chat directo', '/conversations/direct', 201, directRequest);
  expect(direct?.id && direct.type === 'DIRECT', 'Crear chat directo', 'conversación inesperada');
  const existing = await request('Reabrir chat directo', '/conversations/direct', 200, directRequest);
  expect(existing?.id === direct.id, 'Reabrir chat directo', 'cambió el ID de la conversación');

  const conversations = await request('Listar conversaciones', '/conversations', 200, { token });
  expect(
    Array.isArray(conversations) && conversations.some((item) => item.id === direct.id),
    'Listar conversaciones',
    'falta la conversación creada',
  );

  const content = 'Mensaje de prueba de MockSap';
  const message = await request(
    'Enviar mensaje',
    `/conversations/${encodeURIComponent(direct.id)}/messages`,
    201,
    { token, body: { content } },
  );
  expect(
    message?.id && message.content === content && message.conversationId === direct.id
      && message.senderId === sender.id,
    'Enviar mensaje',
    'la confirmación no coincide con el texto, el chat o el remitente',
  );

  console.log('API OK. Dos cuentas registradas y autenticadas, chat directo reutilizado y mensaje confirmado (HTTP 201).');
}

try {
  await check();
} catch (error) {
  console.error(`Falló check:api. ${error.message}`);
  process.exitCode = 1;
}
