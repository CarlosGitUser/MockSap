# feat: frontend-chat
brainstorm: none
status: in-progress

## Goal
Probar desde Angular el registro, el inicio y cierre de sesión, la búsqueda de un usuario y el envío de mensajes de texto a una conversación directa contra Spring Boot. Usar Tailwind CSS y aprovechar el modelo de conversaciones para incorporar grupos en una fase posterior.

## Touches
- frontend/package.json — dependencias de Tailwind y comando de verificación del entorno
- frontend/package-lock.json — resolución reproducible de dependencias
- frontend/.postcssrc.json (new) — plugin de Tailwind
- frontend/src/styles.css — importación de Tailwind y estilos globales
- frontend/src/app/app.ts — layout general sin el ancho fijo de autenticación
- frontend/src/app/app.routes.ts — ruta protegida de chat
- frontend/src/app/features/auth/auth-pages.ts — formularios, perfil y navegación al chat
- frontend/src/app/features/auth/auth-pages.spec.ts (new) — pruebas de formularios y navegación
- frontend/src/app/core/chat/chat-api.ts (new) — contratos HTTP de usuarios, conversaciones y mensajes
- frontend/src/app/core/chat/chat-api.spec.ts (new) — pruebas de rutas, cuerpos y respuestas
- frontend/src/app/features/chat/chat-page.ts (new) — listado, búsqueda, selección y envío
- frontend/src/app/features/chat/chat-page.spec.ts (new) — pruebas de interacción del chat
- frontend/scripts/check-api.mjs (new) — prueba local contra la API a través del proxy
- mocksap/src/main/java/com/learning/mocksap/user/UserController.java — corregir el prefijo HTTP de las rutas de usuario detectado por la prueba
- frontend/README.md — arranque local y guion de prueba en navegador

## Steps
- [x] 1. Verificar el contrato real vía proxy. Crear el comando `check:api` que, con ambos servidores locales en marcha, compruebe salud, registre dos usuarios de prueba con nombres únicos, inicie sesión, busque al destinatario, abra el chat directo dos veces y compare su ID, verifique el listado y compruebe que enviar texto devuelve 201 con el contenido esperado — done when: `npm.cmd --prefix frontend run check:api`
- [x] 2. Integrar Tailwind CSS 4 con PostCSS en el Angular existente. Añadir una utilidad al layout actual y confirmar que el CSS compilado la incluye — done when: `npm.cmd --prefix frontend run build && rg -q -F '.min-h-screen' frontend/dist -g '*.css'`
- [ ] 3. Estilizar el formulario existente de login y registro con Tailwind. Mantener el registro seguido de login, validar campos según los DTO y comprobar errores de credenciales y nombre duplicado, estado ocupado y restauración de sesión — done when: `npm.cmd --prefix frontend test -- --watch=false`
- [ ] 4. Implementar el cliente HTTP tipado para buscar por prefijo, listar conversaciones, abrir un directo y enviar texto. Probar el parámetro search, las respuestas 200 y 201 del directo, y los cuerpos username y content — done when: `npm.cmd --prefix frontend test -- --watch=false`
- [ ] 5. Habilitar el chat protegido en /chat como destino de la raíz y del login. Mostrar listado, búsqueda por usuario y selección de conversación, con estados de carga, vacío y error. Enlazar la página de cuenta desde el chat para acceder al perfil y al cierre de sesión. Probar acceso sin sesión, navegación con sesión restaurada y reutilización del chat por ID — done when: `npm.cmd --prefix frontend test -- --watch=false`
- [ ] 6. Añadir el compositor de texto. Desactivar envíos vacíos o simultáneos, mostrar la respuesta confirmada en la conversación correspondiente y conservar el borrador ante error. Probar éxito, fallo y cambio de conversación con un envío pendiente — done when: `npm.cmd --prefix frontend test -- --watch=false`
- [ ] 7. Documentar el recorrido local con dos cuentas desde el navegador. Incluir comandos de arranque, entrada al chat, envío confirmado, recarga para verificar la sesión y cierre de sesión con redirección — done when: `rg -q -F 'npm.cmd run check:api' frontend/README.md`
- [ ] 8. Full verification — done when: `npm.cmd --prefix frontend test -- --watch=false && npm.cmd --prefix frontend run build && npm.cmd --prefix frontend run check:api`

## Notes
- El primer paso detectó un HTTP 400 en la búsqueda. El controlador usaba el nombre del bean como si fuera el prefijo de sus rutas. La prueba verifica tanto el perfil autenticado como la búsqueda bajo /api/users.
- Ejecutar los checks desde la raíz en PowerShell 7. Para check:api, iniciar Spring Boot con el script existente de mocksap y Angular con npm.cmd start en frontend. El script debe usar localhost:4200, fallar con un diagnóstico por operación y crear datos de prueba locales con nombres únicos sin imprimir credenciales ni tokens.
- Reutilizar AuthService, authGuard, authInterceptor y el proxy. El cliente usa rutas /api relativas. Comprobar en el navegador la restauración y el cierre de sesión con la cookie actual.
- Contrato actual: GET /api/users?search=..., GET /api/conversations, POST /api/conversations/direct con {username}, POST /api/conversations/{id}/messages con {content}. ConversationDto incluye id y type. Para los directos abiertos desde la búsqueda, usar el nombre del destinatario seleccionado. Si el listado devuelto carece de nombre, usar una etiqueta con el ID de conversación. createdBy identifica al creador.
- El backend actual permite confirmar el envío. El panel muestra los mensajes confirmados durante la visita y explica que la consulta de historial está pendiente. Tras recargar, el listado vuelve a cargarse desde el servidor. La recepción por la otra cuenta, el historial y el tiempo real quedan para otra fase.
- Modelar DIRECT y GROUP según ConversationDto y seleccionar por ID. La fase de grupos incorporará su creación y membresías cuando el backend exponga esas operaciones.
- Configuración de Tailwind: [guía oficial para Angular](https://tailwindcss.com/docs/installation/framework-guides/angular).
- El paso 2 carga el tema y las utilidades de Tailwind sin Preflight para conservar los estilos actuales durante la migración.

## Review
reviewed: 2026-11-13
### Changed
- Especificar el destino de la raíz y el acceso a /account, ya que el formulario actual dirige al perfil y el guard también interviene al recargar.
- Mantener el contrato real como primera comprobación. El alcance de envío usa la respuesta del servidor porque el controlador de mensajes todavía carece de una ruta de historial.
### Unresolved
- Ninguna decisión pendiente para el alcance definido.
