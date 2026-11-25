# feat: frontend-groups
brainstorm: none
status: done

## Goal
Conectar la pantalla /chat de Angular con los endpoints existentes de grupos. Tres cuentas pueden crear y abrir un grupo, conversar con el historial REST existente y gestionar la membresía según su rol.

## Touches
- frontend/scripts/check-api.mjs — comprobación real de grupos a través del proxy de Angular.
- frontend/README.md — instrucciones para comprobar grupos con tres sesiones locales.
- frontend/src/app/core/chat/chat-api.ts — tipos y métodos HTTP de grupos.
- frontend/src/app/core/chat/chat-api.spec.ts — contrato HTTP de los cinco endpoints.
- frontend/src/app/features/chat/chat-page.ts — acceso al formulario y al panel, selección del grupo creado y limpieza al salir.
- frontend/src/app/features/chat/chat-page.spec.ts — integración de los controles con la lista, el historial y la navegación de /chat.
- frontend/src/app/features/chat/group-create.ts (new) — formulario de creación y selección de invitados.
- frontend/src/app/features/chat/group-create.spec.ts (new) — búsqueda, validación y respuesta de creación.
- frontend/src/app/features/chat/group-members.ts (new) — detalle, permisos y acciones de membresía.
- frontend/src/app/features/chat/group-members.spec.ts (new) — estados, permisos y resultado de las acciones de membresía.

## Steps
- [x] 1. Fijar el contrato vivo de grupos. Extender check:api conservando su escenario directo. Con tres cuentas únicas, crear un grupo de dos personas, comprobar listado y detalle, agregar a la tercera, enviar un mensaje y leerlo desde otra cuenta. Verificar el 409 de un alta duplicada y de la salida del último administrador. Promover a la tercera cuenta, expulsar a la segunda, comprobar la pérdida de acceso y completar la salida del creador. Documentar en el README cómo levantar ambos servidores y comprobar el flujo equivalente con tres perfiles de navegador. — done when: `npm.cmd --prefix frontend run check:api`
- [x] 2. Exponer los contratos de grupos en ChatApi. Probar método, ruta, cuerpo y respuesta de crear, consultar detalle, agregar, eliminar y promover con HttpTestingController. Usar los DTO de la API, tipar los dos 204 como void y conservar los métodos del chat directo. — done when: `npm.cmd --prefix frontend test -- --watch=false --include=src/app/core/chat/chat-api.spec.ts`
- [x] 3. Habilitar la creación desde la barra lateral de /chat. Reutilizar la búsqueda por prefijo para seleccionar uno o más invitados distintos de la cuenta actual, impedir duplicados y validar el nombre. Después del 201, actualizar el listado y seleccionar el grupo por groupId mediante el flujo de selección existente. Probar creación con dos invitados, un envío pendiente, error del servidor con el formulario intacto y recuperación si el listado falla después de crear. — done when: `npm.cmd --prefix frontend test -- --watch=false --include=src/app/features/chat/group-create.spec.ts --include=src/app/features/chat/chat-page.spec.ts`
- [x] 4. Mostrar los integrantes desde la cabecera de un grupo. Cargar el detalle al abrir el panel, mostrar nombres y roles, y resolver el rol de la sesión al comparar userId con el identificador de AuthService. Probar estados de carga y error, vistas ADMIN y MEMBER, acceso desde chat directo ausente y descarte de una respuesta tardía tras cambiar de grupo. — done when: `npm.cmd --prefix frontend test -- --watch=false --include=src/app/features/chat/group-members.spec.ts --include=src/app/features/chat/chat-page.spec.ts`
- [x] 5. Conectar el alta de integrantes para ADMIN. Reutilizar la búsqueda por prefijo, deshabilitar altas repetidas en curso y recargar el detalle tras el éxito. Probar el usuario agregado con su rol, el 409 sin duplicar la fila y el reintento de lectura si falla la recarga después de un alta confirmada. Comprobar que MEMBER carece de ese control. — done when: `npm.cmd --prefix frontend test -- --watch=false --include=src/app/features/chat/group-members.spec.ts`
- [x] 6. Conectar la expulsión de otro integrante para ADMIN. Confirmar la acción identificando al integrante, conservar la fila ante error y recargar el detalle tras el 204. Probar cancelación, éxito, permisos insuficientes y ausencia del control para MEMBER y para la propia fila. — done when: `npm.cmd --prefix frontend test -- --watch=false --include=src/app/features/chat/group-members.spec.ts`
- [x] 7. Conectar la promoción de un MEMBER para ADMIN. Actualizar los roles desde el detalle tras el 204. Probar que el integrante promovido aparece como ADMIN, que una petición rechazada conserva los roles visibles y que el control solo aparece para el actor y el destinatario autorizados. — done when: `npm.cmd --prefix frontend test -- --watch=false --include=src/app/features/chat/group-members.spec.ts`
- [x] 8. Conectar la salida voluntaria para ambos roles. Ante 204, retirar el grupo de la lista, limpiar su selección e historial si sigue activo y regresar el foco a la lista. Ante 409, conservar el grupo seleccionado y mostrar el mensaje del servidor. Probar ambos resultados, un cambio de conversación durante la salida y que una respuesta anterior del listado no vuelva a insertar el grupo. — done when: `npm.cmd --prefix frontend test -- --watch=false --include=src/app/features/chat/group-members.spec.ts --include=src/app/features/chat/chat-page.spec.ts`
- [x] 9. Full verification — done when: `npm.cmd --prefix frontend test -- --watch=false; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm.cmd --prefix frontend run build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm.cmd --prefix frontend run check:api`

## Notes
- Ejecutar los comandos desde la raíz en PowerShell. Para check:api, usar Docker Desktop, JDK 21 y los servidores locales de Spring y Angular indicados en el README. Las suites de Angular usan el entorno de pruebas local.
- Contrato de creación: POST /api/conversations/group recibe name y memberUsernames, con avatarUrl opcional. Devuelve 201 con groupId, name, avatarUrl y members. El nombre tiene un máximo de 64 caracteres y el servidor exige al menos un invitado distinto del creador. Ofrecer nombre e invitados en el formulario inicial. Conservar el avatar opcional en el contrato.
- Contrato de detalle: GET /api/conversations/{id} devuelve groupName, avatarUrl y members. Cada integrante incluye userId, username, displayName, avatarUrl, role y joinedAt. El alta recibe {username} y devuelve 200 con UserDto. El DELETE sobre /members/{userId} y el PUT sobre /members/{userId}/admin devuelven 204. Reutilizar las rutas relativas /api y el interceptor de autenticación.
- El detalle es la fuente de roles. Mostrar agregar, expulsar a otra persona y promover solo cuando el rol de la sesión sea ADMIN. Ofrecer Salir del grupo a ambos roles. Spring decide los permisos y la regla del último administrador. Mostrar los mensajes HTTP 400, 403, 404 y 409 que correspondan y volver a consultar el detalle cuando cambie el acceso. Si el detalle confirma pérdida de acceso, aplicar la misma limpieza de estado que en la salida voluntaria. Un 404 de una mutación puede referirse al integrante objetivo, por lo que la limpieza requiere confirmación del detalle.
- Asociar las operaciones y sus resultados al ID de origen. Si una mutación ya fue confirmada y falla la recarga, permitir reintentar la lectura sin repetir la mutación. Conservar el historial REST y los borradores al alternar entre conversaciones. Reutilizar el diseño, el teclado y el comportamiento de escritorio y móvil de /chat.
- Alcance de esta entrega: consumo de la API existente y comprobación con tres cuentas. La edición de nombre/avatar, los mensajes de sistema y la entrega en tiempo real quedan para fases posteriores.
- Línea base al redactar el plan: 50 pruebas de Angular pasaron y la compilación de producción terminó correctamente.
- El paso 1 pasó con Spring Boot, PostgreSQL y el proxy de Angular en localhost. También confirmó HTTP 403 al intentar un alta sin permisos, HTTP 404 de detalle e historial tras la expulsión y que el chat directo conserva su funcionamiento.
- El paso 9 pasó con 92 pruebas de Angular, la compilación de producción y check:api con tres cuentas a través del proxy real de Angular, Spring Boot y PostgreSQL.
- Si check:api no conecta aunque ambos servidores indiquen que están escuchando, comprobar /api/actuator/health a través del proxy desde el mismo entorno de ejecución. El proxy, el backend y la prueba necesitan acceso a la misma red local.

## Review
reviewed: 2026-11-25
### Changed
- El primer paso comprueba con el backend levantado los DTO y los permisos antes de que el cliente dependa de ellos. La revisión verificó los contratos documentados y las firmas de los DTO compilados.
- El plan reutiliza la ruta /chat, la autenticación y el historial existentes. Las pruebas del cliente y de la pantalla cubren las rutas afectadas. La comprobación por proxy valida el backend real y el README describe la verificación visual con tres sesiones.
- Se añadieron comprobaciones de los controles por rol, del reintento de una lectura tras una mutación confirmada y del listado que llega tarde tras salir. No se requieren dependencias, migraciones ni configuración adicional.
- Se revisaron localmente la estructura, las rutas y las opciones de prueba. pom.plan_check no puede abrir el plan porque Pom está indexando otro repositorio.
### Unresolved
- Ninguna decisión funcional pendiente.
