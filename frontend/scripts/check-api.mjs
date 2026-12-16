import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@stomp/stompjs';

// An isolated Spring Boot test server can supply its random port.
const port = Number(process.env.MOCKSAP_PORT ?? 4200);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Puerto local inválido');
const api = `http://localhost:${port}/api`;
const realtime = process.argv.includes('--realtime');

function expect(condition, operation, detail) {
  if (!condition) throw new Error(`${operation}: ${detail}`);
}

async function request(
  operation,
  path,
  expectedStatus,
  { body, token, method = body === undefined ? 'GET' : 'POST' } = {},
) {
  const multipart = body instanceof FormData;
  let response;
  try {
    response = await fetch(`${api}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body === undefined || multipart ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: multipart ? body : JSON.stringify(body),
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
  if (expectedStatus === 204) return;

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

async function checkDirect(sender, recipient) {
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

  console.log('Chat directo OK. Conversación reutilizada y mensaje confirmado (HTTP 201).');
}

async function checkAttachment(id, sender, recipient) {
  const body = new FormData();
  const bytes = new Uint8Array([0, 1, 2, 127, 128, 255]);
  body.append('file', new Blob([bytes]), 'prueba.bin');
  body.append('content', 'Archivo de prueba');
  const message = await request('Subir adjunto', `/conversations/${id}/attachments`, 201,
    { token: sender.token, body });
  const file = message.attachments?.[0];
  expect(message.type === 'ATTACHMENT' && file?.id && file.sizeBytes === bytes.length,
    'Subir adjunto', 'faltan metadatos');
  const download = await fetch(`${api}/attachments/${file.id}`, {
    headers: { Authorization: `Bearer ${recipient.token}` },
    signal: AbortSignal.timeout(10000), redirect: 'error',
  });
  expect(download.ok && download.headers.get('content-disposition')?.startsWith('attachment'),
    'Descargar adjunto', 'respuesta de descarga inesperada');
  const saved = new Uint8Array(await download.arrayBuffer());
  expect(saved.length === bytes.length && saved.every((byte, index) => byte === bytes[index]),
    'Descargar adjunto', 'los bytes recibidos difieren');

  const token = recipient.token;
  async function summary() {
    const list = await request('Consultar resumen', '/conversations', 200, { token });
    return list.find(chat => chat.id === id);
  }
  const before = await summary();
  expect(before?.lastMessage?.id === message.id && before.unreadCount > 0,
    'Consultar resumen', 'el adjunto no figura como pendiente');
  await request('Marcar lectura', `/conversations/${id}/read`, 204,
    { token, body: { lastReadMessageId: message.id } });
  expect((await summary()).unreadCount === 0, 'Marcar lectura', 'quedan mensajes sin leer');
  console.log('Adjunto OK. Bytes, vista previa y marcador de lectura verificados.');
  return message;
}

async function checkRealtime(sender, recipient) {
  const direct = await request('Crear chat directo', '/conversations/direct', 201, {
    token: sender.token, body: { username: recipient.username },
  });
  expect(direct?.id && direct.type === 'DIRECT', 'Crear chat directo', 'conversación inesperada');

  const broker = new URL(`${api}/ws`);
  broker.protocol = 'ws:';
  const inbox = new Map();
  let subscriptionSent = false;
  let failure;
  const client = new Client({
    brokerURL: broker.href,
    connectHeaders: { Authorization: `Bearer ${recipient.token}` },
    connectionTimeout: 5000,
    reconnectDelay: 0,
    onConnect: () => {
      client.subscribe('/user/queue/messages', (frame) => {
        try {
          const message = JSON.parse(frame.body);
          expect(typeof message?.id === 'string', 'Leer mensaje STOMP', 'el frame carece de un ID');
          inbox.set(message.id, message);
        } catch {
          failure = 'El frame MESSAGE tiene un cuerpo inesperado.';
        }
      });
      subscriptionSent = true;
    },
    onStompError: () => { failure ??= 'Spring rechazó la sesión STOMP.'; },
    onWebSocketError: () => { failure ??= `Falló la conexión a ${broker.href}.`; },
    onWebSocketClose: () => { failure ??= 'Se cerró el WebSocket antes de completar la prueba.'; },
  });

  async function waitFor(read, timeout) {
    const deadline = Date.now() + timeout;
    while (true) {
      if (failure) throw new Error(failure);
      const value = read();
      if (value || Date.now() >= deadline) return value;
      await delay(25);
    }
  }

  function send(content) {
    return request('Enviar mensaje', `/conversations/${encodeURIComponent(direct.id)}/messages`, 201, {
      token: sender.token, body: { content },
    });
  }

  try {
    client.activate();
    expect(await waitFor(() => subscriptionSent, 5000), 'Suscribirse por STOMP', 'no llegó CONNECTED');

    // The simple broker lacks SUBSCRIBE receipts. A real delivery confirms registration.
    let ready = false;
    for (let attempt = 1; attempt <= 3 && !ready; attempt++) {
      const probe = await send(`Sondeo de suscripción ${attempt}`);
      expect(probe?.id, 'Enviar sondeo', 'el POST carece de un ID');
      ready = await waitFor(() => inbox.has(probe.id), 1000);
    }
    expect(ready, 'Verificar suscripción', 'el destinatario no recibió los sondeos');

    const content = `Mensaje en vivo de MockSap ${randomUUID()}`;
    const confirmation = await send(content);
    expect(
      confirmation?.id && confirmation.conversationId === direct.id && confirmation.content === content
        && confirmation.senderId === sender.id,
      'Confirmar mensaje HTTP', 'el POST devolvió un mensaje inesperado',
    );
    const delivery = await waitFor(() => inbox.get(confirmation.id), 5000);
    expect(delivery, 'Recibir mensaje STOMP', 'el destinatario no recibió el mensaje del POST');
    expect(
      delivery.id === confirmation.id && delivery.conversationId === confirmation.conversationId
        && delivery.content === confirmation.content,
      'Comparar HTTP con STOMP', 'el ID, la conversación o el contenido difieren',
    );
    const attachment = await checkAttachment(direct.id, sender, recipient);
    const pushed = await waitFor(() => inbox.get(attachment.id), 5000);
    expect(pushed?.attachments?.[0]?.id === attachment.attachments[0].id,
      'Recibir adjunto STOMP', 'el adjunto no coincide con la subida');
    console.log(`Tiempo real OK. HTTP 201 y STOMP MESSAGE coinciden en id, conversationId y content (${delivery.id}).`);
  } finally {
    await client.deactivate({ force: true });
  }
}

function expectMember(members, account, role, operation) {
  expect(
    Array.isArray(members) && members.some((member) =>
      member.userId === account.id && member.username === account.username && member.role === role),
    operation,
    `falta ${account.username} con el rol ${role}`,
  );
}

async function expectGroupInList(account, groupId, listed) {
  const operation = `Listar grupos de ${account.username}`;
  const conversations = await request(operation, '/conversations', 200, { token: account.token });
  expect(Array.isArray(conversations), operation, 'se esperaba una lista de conversaciones');
  const group = conversations.find((item) => item.id === groupId);
  expect(
    listed ? group?.type === 'GROUP' : group === undefined,
    operation,
    listed ? 'falta el grupo en la lista' : 'el grupo sigue en la lista',
  );
}

async function checkGroup(owner, initialMember, invitee) {
  const { token } = owner;
  const name = `Grupo de prueba ${randomUUID()}`;
  const create = 'Crear grupo';
  const group = await request(create, '/conversations/group', 201, {
    token,
    body: { name, memberUsernames: [initialMember.username] },
  });
  expect(group?.groupId && group.name === name, create, 'identificador o nombre inesperado');
  expectMember(group.members, owner, 'ADMIN', create);
  expectMember(group.members, initialMember, 'MEMBER', create);
  expect(group.members.length === 2, create, 'se esperaban dos integrantes iniciales');

  const groupPath = `/conversations/${encodeURIComponent(group.groupId)}`;
  const membersPath = `${groupPath}/members`;
  const historyPath = `${groupPath}/messages`;
  const ownerMemberPath = `${membersPath}/${encodeURIComponent(owner.id)}`;
  await expectGroupInList(owner, group.groupId, true);
  await expectGroupInList(initialMember, group.groupId, true);
  const details = 'Consultar detalle como integrante';
  const initialDetails = await request(details, groupPath, 200, { token: initialMember.token });
  expect(initialDetails?.groupName === name, details, 'el detalle devolvió otro nombre');
  expectMember(initialDetails.members, owner, 'ADMIN', details);
  expectMember(initialDetails.members, initialMember, 'MEMBER', details);

  const add = 'Agregar a la tercera cuenta';
  const addRequest = { token, body: { username: invitee.username } };
  await request('Rechazar el alta sin permisos de administrador', membersPath, 403, {
    ...addRequest,
    token: initialMember.token,
  });
  const added = await request(add, membersPath, 200, addRequest);
  expect(added?.id === invitee.id && added.username === invitee.username, add, 'integrante inesperado');
  await request('Rechazar un alta duplicada', membersPath, 409, addRequest);
  await expectGroupInList(invitee, group.groupId, true);
  const afterAdd = await request('Consultar detalle después del alta', groupPath, 200, {
    token: invitee.token,
  });
  expectMember(afterAdd?.members, invitee, 'MEMBER', add);
  expect(afterAdd.members.length === 3, add, 'se esperaban tres integrantes únicos');

  const send = 'Enviar mensaje al grupo';
  const content = 'Mensaje de prueba en el grupo de MockSap';
  const message = await request(send, historyPath, 201, { token, body: { content } });
  expect(
    message?.id && message.conversationId === group.groupId && message.senderId === owner.id
      && message.content === content,
    send,
    'la confirmación no coincide con el grupo, el remitente o el texto',
  );
  const read = 'Leer el mensaje desde la tercera cuenta';
  const history = await request(read, historyPath, 200, { token: invitee.token });
  expect(
    Array.isArray(history?.items) && history.items.some((item) =>
      item.messageId === message.id && item.senderId === owner.id && item.content === content),
    read,
    'el mensaje enviado no aparece en el historial',
  );

  const attachment = await checkAttachment(group.groupId, owner, initialMember);
  const leaveRequest = { token, method: 'DELETE' };
  await request('Impedir la salida del último administrador', ownerMemberPath, 409, leaveRequest);
  const promote = 'Promover a la tercera cuenta';
  await request(promote, `${membersPath}/${encodeURIComponent(invitee.id)}/admin`, 204, {
    token,
    method: 'PUT',
  });
  const afterPromotion = await request('Consultar roles después de la promoción', groupPath, 200, {
    token: invitee.token,
  });
  expectMember(afterPromotion?.members, invitee, 'ADMIN', promote);

  const remove = 'Expulsar a la segunda cuenta';
  await request(remove, `${membersPath}/${encodeURIComponent(initialMember.id)}`, 204, {
    token,
    method: 'DELETE',
  });
  const removedSession = { token: initialMember.token };
  await request('Denegar el detalle a la cuenta expulsada', groupPath, 404, removedSession);
  await request('Denegar el historial a la cuenta expulsada', historyPath, 404, removedSession);
  await request('Denegar descarga tras expulsión', `/attachments/${attachment.attachments[0].id}`, 404, removedSession);
  await expectGroupInList(initialMember, group.groupId, false);

  const leave = 'Salir del grupo después de promover a otro administrador';
  await request(leave, ownerMemberPath, 204, leaveRequest);
  await expectGroupInList(owner, group.groupId, false);
  const finalDetails = await request(
    'Consultar el grupo con la cuenta administradora restante',
    groupPath,
    200,
    { token: invitee.token },
  );
  expectMember(finalDetails?.members, invitee, 'ADMIN', leave);
  expect(finalDetails.members.length === 1, leave, 'solo debía quedar la tercera cuenta');

  console.log('Grupos OK. Tres cuentas verificaron creación, membresía, historial, promoción, expulsión y salida.');
}

async function check() {
  const health = await request('Salud de Spring Boot', '/actuator/health', 200);
  expect(health?.status === 'UP', 'Salud de Spring Boot', 'estado distinto de UP');

  const owner = await registerAndLogin('a');
  const initialMember = await registerAndLogin('b');
  if (realtime) {
    await checkRealtime(owner, initialMember);
    return;
  }
  const invitee = await registerAndLogin('c');
  await checkDirect(owner, initialMember);
  await checkGroup(owner, initialMember, invitee);
}

try {
  await check();
} catch (error) {
  console.error(`Falló ${realtime ? 'check:realtime' : 'check:api'}. ${error.message}`);
  process.exitCode = 1;
}
