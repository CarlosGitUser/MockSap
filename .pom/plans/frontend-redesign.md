# feat: frontend-redesign
brainstorm: .pom/brainstorms/frontend-redesign.md
status: done

## Goal

Dar a MockSap una identidad índigo y lavanda adecuada para portafolio. Hacer que encontrar a alguien, abrir una conversación y enviar un mensaje resulte natural tanto en escritorio como en móvil.

## Touches

- frontend/src/styles.css — paleta semántica, tipografía y estilos compartidos de controles
- frontend/src/app/app.ts — contenedor de rutas y marca MockSap
- frontend/src/index.html — ajustar la ventana de diseño al abrir el teclado virtual en navegadores compatibles
- frontend/src/app/features/chat/chat-page.ts — lista, navegación adaptable, historial y editor
- frontend/src/app/features/chat/chat-page.spec.ts — navegación de panel y presentación de autoría
- frontend/src/app/core/auth/auth.ts — identificador de sesión derivado del token para uso visual
- frontend/src/app/core/auth/auth.spec.ts — identidad recuperada con restauración de sesión y caso inválido
- frontend/src/app/features/auth/auth-pages.ts — aplicación del tema en acceso, registro y cuenta
- frontend/src/app/features/auth/auth-pages.spec.ts — estados de consulta y reintento del perfil
- frontend/src/app/shared/avatar-initials.ts — iniciales compartidas entre el chat y la cuenta

## Steps

- [x] 1. Confirmar la línea base de pruebas y compilación — done when: `npm.cmd --prefix frontend test -- --watch=false; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm.cmd --prefix frontend run build`
- [x] 2. Definir el tema en `styles.css` con variables semánticas y controles compartidos para acciones primarias, secundarias y foco — done when: `npm.cmd --prefix frontend run build`
- [x] 3. Ajustar el contenedor en `app.ts` para que `/chat` tenga dos paneles en escritorio, una vista a la vez en móvil y regreso visible a la lista. Mantener las rutas de acceso y cuenta centradas en sus propias plantillas. Dar al estado sin chat el motivo de ondas. Verificar apertura desde lista y búsqueda, retorno con foco y conservación de borradores — done when: `npm.cmd --prefix frontend test -- --watch=false --include=src/app/features/chat/chat-page.spec.ts`
- [x] 4. Rediseñar la lista lateral con avatares de iniciales decorativos, selección visible y la búsqueda de usuarios claramente identificada. Conservar los estados de carga, error, reintento y ausencia de resultados — done when: `npm.cmd --prefix frontend test -- --watch=false --include=src/app/features/chat/chat-page.spec.ts`
- [x] 5. Exponer el identificador visual del usuario en `AuthService` a partir del `sub` UUID del access token. Cubrir inicio, restauración, cierre y un token inválido — done when: `npm.cmd --prefix frontend test -- --watch=false --include=src/app/core/auth/auth.spec.ts`
- [x] 6. Rediseñar la cabecera y las burbujas del chat activo. Identificar mensajes propios, recibidos, de sistema y de autoría desconocida. Cubrir con la suite la presentación de los cuatro casos y la hora del mensaje — done when: `npm.cmd --prefix frontend test -- --watch=false --include=src/app/features/chat/chat-page.spec.ts`
- [x] 7. Dar al historial un área desplazable con el editor siempre accesible dentro del panel. Conservar la posición de lectura al cargar una página anterior del mismo chat. Mantener envío, borrador, carga de historial y reintentos — done when: `npm.cmd --prefix frontend test -- --watch=false --include=src/app/features/chat/chat-page.spec.ts`
- [x] 8. Extender la identidad visual a `/login` y `/account` con los mismos campos, acciones y estilos de estado. Verificar validación de formularios, registro y acceso a la cuenta con las suites existentes — done when: `npm.cmd --prefix frontend test -- --watch=false --include=src/app/features/auth/auth-pages.spec.ts --include=src/app/features/chat/chat-page.spec.ts`
- [x] 9. Full verification — done when: `npm.cmd --prefix frontend test -- --watch=false; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm.cmd --prefix frontend run build`

## Notes

- Propuesta de variables en un solo lugar. Fondo `#F5F4FB`, superficie `#FFFFFF`, texto `#17172E`, texto secundario `#53536C`, acción y foco `#5145CD`, acción al pasar el puntero `#4235B1`, burbuja propia `#EAE6FF` y error `#A12645`. Blanco sobre índigo da 6.81:1. Usar tipografía de sistema con tres niveles claros de jerarquía y espaciado en múltiplos de 4 px. Mantener Angular y Tailwind.
- Conservar las rutas y los eventos de búsqueda, selección, paginación y envío. Derivar la vista móvil de la selección actual; al volver, limpiar la selección visual y devolver el foco al elemento de origen o al encabezado de Chats si ya no está. Conservar historial y borradores por conversación. Probar que reabrir la misma conversación reutiliza páginas cargadas y que una respuesta tardía no desplaza al usuario a otro panel.
- El backend ya emite el ID como `sub` en `JwtService.java`. Leerlo solo para decidir cómo se presenta el mensaje. Con un `sub` ausente o ilegible, usar una burbuja neutral. Con `senderId` nulo, mostrar un mensaje de sistema. Mostrar la hora con `createdAt` y formato local. Usar la etiqueta existente de la conversación e iniciales como alternativa visual. La lista de conversaciones carece de vista previa, presencia y conteo de mensajes pendientes en su contrato actual.
- El build comprueba la integración del tema. Las pruebas de DOM comprueban interacción y estados. Validar los estilos, el contraste, la posición de lectura y la adaptación al ancho en navegador antes de cerrar el paso 9. Revisar 360, 768 y 1440 px, además de 320 px como prueba de desbordamiento. Usar dos cuentas locales y comprobar búsqueda, apertura, retorno, escritura con teclado móvil, mensajes largos, historial de varias páginas, reintento de envío y cierre de sesión. Confirmar que el editor sigue accesible y que los paneles desplazan su contenido sin scroll horizontal. Recorrer los controles con Tab, Enter y barra espaciadora según corresponda. Guardar una captura de escritorio y una móvil con datos ficticios para comparar el resultado.
- Usar áreas táctiles de al menos 44 px para las acciones principales y foco visible en todos los controles. Marcar la conversación activa con contraste y una señal adicional al color. Conservar las etiquetas de formulario y los roles accesibles para carga y error. Ante un cambio de estructura, actualizar las pruebas que buscan el historial por posición o comparan todo el texto de la burbuja para que sigan verificando el mensaje, el cursor y sus acciones.
- Una vez aplicado el plan, los colores quedan centralizados en `styles.css` y el ritmo del chat se ajusta en `chat-page.ts`, lo que deja un punto de entrada claro para retoques.

## Review
reviewed: 2026-11-19
### Changed
- Separé el desplazamiento del historial de la presentación de burbujas para que se puedan verificar por separado.
- Comprobé el contrato del remitente en el JWT y en los DTO del frontend. La identificación visual deriva del token vigente y contempla los tokens opacos usados en las pruebas existentes.
- Revisé localmente la estructura del plan y los puntos de integración. El comprobador de Pom busca el archivo en otro repositorio.
- Confirmé la línea base con 33 pruebas y un build de producción satisfactorio.

### Unresolved
- Ninguna.

## Verification

- Los pasos 1 y 2 pasaron las 33 pruebas de frontend y el build de producción. El paso 2 aplicó las variables también a los colores de las plantillas existentes, para que la paleta sea visible desde esta etapa.
- En Brave, la pantalla de acceso mostró el fondo y el botón de la nueva paleta. Verifiqué los 44 px de altura del botón, el foco visible con Tab y el estilo del campo inválido.
- El paso 3 pasó las 22 pruebas de chat y el build de producción. En Brave con datos ficticios, comprobé ambos paneles a 768 y 1440 px y una vista a la vez a 320 y 360 px. Verifiqué la reapertura con el borrador intacto y el retorno del foco al resultado de búsqueda.
- El paso 4 pasó las 23 pruebas de chat y el build de producción. En Brave con datos ficticios, verifiqué las iniciales con acentos, la selección activa, el reintento de la lista y los estados de carga, error y búsqueda vacía. A 320 px, los nombres largos se truncaron sin desbordamiento horizontal.
- El paso 5 pasó las 11 pruebas de autenticación y el build de producción. `AuthService.currentUserId` sigue al access token vigente y devuelve `null` cuando el token falta, su contenido es ilegible o el `sub` carece de un UUID válido.
- El paso 6 pasó las 25 pruebas de chat y el build de producción. En Brave con datos ficticios, comprobé los cuatro tipos de burbuja, la conversión de la hora UTC a la hora local en formato de 24 horas y el ajuste de texto largo a un ancho de ventana de 320 px.
- El paso 7 pasó las 26 pruebas de chat y el build de producción. En Brave, cargué tres páginas ficticias de 30, 30 y 12 mensajes. La posición del mensaje de referencia varió menos de un píxel al cargar páginas anteriores, incluso al desaparecer el botón de paginación. El editor quedó visible a 1440 × 900 y 320 × 420 px. El envío desde el final mostró el mensaje confirmado y limpió el borrador.
- El paso 8 pasó las 32 pruebas específicas y el build de producción. En Brave con datos ficticios comprobé campos obligatorios, credenciales rechazadas, validación y usuario duplicado en registro, inicio automático tras registrarse, consulta y reintento de perfil, vínculo de vuelta a chats, error y reintento al cerrar sesión y redirección al acceso desde la cuenta protegida. Las tarjetas se ajustaron a 320 y 1440 px.
- El paso 9 pasó las 50 pruebas del frontend y el build de producción. La revisión de la rama contrastó los cambios con los flujos, contratos y pruebas del plan.
- En Brave probé dos cuentas ficticias con Spring Boot y PostgreSQL en un entorno temporal. A 1440 y 768 px se mostraron los dos paneles. A 360 y 320 px comprobé la navegación de un panel, la devolución de foco y la recuperación del borrador. La ventana móvil simulada de 320 × 420 px mantuvo el editor accesible. Verifiqué Tab, Enter y Espacio durante el acceso, la búsqueda y la apertura de chat.
- Con 72 mensajes iniciales, un error temporal de envío conservó el borrador. El reintento añadió un mensaje que persistió tras recargar y se mostró como propio para la primera cuenta y recibido para la segunda. El historial llegó a 73 mensajes en tres páginas. La posición de lectura varió 0.05 y 0.30 px al cargar páginas anteriores. También comprobé el ajuste de texto largo, el cierre de sesión y la continuidad de la segunda sesión.
- Verifiqué los contrastes del texto y de los controles con los colores del build. Guardé `mocksap-escritorio.jpg` (1440 × 900) y `mocksap-movil.jpg` (360 × 800) con datos ficticios.
