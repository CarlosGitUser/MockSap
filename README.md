# MockSap

**Español** · [English](README.en.md)

Mensajería en tiempo real con **Java 21, Spring Boot 4, Angular 21 y PostgreSQL 16**. Permite conversar en privado o en grupo, compartir archivos y retomar un chat después de perder la conexión.

[Ejecutar en local](#ejecutar-en-local) · [Decisiones técnicas](#decisiones-técnicas) · [Pruebas](#pruebas) · [API](#api)

![Chat de MockSap con presencia, mensajes sin leer y un PDF compartido](docs/chat.png)

*Captura de la interfaz Angular con datos ficticios.*

## Qué puedes probar

- **Conversaciones privadas.** Busca a alguien por su nombre de usuario. Abrir el mismo chat desde cualquiera de las dos cuentas recupera la conversación existente.
- **Grupos.** Crea un grupo, agrega integrantes, cambia su nombre y delega la administración. El último administrador debe designar a otro antes de salir.
- **Mensajes y archivos.** Envía texto o un archivo de hasta 50 MB con descripción opcional. Para descargarlo hay que seguir perteneciendo a la conversación.
- **Presencia y lectura.** La lista muestra la última actividad y los mensajes pendientes por usuario. Si tienes dos pestañas de chat abiertas, cerrar una mantiene tu estado en línea.

## Ejecutar en local

Necesitas un **JDK 21**, **Node.js 24** con npm y **Docker** con Compose v2. El repositorio incluye Maven Wrapper. Deja libres los puertos `4200`, `8080` y `5433`.

```bash
git clone https://github.com/CarlosGitUser/MockSap.git
cd MockSap
node setup.mjs
```

El [script de configuración](setup.mjs) crea `mocksap/.env` con una contraseña para PostgreSQL y una clave JWT aleatoria. Si el archivo ya existe, lo conserva. Mantén el mismo archivo mientras reutilices el volumen de la base de datos.

**Terminal 1 · Backend y PostgreSQL**

En Windows con PowerShell, desde la raíz del repositorio

```powershell
.\mocksap\start-dev.ps1
```

En Linux o macOS, desde la raíz del repositorio

```bash
cd mocksap
docker compose up -d --wait db
./mvnw spring-boot:run
```

Espera a que [el estado de la API](http://localhost:8080/api/actuator/health) indique `UP`.

**Terminal 2 · Angular**

```bash
cd frontend
npm ci
npm start
```

Abre [localhost:4200](http://localhost:4200). El servidor de Angular redirige las peticiones HTTP y WebSocket a Spring Boot. En PowerShell puedes usar `npm.cmd` si la política de ejecución bloquea `npm.ps1`.

### Recorrido de demostración

1. Registra dos cuentas en perfiles de navegador separados. Una ventana normal y otra privada funcionan para esta prueba.
2. Busca la segunda cuenta desde la primera y envía un mensaje y un archivo. Observa el contador en la otra ventana antes de abrir la conversación.
3. Abre el chat, descarga un adjunto y recarga la página. Comprueba que se conservan la sesión, el archivo y el estado de lectura.
4. Cierra la última pestaña de chat de una cuenta. En la otra verás la hora de la última conexión.

Para detener la aplicación pulsa `Ctrl+C` en ambas terminales y ejecuta `docker compose stop db` desde `mocksap/`. PostgreSQL conserva el historial en su volumen. Los archivos se guardan por separado en `mocksap/data/attachments/`. Si vienes de una instalación anterior, define `ATTACHMENT_PATH` en `mocksap/.env` con la ruta de tus archivos existentes.

## Decisiones técnicas

```mermaid
flowchart LR
  UI[Angular · Signals] -->|REST · JSON y multipart| API[Spring Boot]
  API -->|JPA| DB[(PostgreSQL)]
  API -->|FileStorage| Files[(Disco local)]
  API -->|Mensaje confirmado| Broker[Broker STOMP]
  Broker -->|Colas privadas| UI
```

### ¿Qué sucede si se pierde la conexión?

El cliente envía mensajes por HTTP. Spring guarda cada mensaje y, después de confirmar la transacción, lo publica en la cola privada de cada integrante. Al reconectar, Angular consulta el historial desde el último mensaje conocido y combina las respuestas por ID. Así evita duplicados cuando coinciden la respuesta HTTP, el evento STOMP y el historial.

[Publicación tras el commit](mocksap/src/main/java/com/learning/mocksap/message/MessageRealTimePublisher.java) · [Recuperación del historial](frontend/src/app/features/chat/chat-page.ts) · [Orden de mensajes](frontend/src/app/features/chat/message-order.ts)

### ¿Cómo se mantienen los contadores?

Una consulta de PostgreSQL obtiene la vista previa y el total pendiente por conversación. Cada miembro tiene su propio marcador. El historial y la lectura usan el mismo orden por fecha e ID para resolver empates. El marcador solo avanza, incluso si una petición antigua llega tarde.

[Consulta de resúmenes](mocksap/src/main/java/com/learning/mocksap/conversation/repository/ConversationRepository.java) · [Actualización del marcador](mocksap/src/main/java/com/learning/mocksap/message/MessageRepository.java)

### ¿Quién puede ver los datos?

- El cliente conserva el JWT de acceso en memoria. El servidor rota el token de renovación en una cookie `HttpOnly` y revoca su familia si detecta reutilización. [Gestión de sesiones](mocksap/src/main/java/com/learning/mocksap/auth/AuthService.java)
- Spring valida el JWT al conectar por STOMP. Solo se permiten suscripciones a las colas privadas de mensajes y presencia. El estado de conexión se comparte entre usuarios con chats en común. [Autorización STOMP](mocksap/src/main/java/com/learning/mocksap/auth/JwtStompInterceptor.java) · [Presencia](mocksap/src/main/java/com/learning/mocksap/presence/PresenceService.java)
- Los archivos se almacenan con claves UUID. La descarga comprueba la membresía y fuerza `Content-Disposition: attachment`. Si la transacción se revierte, el servicio elimina el archivo. [Servicio de adjuntos](mocksap/src/main/java/com/learning/mocksap/attachment/AttachmentService.java)

## Pruebas

Desde la raíz, con Docker activo y las dependencias de Angular instaladas

```bash
cd frontend
npm test -- --watch=false
npm run build
cd ../mocksap
./mvnw -B -ntp -Dsmoke=true test
```

En Windows sustituye la última línea por `.\mvnw.cmd -B -ntp "-Dsmoke=true" test` con `JAVA_HOME` apuntando al JDK 21.

| Capa | Qué se comprueba |
| --- | --- |
| [Spring Boot y PostgreSQL](mocksap/src/test/java/com/learning/mocksap) | Testcontainers levanta bases temporales para validar consultas, permisos, sesiones y persistencia. |
| [WebSocket](mocksap/src/test/java/com/learning/mocksap/PresenceTests.java) | Conexiones reales prueban la primera conexión, el cierre de la última pestaña y el aislamiento entre usuarios. |
| [Angular](frontend/src/app/features/chat/chat-page.spec.ts) | Vitest cubre interacción, borradores, reconexión, lectura y entrega de mensajes fuera de orden. |
| [Cliente HTTP y STOMP](frontend/scripts/check-api.mjs) | Con `-Dsmoke=true`, Node se conecta al servidor de prueba, compara los bytes de un adjunto y comprueba que una cuenta expulsada pierde acceso. |

El [flujo de GitHub Actions](.github/workflows/ci.yml) ejecuta estas comprobaciones en cada push y pull request. Para probar manualmente el proxy de Angular con ambos servidores en marcha, consulta la [guía del frontend](frontend/README.md).

## API

Las rutas REST usan el prefijo `/api`. Las operaciones de chat requieren `Authorization: Bearer <token>`.

| Operación | Ruta |
| --- | --- |
| Consultar conversaciones, última actividad y no leídos | `GET /conversations` |
| Abrir un chat directo o crear un grupo | `POST /conversations/direct` · `POST /conversations/group` |
| Leer una página anterior | `GET /conversations/{id}/messages?before={messageId}&limit=30` |
| Enviar texto o marcar lectura | `POST /conversations/{id}/messages` · `POST /conversations/{id}/read` |
| Subir un archivo y descargarlo | `POST /conversations/{id}/attachments` · `GET /attachments/{id}` |
| Obtener la presencia inicial | `GET /presence` |

El cliente conecta a `/api/ws` y se suscribe a `/user/queue/messages` y `/user/queue/presence`. El [cliente Angular](frontend/src/app/core/chat/chat-api.ts) contiene los tipos y las demás operaciones de chat.

## Alcance

Esta versión está pensada para una instancia de backend. El broker y las sesiones activas viven en memoria. Una segunda instancia requeriría coordinar la presencia y la entrega de eventos. El esquema local se actualiza con Hibernate. Para desplegar con datos persistentes convendría incorporar migraciones versionadas y copias de seguridad tanto del volumen como de los adjuntos.

[Entorno de desarrollo en Windows](mocksap/DESARROLLO.md) · [Pruebas manuales de grupos y reconexión](frontend/README.md)
