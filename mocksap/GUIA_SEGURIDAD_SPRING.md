# Guía de filtros y seguridad para desarrollar Mocksap

Esta guía explica la seguridad a partir del código de este backend. La meta es que puedas seguir una petición, entender qué aporta cada clase y desarrollar las operaciones pendientes con criterios claros.

El proyecto utiliza **Java 21, Spring Boot 4.1.2 y JJWT 0.12.5**, según `pom.xml`. Algunos ejemplos de [SPEC.md](SPEC.md) proponen Spring Boot 3 y URLs con `/api`; el código actual configura `/api/v1`. Al consultar tutoriales, comprueba la versión y utiliza imports `jakarta.servlet`, no los antiguos `javax.servlet`.

Los bloques identificados como **propuesta**, **fragmento** o **pseudocódigo** explican desarrollos futuros: no significan que esas clases o endpoints ya existan. Esta guía documenta el proyecto; no implementa las funcionalidades pendientes. Para el fallo de inicio corregido, consulta [DIAGNOSTICO_BACKEND.md](DIAGNOSTICO_BACKEND.md).

## Ruta de lectura

1. Empieza por los conceptos y los filtros: secciones 1 a 6.
2. Continúa con tokens, contraseñas y sesiones: secciones 7 a 9.
3. Estudia la comunicación con Angular y los permisos: secciones 10 y 11.
4. Aplica las mismas reglas a WebSocket, archivos y datos: secciones 12 a 14.
5. Usa las secciones 15 a 19 para depurar, probar y desarrollar por etapas.

## 1. Punto de partida: qué existe y qué falta

Los enlaces de esta tabla apuntan al código que conviene leer junto con la explicación.

| Archivo | Responsabilidad actual | Trabajo pendiente relacionado |
| --- | --- | --- |
| [SecurityConfig](src/main/java/com/learning/mocksap/config/SecurityConfig.java) | Crea el `PasswordEncoder`, configura las rutas y registra el filtro JWT | CORS y estrategia CSRF para futuras cookies |
| [JwtAuthFilter](src/main/java/com/learning/mocksap/auth/JwtAuthFilter.java) | Lee el Bearer, valida el token y establece la identidad | Ajustes si evolucionan el principal o los mecanismos de autenticación |
| [JwtService](src/main/java/com/learning/mocksap/auth/JwtService.java) | Genera access tokens de 15 minutos y verifica tokens firmados | Decidir contrato de algoritmo, emisor, audiencia y claims obligatorios |
| [UserController](src/main/java/com/learning/mocksap/user/UserController.java) | Expone `POST /api/v1/auth/register` | Mantener un contrato consistente de autenticación |
| [UserService](src/main/java/com/learning/mocksap/user/UserService.java) | Registra usuarios y codifica contraseñas | Política de nombres, contraseñas y concurrencia en el registro |
| [UserRepository](src/main/java/com/learning/mocksap/user/UserRepository.java) | Persiste usuarios y consulta si un nombre existe | Búsqueda por nombre para el login |
| [AuthController](src/main/java/com/learning/mocksap/auth/AuthController.java) y [AuthService](src/main/java/com/learning/mocksap/auth/AuthService.java) | Son estructuras iniciales | Login, refresh y logout |
| [RefreshTokenEntity](src/main/java/com/learning/mocksap/auth/RefreshTokenEntity.java) | Modela propietario, hash, familia, vencimiento y revocación | Integrarla al flujo de sesiones |
| [RefreshTokenRepository](src/main/java/com/learning/mocksap/auth/RefreshTokenRepository.java) | Es una interfaz vacía | Extender Spring Data JPA y agregar consultas y bloqueo |
| Paquetes `conversation`, `message` y `attachment` | Contienen bases para desarrollar el chat | Entidades, permisos por recurso y operaciones |
| [MocksapApplicationTests](src/test/java/com/learning/mocksap/MocksapApplicationTests.java) | Prueba contexto, JWT, registro y persistencia con PostgreSQL | Flujos de login, refresh, permisos, WebSocket y archivos |

Una clase con `@RestController` y `@RequestMapping` no crea por sí sola una operación. Hace falta un método con `@GetMapping`, `@PostMapping` u otra anotación equivalente. Del mismo modo, tener un método que genera JWT no crea un login.

## 2. Conceptos que debes distinguir

| Concepto | Significado | Ejemplo en Mocksap |
| --- | --- | --- |
| Identidad | Quién es el usuario | Su UUID |
| Credencial | Evidencia que presenta para identificarse | Contraseña en login o access token en una petición |
| Autenticación | Verificar esa evidencia | Comprobar la firma y el vencimiento del JWT |
| Autorización | Decidir qué puede hacer esa identidad | Verificar que pertenece a la conversación solicitada |
| Principal | Representación del usuario autenticado dentro de Spring | Actualmente, el `String` de `claims.getSubject()` |
| Authority | Permiso reconocido por Spring Security | Un futuro permiso global como `ROLE_SUPPORT` |
| Sesión HTTP | Estado de autenticación conservado entre peticiones mediante el servidor y una cookie | No es el mecanismo elegido para esta API |
| Sesión de dispositivo | Registro de una sesión renovable mediante refresh token | Es lo que modelará `RefreshTokenEntity` |
| Bearer | Credencial que da acceso por el hecho de poseerla | Quien roba el token puede usarlo mientras sea aceptado |

Piensa en tres usuarios: Ana y Bruno participan en una conversación; Carla no. Los tres pueden tener JWT válidos. Carla está autenticada, pero debe recibir una denegación al intentar leer ese chat. La validación del JWT resuelve la identidad; la membresía resuelve el permiso.

También conviene separar tres operaciones sobre datos:

- **Codificar** cambia la representación. Base64 permite representar bytes como texto y es reversible.
- **Aplicar un hash** produce un resumen. BCrypt se utiliza para contraseñas; un hash rápido puede servir para un token aleatorio de alta entropía.
- **Cifrar** protege la confidencialidad mediante una clave y permite recuperar el contenido con la clave correspondiente.

El JWT firmado de este proyecto no cifra su payload. No incluyas contraseñas, secretos ni contenidos privados de conversaciones dentro del token.

## 3. Beans, anotaciones e inyección de dependencias

Un **bean** es un objeto administrado por Spring. `JwtService` tiene `@Service`: Spring lo descubre, resuelve su constructor y conserva la instancia para inyectarla donde se necesite.

En `SecurityConfig` se ve este patrón:

```java
public SecurityConfig(JwtService jwtService) {
    this.jwtService = jwtService;
}
```

El constructor declara que la configuración necesita un servicio JWT. No necesitas buscarlo en una variable global ni crear otra instancia con una clave diferente. Con un único constructor, Spring puede usarlo sin `@Autowired`.

| Anotación o tipo | Cómo aparece en el proyecto | Qué debes recordar |
| --- | --- | --- |
| `@Configuration` | `SecurityConfig` | Declara configuración de beans |
| `@Bean` | Métodos `passwordEncoder` y `securityFilterChain` | El objeto retornado queda administrado por Spring |
| `@Service` | `JwtService`, `UserService` y servicios del chat | Identifica una clase de servicios; no implementa sus reglas automáticamente |
| `@Value` | Constructor de `JwtService` | Obtiene `jwt.secret` de la configuración |
| `@RestController` | Controladores | Expone respuestas HTTP mediante sus métodos mapeados |
| `@Valid` | Cuerpo del registro | Activa la validación de ese argumento del controlador |
| `@Transactional` | Registro de usuario | Define una unidad de trabajo de base de datos |
| `@Entity` | Usuario y refresh token | Declara un objeto persistente; no lo convierte en un DTO seguro para responder |

`JwtAuthFilter` se crea actualmente con `new JwtAuthFilter(jwtService)` dentro de la configuración. Esto funciona porque recibe explícitamente el servicio administrado por Spring y se registra en la cadena de seguridad. No necesita `@Component` para ejecutarse de esa manera.

## 4. Filtros HTTP

### 4.1. Qué hace un filtro

Un filtro puede inspeccionar una petición antes del controlador, modificar su procesamiento o terminarla con una respuesta. Después de que se ejecuta el resto de la cadena, también puede realizar trabajo al regresar, por ejemplo medir una duración.

```text
Petición → Filtro A → Filtro B → Controlador
Respuesta ← Filtro A ← Filtro B ← Controlador
```

El punto de continuación es:

```java
chain.doFilter(request, response);
```

Si no llamas a ese método, la petición no llega a los componentes siguientes. Si ya escribiste una respuesta de rechazo, termina con `return`; continuar después podría ejecutar el controlador igualmente. Esta relación entre orden y continuación está descrita en la [arquitectura de Spring Security](https://docs.spring.io/spring-security/reference/servlet/architecture.html).

Un filtro de autenticación debe determinar quién hace la petición. Las consultas de membresía y las reglas para enviar mensajes pertenecen a los servicios que conocen esos recursos. Meter todas esas reglas en el filtro hace difícil reutilizarlas y probarlas.

### 4.2. La cadena de Spring Security

El recorrido general es:

```mermaid
flowchart TD
    A[Cliente] --> B[Tomcat y filtros Servlet]
    B --> C[DelegatingFilterProxy]
    C --> D[FilterChainProxy]
    D --> E[SecurityFilterChain seleccionada]
    E --> F[Filtros de seguridad y JwtAuthFilter]
    F --> G[Autorización HTTP]
    G --> H[DispatcherServlet]
    H --> I[Controlador]
    I --> J[Servicio: permisos del recurso y caso de uso]
    J --> K[Repositorio]
```

`DelegatingFilterProxy` conecta el contenedor Servlet con Spring. `FilterChainProxy` selecciona la primera `SecurityFilterChain` que coincide con la petición. Dentro de esa cadena se ejecutan los filtros en su orden configurado. Actualmente tienes una cadena; no necesitas agregar más para terminar el login.

### 4.3. `OncePerRequestFilter`

Tu filtro extiende `OncePerRequestFilter` y sobrescribe `doFilterInternal`. La clase base usa una marca en la petición para evitar repetir innecesariamente el procesamiento del filtro durante el despacho correspondiente.

No significa «una vez por usuario» ni «una vez durante toda la vida del token». Cada nueva petición HTTP debe validarse. Los despachos asíncronos y de error tienen reglas específicas mediante `shouldNotFilterAsyncDispatch()` y `shouldNotFilterErrorDispatch()`; no asumas que todo procesamiento ocurre siempre en un único hilo. Consulta su [Javadoc](https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/web/filter/OncePerRequestFilter.html).

### 4.4. Registro duplicado

Si conviertes el filtro en bean mediante `@Component` o `@Bean`, Spring Boot puede registrarlo también como filtro del contenedor Servlet. Si además lo agregas con `addFilterBefore`, podrías tener registros en dos cadenas y un orden inesperado.

Conserva una estrategia explícita. La actual lo registra dentro de Spring Security. Si en el futuro necesitas un bean de filtro, revisa y deshabilita su registro Servlet automático mediante `FilterRegistrationBean#setEnabled(false)` cuando corresponda. El problema no se resuelve agregando más anotaciones.

## 5. Tu `JwtAuthFilter`, paso a paso

### 5.1. Extraer la credencial

```java
String header = req.getHeader("Authorization");
if (header != null && header.regionMatches(true, 0, "Bearer ", 0, 7)) {
    String token = header.substring(7).trim();
    // Continúa la validación.
}
```

`regionMatches(true, ...)` compara el esquema sin distinguir mayúsculas. `substring(7)` retira `Bearer ` y `trim()` elimina espacios externos. Leer la cabecera todavía no prueba la identidad.

Si no hay Bearer, el filtro continúa sin autenticar. Eso permite usar una ruta pública sin token. Si el cliente envía un Bearer inválido, el comportamiento actual es rechazarlo incluso si la ruta es pública: `permitAll()` no impide que los filtros anteriores inspeccionen la petición.

### 5.2. Verificar mediante el servicio

```java
var claims = jwtService.parse(token);
```

Esta llamada verifica el token con la clave del servidor y obtiene sus claims. El servicio exige un `sub` no vacío. No reemplaces esta llamada por una simple decodificación del payload: un JSON legible no demuestra que el servidor lo haya firmado.

### 5.3. Construir la identidad reconocida por Spring

```java
var auth = new UsernamePasswordAuthenticationToken(
        claims.getSubject(), null, List.of());
SecurityContextHolder.getContext().setAuthentication(auth);
```

Los tres argumentos representan:

| Argumento actual | Significado |
| --- | --- |
| `claims.getSubject()` | Principal: el identificador de usuario como `String` |
| `null` | Credenciales: ya no necesitas conservar una contraseña |
| `List.of()` | Authorities: actualmente no se asignan roles o permisos globales |

El constructor de tres argumentos representa una autenticación confiable. Debe utilizarse después de validar la credencial. El de dos argumentos representa una solicitud todavía no autenticada. La clase no valida un JWT por sí sola, aunque su nombre contenga `UsernamePassword`. La API también ofrece fábricas como `authenticated(...)` y `unauthenticated(...)`; consulta el [contrato de la clase](https://docs.spring.io/spring-security/reference/api/java/org/springframework/security/authentication/UsernamePasswordAuthenticationToken.html).

Con `List.of()` puedes satisfacer `.authenticated()`, pero no un futuro `.hasRole("ADMIN")`. Más adelante debes decidir cómo obtener authorities confiables; no las tomes directamente de un campo libre enviado por el cliente.

`SecurityContextHolder` permite que el resto del procesamiento acceda a `Authentication`. Por defecto utiliza almacenamiento asociado al hilo. No guardes al usuario actual en un atributo mutable de un servicio singleton: dos peticiones podrían sobrescribirlo. Para tareas asíncronas hay que propagar el contexto de forma explícita o pasar la identidad necesaria. La [arquitectura de autenticación](https://docs.spring.io/spring-security/reference/servlet/authentication/architecture.html) describe estas piezas.

### 5.4. Rechazar un token inválido

```java
catch (JwtException | IllegalArgumentException invalidToken) {
    SecurityContextHolder.clearContext();
    res.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
    res.setHeader("WWW-Authenticate", "Bearer error=\"invalid_token\"");
    return;
}
```

`JwtException` debe venir de `io.jsonwebtoken`, porque `JwtService` usa JJWT. La excepción con igual nombre de Spring OAuth2 no pertenece a la misma jerarquía. `IllegalArgumentException` cubre, entre otros casos, una entrada vacía.

No captures todas las excepciones del sistema para convertirlas en `401`: una caída de PostgreSQL o un error de programación tienen otra causa. Tampoco coloques `chain.doFilter` dentro de un `try` que clasifique cualquier error posterior como token inválido.

Un `@RestControllerAdvice` atiende errores del procesamiento MVC, pero no es un manejador universal para errores que suceden antes de llegar a MVC. Este filtro responde directamente. `ExceptionTranslationFilter` traduce ciertas excepciones de seguridad de los elementos que están después de él; no captura automáticamente cualquier excepción de un filtro ubicado antes.

### 5.5. Continuar la petición

Tras una validación satisfactoria, o cuando no se presentó Bearer, se llama a `chain.doFilter`. Establecer `Authentication` no envía una respuesta ni ejecuta el controlador por sí solo.

| Situación | Acción del filtro | Resultado posterior |
| --- | --- | --- |
| Sin token y ruta pública | Continúa sin autenticar | Puede ejecutar el controlador |
| Sin token y ruta protegida | Continúa sin autenticar | La autorización responde `401` |
| Token válido | Establece el principal y continúa | Se evalúan autorización y reglas del recurso |
| Bearer vacío, vencido o con firma incorrecta | Responde y termina | `401`; no llega al controlador |
| Token válido sin membresía del chat | Autentica y continúa | El servicio debe denegar el acceso |

## 6. Leer `SecurityConfig` con intención

### Reglas por ruta

La configuración actual permite `/auth/**` y `GET /actuator/health`; exige autenticación para el resto. Las reglas se revisan en orden, así que las específicas deben aparecer antes de `.anyRequest()`.

Los matchers no incluyen el context path: `/auth/register` es el matcher correspondiente a la URL externa `/api/v1/auth/register`. Una cookie, en cambio, debe usar un `Path` que coincida con la URL que recibe el navegador, incluido `/api/v1` cuando corresponda.

`permitAll()` permite acceso a esa ruta sin identidad, pero no implementa el endpoint ni omite CSRF. La configuración actual también permite despachos de tipo `ERROR` para conservar el estado de las respuestas de error.

### Ubicación del filtro

```java
.addFilterBefore(new JwtAuthFilter(jwtService),
        UsernamePasswordAuthenticationFilter.class)
```

La segunda clase sirve como referencia de orden. No habilita un formulario de login ni comprueba contraseñas. El requisito práctico es que la identidad esté establecida antes de evaluar la autorización.

### `STATELESS`

```java
.sessionManagement(session ->
        session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
```

La autenticación no se recupera de una sesión HTTP entre peticiones: cada petición protegida presenta su credencial. Esto no prohíbe guardar usuarios, mensajes o refresh tokens en PostgreSQL. «Stateless» describe aquí la persistencia de la autenticación HTTP, no toda la aplicación. Véase [gestión de sesiones](https://docs.spring.io/spring-security/reference/servlet/authentication/session-management.html).

### Respuestas de acceso

`HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)` produce `401` cuando falta autenticación para entrar a una ruta. Un usuario autenticado sin permiso debe obtener `403` o la política de ocultamiento `404` que elijas para ese recurso. No conviertas ambas situaciones indiscriminadamente en el mismo error.

La línea `.csrf(AbstractHttpConfigurer::disable)` responde al estado actual de la API. Debes revisarla antes de agregar cookies de refresh; la sección 10 explica por qué.

## 7. JWT: estructura, firma y contrato

### 7.1. Qué contiene el access token

Un JWT firmado compacto suele tener tres partes separadas por puntos:

```text
header.payload.signature
```

El header identifica parámetros como el algoritmo; el payload contiene claims; la firma protege la integridad. Base64URL permite leer las dos primeras partes. La firma no oculta su contenido.

En este proyecto, `generateAccessToken` incluye:

| Claim | Valor actual | Uso |
| --- | --- | --- |
| `sub` | UUID del usuario como texto | Identidad del principal |
| `username` | Nombre del usuario al emitir el token | Dato de contexto que puede quedar desactualizado |
| `iat` | Fecha de emisión | Momento en que se generó |
| `exp` | Emisión más 15 minutos | Límite temporal de aceptación |

`parseSignedClaims` verifica la firma y comprueba el vencimiento si el token contiene `exp`. **El parser actual no exige la presencia de `exp`**: un token firmado sin ese claim puede superar esa comprobación. Tus tokens generados sí lo incluyen. Como siguiente mejora, define y prueba los claims obligatorios para aceptar exclusivamente tu contrato de access token.

También conviene validar que `sub` sea un UUID antes de que un controlador intente convertirlo. Actualmente solo se comprueba que no esté vacío. Si se incorporan otros emisores o servicios, define `iss` y `aud` y valida esos valores al recibir tokens.

### 7.2. La clave y el algoritmo real

El constructor del servicio decodifica `JWT_SECRET` desde Base64 y crea una `SecretKey`. HMAC usa un secreto compartido para generar y verificar la firma. No envíes ese secreto a Angular.

`SPEC.md` propone HS256, pero el código llama a `.signWith(signingKey)` sin fijar el algoritmo. JJWT lo selecciona según la clave: una clave de 32 bytes permite HS256; con 64 bytes puede seleccionar HS512. Por tanto, no afirmes que esta aplicación siempre emite HS256. Si decides fijarlo, un fragmento de emisión sería `.signWith(signingKey, Jwts.SIG.HS256)` y deberás alinear y probar también la política de verificación. Este comportamiento se documenta en [JJWT 0.12.5](https://github.com/jwtk/jjwt/blob/0.12.5/README.md#signing-key).

El secreto debe ser aleatorio y venir de configuración externa. Cambiarlo hace que los tokens firmados con la clave anterior dejen de verificarse, salvo que implementes un mecanismo de rotación que conserve claves anteriores durante una transición.

### 7.3. Qué no demuestra un JWT válido

El filtro actual no consulta `UserRepository`. Un token válido no demuestra por sí mismo que la cuenta siga activa, que el usuario todavía pertenezca a un grupo ni que conserve un permiso que tenía al emitirse.

Para permisos cambiantes de conversaciones, consulta membresías actuales. Si luego implementas bloqueo de cuentas o cierre inmediato de todas las sesiones, decide cómo comprobar ese estado: consulta, caché, versión de seguridad del usuario o lista de revocación. Cada opción tiene coste y afecta cuánto dura realmente un acceso después de un cambio.

### 7.4. JJWT y Resource Server

El `pom.xml` contiene tanto JJWT como el starter OAuth2 Resource Server. El camino activo es el filtro propio con JJWT. Tener el starter no reemplaza ese filtro automáticamente en tu configuración personalizada.

Una evolución posible es configurar Resource Server con `JwtDecoder`: Spring aporta filtros y conversión de tokens a autenticación. Es una alternativa al procesamiento propio, no un requisito para terminar tu siguiente etapa. Evita validar una misma petición con dos mecanismos que difieran en claims o algoritmos. Consulta [Resource Server JWT](https://docs.spring.io/spring-security/reference/servlet/oauth2/resource-server/jwt.html).

## 8. Registro, contraseñas y login

### 8.1. Qué hace hoy el registro

```text
POST /api/v1/auth/register
  → valida RegisterUserRequest
  → comprueba si existe el username
  → PasswordEncoder.encode(rawPassword)
  → guarda UserEntity
  → responde 200 sin cuerpo
```

El código actual recibe `rawPassword`; `SPEC.md` usa `password` y propone otro contrato de respuesta. Antes de conectar Angular, acuerda el nombre y el estado HTTP y aplícalos en DTO, cliente, documentación y pruebas.

El encoder delegado produce actualmente hashes con prefijo `{bcrypt}`. Para verificar una contraseña usa `passwordEncoder.matches(rawPassword, storedHash)`. No compares `encode(rawPassword)` con el hash guardado: el uso de sal hace que dos codificaciones de la misma contraseña puedan ser distintas. El prefijo identifica el encoder con el que se creó el valor. Véase [almacenamiento de contraseñas](https://docs.spring.io/spring-security/reference/features/authentication/password-storage.html).

### 8.2. Qué necesitas para el login

Propuesta de responsabilidades:

| Componente | Trabajo |
| --- | --- |
| `LoginRequest` | Recibir nombre y contraseña, con validación |
| `UserRepository` | Buscar al usuario por su nombre normalizado |
| `AuthService` | Verificar credenciales, emitir tokens y persistir la sesión renovable |
| `AuthController` | Leer la petición y escribir DTO de respuesta y cookie |
| `AccessTokenResponse` o equivalente | Exponer el access token y los datos públicos necesarios |

La búsqueda podría comenzar agregando `Optional<UserEntity> findByUsername(String username)` al repositorio. El método todavía no existe.

Pseudocódigo del caso de uso:

```text
normalizar el nombre de usuario según la política del proyecto
buscar usuario
verificar contraseña con PasswordEncoder.matches
si las credenciales no son válidas, rechazar con un mensaje genérico
si son válidas, emitir access token y crear refresh token
guardar el hash del refresh token y sus metadatos
responder access token y perfil público; enviar refresh token en cookie
```

Puedes implementar la comprobación en `AuthService` o usar `AuthenticationManager` con un `AuthenticationProvider` adecuado. `UserDetailsService` suele participar en el segundo camino para cargar credenciales y authorities; no es obligatorio introducirlo para cada validación de JWT. Elige un camino para comprobar la contraseña y evita duplicar las reglas.

Para credenciales incorrectas, unifica la respuesta para «usuario inexistente» y «contraseña incorrecta». Considera también diferencias de tiempo, límites de intentos y un mecanismo que reduzca fuerza bruta sin facilitar el bloqueo abusivo de cuentas. Son aspectos tratados en la [guía de autenticación de OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html).

### 8.3. Mejoras de registro que aún debes decidir

El DTO actual permite una contraseña de cuatro caracteres y no rechaza un username compuesto solo por espacios. Define una política apropiada antes de usar cuentas reales. Para los nombres puedes usar `@NotBlank`, límites de longitud y una normalización consistente; no apliques silenciosamente `trim()` o cambios de mayúsculas a las contraseñas.

Si mantienes BCrypt, considera su límite de entrada de 72 bytes al diseñar la política y el manejo de errores, especialmente con Unicode. No trunques contraseñas para hacerlas caber. Tampoco impongas límites arbitrarios que impidan usar frases largas sin considerar el algoritmo elegido.

`existsByUsername` mejora la respuesta habitual, pero dos registros simultáneos podrían pasar esa consulta. La restricción única de PostgreSQL es la protección definitiva. Traduce el conflicto concreto de unicidad a `409`; no conviertas cualquier fallo de integridad de datos en «usuario duplicado».

## 9. Access token, refresh token y logout

### 9.1. Dos credenciales con trabajos distintos

| Aspecto | Access token | Refresh token propuesto |
| --- | --- | --- |
| Formato | JWT firmado | Valor aleatorio opaco |
| Uso | Acceder a operaciones protegidas | Solicitar otro access token |
| Duración del diseño | 15 minutos | 30 días |
| Envío | `Authorization: Bearer ...` | Cookie restringida a autenticación |
| Persistencia del servidor | No se guarda el JWT en el flujo actual | Hash y estado en PostgreSQL |
| Cliente Angular | Memoria de la aplicación | Cookie `HttpOnly`, inaccesible para JavaScript |

Al recargar la página, la memoria del cliente se pierde. El flujo futuro será pedir `/auth/refresh` usando la cookie y obtener un access token nuevo. Esa recuperación todavía no está implementada.

### 9.2. Generación y almacenamiento

Para un refresh token usa bytes generados con `SecureRandom`, por ejemplo 32 bytes aleatorios representados en Base64URL. No uses `Random`, fechas ni una cadena derivada del username.

Guarda un hash SHA-256 del valor aleatorio y envía el original solo al navegador. El hash rápido es razonable aquí porque la entrada tiene alta entropía generada por el servidor; eso no justifica guardar contraseñas humanas con SHA-256.

`RefreshTokenEntity` ya tiene `user`, `tokenHash`, `familyId`, `expiresAt` y `revokedAt`. Su `@PrePersist` asigna fechas y un vencimiento de 30 días. Tendrás que completar el repositorio, definir índices y una restricción única apropiada sobre el hash, y agregar consultas de tokens y familias. El nombre de tabla actual es `refresh_token`; la especificación usa `refresh_tokens`. Alinea el nombre cuando introduzcas migraciones.

### 9.3. Rotación y detección de reutilización

Propuesta de refresh, como operación transaccional:

1. Leer la cookie y obtener su hash.
2. Buscar y bloquear el registro, o ejecutar una actualización condicional equivalente.
3. Rechazar tokens desconocidos o vencidos.
4. Si el token ya fue revocado, aplicar la política de reutilización a su familia.
5. Si sigue vigente, revocarlo y crear un sustituto con el mismo `familyId`.
6. Confirmar los cambios y devolver el nuevo access token y la nueva cookie.

Sin control de concurrencia, dos peticiones podrían renovar el mismo token y crear dos sucesores válidos. Con rotación estricta, una segunda renovación del token consumido puede revocar la sesión: el cliente debe coordinar las renovaciones concurrentes y decidir cómo sincronizar pestañas. Una petición duplicada también puede parecer reutilización; no la interpretes como prueba infalible de robo.

Otra sutileza: si revocas una familia y después lanzas una excepción de ejecución dentro de la misma transacción, el rollback predeterminado puede deshacer la revocación. Diseña el resultado del caso de uso y los límites de transacción para que el rechazo HTTP ocurra sin perder el cambio que debe persistir.

La rotación y la detección de replay están descritas para OAuth2 en [RFC 9700, sección 4.14](https://datatracker.ietf.org/doc/html/rfc9700#section-4.14). Tu aplicación puede adoptar ese patrón sin que por ello se convierta en un servidor OAuth2 completo.

### 9.4. Cookie del refresh token

| Atributo | Decisión para este proyecto |
| --- | --- |
| `HttpOnly` | Impide leer la cookie con JavaScript; debe estar activado para el refresh token |
| `Secure` | En despliegue, enviar solo mediante HTTPS; prueba el comportamiento de tu entorno local |
| `SameSite` | Elegir según si frontend y API son del mismo sitio; `None` requiere `Secure` |
| `Path` | Limitar, por ejemplo, a `/api/v1/auth` si refresh y logout están ahí |
| `Domain` | Evitar ampliarlo innecesariamente; una cookie de host suele ser suficiente |
| `Max-Age` o `Expires` | Alinear con la duración del registro del servidor |

Origen y sitio no son lo mismo: `localhost:4200` y `localhost:8080` son orígenes distintos por el puerto. No deduzcas automáticamente que necesitas `SameSite=None`. Para borrar la cookie usa el mismo nombre, `Path` y, si se configuró, `Domain` que al crearla.

### 9.5. Logout

El logout debe revocar en el servidor la sesión renovable elegida, borrar su cookie y retirar el access token de la memoria del cliente. Decide si «cerrar sesión» afecta al dispositivo actual o a todas sus sesiones; no revoques las de otros dispositivos por accidente.

Un access token ya emitido puede seguir siendo aceptado hasta vencer. La revocación del refresh impide renovarlo, pero no cambia la firma del JWT existente. Si el producto exige cierre inmediato, implementa y prueba una estrategia adicional.

## 10. Angular, CORS, CSRF y XSS

### 10.1. Problemas distintos

| Mecanismo o riesgo | Qué debes resolver en Mocksap |
| --- | --- |
| CORS | Permitir que el navegador de Angular haga peticiones autorizadas al origen de la API |
| CSRF | Evitar que otra página provoque operaciones autenticadas mediante credenciales que el navegador envía automáticamente |
| XSS | Evitar ejecutar código controlado por otro usuario al mostrar mensajes, perfiles o archivos |
| Autorización | Comprobar permisos en el servidor aunque el cliente omita controles de interfaz |

### 10.2. CORS

Con Angular en `http://localhost:4200` y la API en `http://localhost:8080`, el navegador aplica reglas de origen cruzado. Una cabecera `Authorization` suele provocar una petición previa `OPTIONS`, llamada preflight. Debe poder resolverse antes de exigir la autenticación de la operación real.

Propuesta para desarrollo: agregar a `SecurityConfig` estos imports y un bean, y habilitar `.cors(Customizer.withDefaults())` en la cadena existente:

```java
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.security.config.Customizer;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

// Método para incorporar dentro de SecurityConfig, cuando implementes CORS.
@Bean
UrlBasedCorsConfigurationSource corsConfigurationSource() {
    CorsConfiguration cors = new CorsConfiguration();
    cors.setAllowedOrigins(List.of("http://localhost:4200"));
    cors.setAllowedMethods(List.of("GET", "POST", "PATCH", "DELETE", "OPTIONS"));
    cors.setAllowedHeaders(List.of("Authorization", "Content-Type", "X-XSRF-TOKEN"));
    cors.setAllowCredentials(true);

    UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/**", cors);
    return source;
}
```

`allowCredentials(true)` será necesario para el diseño con cookies. Configura los orígenes reales por entorno y evita el comodín `*` junto con credenciales. La [integración CORS de Spring Security](https://docs.spring.io/spring-security/reference/servlet/integrations/cors.html) explica su procesamiento antes de la autenticación.

En Angular, las peticiones que necesiten la cookie deberán usar `withCredentials: true`. No se necesita esa opción solo por enviar un Bearer explícito. CORS no sustituye permisos ni protege frente a un cliente que haga peticiones fuera del navegador. Un `curl` exitoso tampoco prueba que CORS esté correctamente configurado. Véase [CORS en Spring MVC](https://docs.spring.io/spring-framework/reference/web/webmvc-cors.html).

### 10.3. CSRF con la futura cookie

En las peticiones actuales, el cliente añade el access token a `Authorization`. El navegador no conoce ese token ni lo agrega automáticamente a un formulario de otra página. El futuro refresh token sí viajará automáticamente como cookie, según sus atributos y las reglas del navegador.

Por eso, `STATELESS` no basta para decidir que puedes deshabilitar CSRF: importa cómo se envía la credencial. Además, `permitAll()` en `/auth/**` no garantiza que login, refresh o logout estén protegidos contra peticiones provocadas desde otro sitio. Consulta el [modelo de amenaza CSRF](https://docs.spring.io/spring-security/reference/features/exploits/csrf.html).

Al desarrollar cookies:

1. Decide el mecanismo CSRF antes de publicar refresh y logout.
2. Si utilizas el soporte de Spring, estudia `CsrfTokenRepository`, `CookieCsrfTokenRepository` y el manejo específico para SPA.
3. Define cómo obtiene Angular el token CSRF y cómo lo envía en una cabecera.
4. Mantén el refresh token como `HttpOnly`. Una cookie de token CSRF legible por JavaScript es otra cookie y tiene otro propósito.
5. Comprueba el rechazo de operaciones sin token CSRF válido y la renovación del token CSRF cuando cambie la autenticación.

No asumas que Angular añadirá su cabecera XSRF a una URL absoluta de otro origen. Verifica el comportamiento de tu cliente y configura explícitamente el envío necesario. La [documentación CSRF para aplicaciones Servlet y SPA](https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html) detalla las piezas que debes integrar; no basta con copiar un `csrf.disable()` de un tutorial.

### 10.4. XSS y almacenamiento de tokens

Para este diseño, conserva el access token en memoria, como propone `SPEC.md`. Guardarlo en `localStorage` permite que JavaScript ejecutado en el origen lo lea de forma persistente. Mantenerlo en memoria reduce persistencia, pero no elimina el riesgo de XSS: un script inyectado puede ejecutar operaciones mientras esté activo.

Renderiza los mensajes como texto; evita insertar su contenido como HTML confiable. No uses mecanismos de Angular que omiten la sanitización para mostrar texto de usuarios. Una cookie `HttpOnly` impide leer el refresh token, pero un script ejecutado dentro de tu frontend todavía puede intentar hacer peticiones como ese usuario.

El interceptor HTTP de Angular debe adjuntar tokens solo a la API prevista, no a cualquier URL externa. Si recibe un `401` recuperable, coordina una renovación única y como máximo un reintento. El propio refresh no debe volver a activar el mismo ciclo de renovación. Los guards del frontend ayudan a la navegación; la autorización real permanece en el backend.

## 11. Permisos por usuario, conversación y mensaje

### 11.1. La identidad viene de Spring

El DTO `SendMessageRequest` solo contiene `content`, lo cual es coherente con el diseño: `conversationId` viene de la ruta y `senderId` debe salir de la identidad autenticada.

Un futuro controlador puede recibir `Principal` y consultar `principal.getName()`, que con el filtro actual corresponde al UUID textual. Otra opción es `@AuthenticationPrincipal String userId`. No declares `@AuthenticationPrincipal UserEntity` esperando que Spring haga una consulta: el principal actual es un `String`.

No aceptes un `senderId` arbitrario en el JSON y lo persistas como remitente. Si Ana envía el UUID de Bruno, el mensaje debe seguir atribuyéndose a Ana o la petición debe rechazarse según el contrato.

### 11.2. Autorización por recurso

Diseño propuesto: centralizar reglas en un servicio de permisos o métodos reutilizables de los servicios del dominio.

```text
sendMessage(actorId, conversationId, request):
    comprobar membresía vigente de actorId en conversationId
    validar contenido y límites
    guardar mensaje con senderId = actorId
    preparar la notificación para después de confirmar la transacción
```

Haz esa comprobación al listar historial, leer adjuntos, enviar mensajes, marcar lecturas, modificar grupos y suscribirse a notificaciones. Debe ejecutarse en el servidor para cada operación que lo requiera, aunque el cliente conozca un UUID difícil de adivinar. Esta clase de fallo se conoce como IDOR o BOLA. La [guía de autorización de OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) recomienda comprobar los permisos sobre los objetos solicitados.

| Acción | Regla propuesta |
| --- | --- |
| Leer una conversación | Ser miembro según la política de historial del producto |
| Enviar un mensaje | Ser miembro activo |
| Renombrar un grupo o administrar miembros | Tener rol administrador en ese grupo |
| Editar o eliminar un mensaje | Ser su autor o cumplir una regla de moderación explícita |
| Descargar un adjunto | Tener acceso a la conversación del mensaje propietario |
| Cambiar el perfil | Ser el propietario del perfil, salvo permiso administrativo específico |

El rol `ADMIN` de una membresía pertenece a una conversación. No lo conviertas automáticamente en `ROLE_ADMIN` global, porque administrar el grupo A no concede control sobre B.

### 11.3. Reglas en servicios y anotaciones

`@PreAuthorize` permite expresar reglas en métodos cuando habilitas `@EnableMethodSecurity`. Es una opción adicional a comprobaciones explícitas, no una obligación para comenzar. Una llamada interna dentro del mismo objeto puede no pasar por el proxy de Spring y omitir una anotación basada en proxies; prueba dónde se aplica realmente la regla.

Para la primera versión, un método `assertMember(actorId, conversationId)` llamado desde los casos de uso puede ser más fácil de entender. Después puedes evaluar si una expresión de método mejora claridad sin duplicar las reglas.

Decide si un recurso ajeno devuelve `403` o `404` para evitar revelar su existencia y aplica la misma política a REST y WebSocket. La comprobación de membresía y la operación deben tener límites transaccionales coherentes; si un usuario es retirado concurrentemente del grupo, define qué sucede con las operaciones en curso.

## 12. WebSocket y STOMP

### 12.1. El filtro HTTP no valida cada mensaje STOMP

El WebSocket comienza con una petición HTTP, pero después mantiene un canal abierto. El constructor WebSocket del navegador no permite añadir libremente una cabecera HTTP `Authorization` como lo hace `HttpClient`.

Para el diseño con access token en memoria, envía la credencial como cabecera del frame **STOMP `CONNECT`**. Un `ChannelInterceptor` del canal entrante puede extraerla, validarla y asignar el usuario con `StompHeaderAccessor#setUser`. El frame STOMP es distinto de la petición HTTP del handshake. Sigue la [autenticación por token de Spring Messaging](https://docs.spring.io/spring-framework/reference/web/websocket/stomp/authentication-token-based.html).

Si autorizas el handshake sin Bearer para permitir este flujo, limita esa apertura a los endpoints concretos y exige autenticación en `CONNECT`. El interceptor que autentica debe ejecutarse antes del que autoriza. No pongas tokens en la query de la URL: es más fácil que terminen en registros o herramientas de diagnóstico.

### 12.2. Validar suscripciones y envíos

Un socket autenticado no debe poder suscribirse a cualquier `/topic/conversation.{id}`. Verifica membresía en `SUBSCRIBE`. Si eliges permitir envíos STOMP, también verifica permisos en `SEND` y controla los destinos accesibles.

Para la versión inicial, conserva la decisión de `SPEC.md`: enviar mensajes por REST y usar STOMP para recibir novedades. Impide que un cliente publique directamente en destinos reservados al servidor y simule mensajes de otros usuarios. Revisa también orígenes permitidos, límites de mensajes y la protección CSRF de `CONNECT` si habilitas la configuración de seguridad WebSocket de Spring. Consulta [seguridad WebSocket](https://docs.spring.io/spring-security/reference/servlet/integrations/websocket.html).

### 12.3. Reglas del chat que debes diseñar

La conexión puede durar más que los 15 minutos del access token. Define si se cierra al vencer o si exige una reconexión con credencial nueva. La validación inicial del JWT no cierra automáticamente el socket al llegar `exp`.

Si expulsas a Bruno de un grupo después de que se suscribió, revisar solamente `SUBSCRIBE` no retira su suscripción existente. Implementa la política necesaria para que deje de recibir eventos: desconexión, retiro controlado de suscripciones o una estrategia de entrega que respete la membresía vigente.

Publica eventos después de confirmar la transacción que guarda el mensaje. De lo contrario, otro cliente podría recibir un mensaje cuya escritura termine en rollback. Para empezar puedes estudiar eventos transaccionales; para garantías de entrega más fuertes, después puedes evaluar un outbox.

## 13. Seguridad de adjuntos

`SPEC.md` permite archivos de tipos diversos. Cada descarga debe pasar por la autorización de la conversación; no publiques la carpeta de almacenamiento como un directorio estático accesible para todos.

| Riesgo | Regla para el desarrollo |
| --- | --- |
| Archivo excesivo | Limitar tamaño individual, petición y cuota por usuario |
| Ruta como `../../archivo` | Generar una clave propia y verificar que la ruta resuelta permanezca dentro del directorio base |
| Sobrescritura | Usar identificadores aleatorios y creación controlada |
| `Content-Type` falsificado | Tratar metadatos del cliente como datos no confiables |
| HTML o SVG activo | Descargar como adjunto; no servir arbitrariamente como contenido inline del frontend |
| Nombre peligroso | Conservarlo como metadato y construir cabeceras con una API que lo codifique correctamente |
| Filtración de conversaciones | Comprobar acceso antes de abrir el stream del archivo |
| Contenido malicioso | Definir límites de tipos, análisis o cuarentena según el entorno de despliegue |

Estudia `Content-Disposition: attachment` y `X-Content-Type-Options: nosniff`. Almacena bytes fuera de directorios ejecutables o públicos. La [guía de subida de archivos de OWASP](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) desarrolla estas medidas.

El sistema de archivos y PostgreSQL no comparten automáticamente una transacción. Diseña la limpieza de archivos huérfanos si falla el guardado de metadatos, y evita eliminar bytes antes de confirmar una operación que podría revertirse.

## 14. DTO, validación y persistencia

### 14.1. Las capas validan cosas diferentes

| Capa | Ejemplos para el proyecto |
| --- | --- |
| DTO y Bean Validation | Contenido obligatorio, longitud máxima, formato de entrada |
| Servicio | Membresía, autoría, límites del grupo, usuario habilitado |
| Base de datos | Unicidad, claves foráneas, columnas obligatorias |

`@Valid` no sustituye permisos. `@Column(nullable = false)` tampoco produce necesariamente un error de entrada útil antes de llegar al SQL. Define cada regla donde pueda garantizarse y transforma las respuestas de manera coherente.

En este proyecto `@Valid` en el argumento del controlador valida el registro recibido. No asumas que escribir `@Valid` en cualquier método Java activa validación por sí solo: la validación de métodos de servicio requiere la integración correspondiente, habitualmente mediante `@Validated` y proxies.

### 14.2. No responder con entidades de usuario

`UserEntity` tiene un getter de `password`, que contiene el hash. Si retornas directamente esa entidad desde un controlador, puedes exponerlo. Diseña un DTO público con una selección explícita, por ejemplo `id`, `username`, `displayName` y `avatarUrl`.

Lo mismo aplica a refresh tokens: no serialices `tokenHash`, familias o metadatos internos sin una necesidad concreta. Evita registrar objetos completos que incluyan credenciales; los records de entrada generan un `toString()` que puede contener la contraseña.

### 14.3. Consultas y cambios de esquema

Usa parámetros en consultas JPA o SQL. No concatenes texto recibido para construir condiciones SQL. También valida campos de ordenamiento y límites de paginación en lugar de interpolarlos sin control.

El proyecto tiene `spring.jpa.hibernate.ddl-auto=update`. Es práctico al aprender, pero antes de desplegar usa migraciones versionadas para controlar tablas, restricciones e índices. El usuario de base de datos de la aplicación debe tener los permisos que realmente necesite para ese entorno.

`@Transactional` no convierte en atómicos el SQL, el disco y una publicación WebSocket. Además, su comportamiento mediante proxies y rollback debe comprenderse antes de implementar rotación y revocación de tokens.

## 15. Errores HTTP y herramientas para depurar

### 15.1. Interpretar el estado

| Estado | Lectura útil en esta API |
| --- | --- |
| `400 Bad Request` | JSON, DTO o parámetros inválidos |
| `401 Unauthorized` | Falta autenticación válida |
| `403 Forbidden` | Identidad válida sin permiso, o rechazo CSRF según el caso |
| `404 Not Found` | Ruta inexistente, recurso ausente o política de ocultamiento |
| `409 Conflict` | Conflicto como un username duplicado |
| `413 Content Too Large` | Carga rechazada por el límite de tamaño |
| `429 Too Many Requests` | Se excedió un límite de uso |
| `500 Internal Server Error` | Error interno que debe investigarse |

Un `401` no significa automáticamente que debas intentar refresh: puede venir de un login fallido o de una renovación rechazada. El cliente debe reconocer el contexto y evitar bucles.

### 15.2. Dónde manejar cada error

| Origen | Mecanismo a estudiar |
| --- | --- |
| Autenticación del filtro JWT | Respuesta del filtro o un `AuthenticationEntryPoint` reutilizable |
| Falta de identidad al autorizar una ruta | `AuthenticationEntryPoint` |
| Acceso denegado por Spring Security | `AccessDeniedHandler` |
| Validación y reglas que fallan en MVC | `@RestControllerAdvice` y manejadores específicos |

Puedes unificar el cuerpo público de errores con un DTO o `ProblemDetail`, pero no expongas trazas, claves SQL, contraseñas o tokens al cliente. En el servidor conserva información suficiente para investigar mediante identificadores de correlación y datos no sensibles.

### 15.3. Depurar un recorrido

Pon breakpoints en `JwtAuthFilter.doFilterInternal`, `JwtService.parse`, el controlador y el servicio de la operación. Inspecciona el tipo de `Authentication`, su principal y sus authorities. Comprueba qué breakpoint se alcanza y cuál no; eso localiza la capa que bloquea.

Para investigar el orden de la cadena durante desarrollo puedes habilitar temporalmente:

```properties
logging.level.org.springframework.security=DEBUG
```

No registres el valor de `Authorization` ni cookies completas al diagnosticar. Retira el nivel detallado después de la investigación.

## 16. Antes de un despliegue

Estas decisiones forman parte del desarrollo de la seguridad, aunque no estén dentro del filtro:

- Usa HTTPS para las credenciales y WSS para WebSocket; configura correctamente el proxy que termina TLS.
- Guarda `JWT_SECRET` y credenciales fuera del repositorio. `.gitignore` no elimina un secreto ya publicado en el historial; si se expuso, rótalo.
- Separa configuración local y de despliegue, incluidos CORS, cookies y datasource. Las credenciales de demostración de Compose no son un diseño de credenciales para producción.
- Limita peticiones de login, registro y refresh, conexiones WebSocket, tamaños de mensajes, paginación y almacenamiento de archivos.
- Evita respuestas con stack traces o errores SQL. DevTools está presente en el proyecto para desarrollo; comprueba la configuración y el artefacto que realmente despliegas.
- Revisa la exposición de Actuator. La salud básica puede ser pública; no expongas arbitrariamente configuración, entorno o detalles sensibles.
- Mantén dependencias y revisa avisos de seguridad. Un ejemplo que compila no garantiza que su versión siga siendo adecuada.
- Registra eventos como login fallido, reutilización de refresh y denegación de permisos sin almacenar credenciales completas.
- Define qué ocurre al cambiar la contraseña o deshabilitar la cuenta: qué refresh tokens revocas y cuánto pueden durar los access tokens previos.

La configuración de cookies y transporte debe verificarse en el navegador real del despliegue. La [guía de sesiones de OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) explica los atributos de cookie y los límites de su protección.

## 17. Cómo probar la seguridad

### 17.1. Lo que ya prueba este repositorio

`MocksapApplicationTests` utiliza `@SpringBootTest`, `@AutoConfigureMockMvc` y un PostgreSQL de Testcontainers. Envía JWT reales a la cadena de seguridad y comprueba autenticación sin crear sesión.

Entre sus casos están token ausente, vacío, mal formado, vencido, con otra firma y sin `sub`; además de salud pública, registro válido e inválido, username duplicado y persistencia de la revocación. La cuenta de pruebas y la clave de pruebas no son credenciales para un despliegue.

El controlador `/test/security` solo está registrado en las pruebas. No esperes encontrar ese endpoint cuando arranques normalmente la aplicación.

Desde el directorio del backend, con Docker disponible:

```bash
./mvnw test
```

### 17.2. Pruebas que debes agregar al desarrollar

| Área | Casos que demuestran el comportamiento necesario |
| --- | --- |
| Contrato JWT | Sin `exp`, `sub` no UUID, emisor o audiencia incorrectos si los introduces |
| Login | Credenciales válidas e inválidas; mismo error público para usuario ausente y contraseña errónea |
| Refresh | Cookie ausente, token vencido o revocado, rotación, reutilización y concurrencia |
| Persistencia de seguridad | La revocación de una familia sobrevive al resultado de rechazo; rollback no la deshace |
| Logout | Cookie eliminada con el mismo alcance; refresh posterior rechazado |
| CORS | Preflight aceptado para el origen permitido y sin autorización CORS para otros orígenes |
| CSRF | Petición autenticada por cookie rechazada sin protección válida y aceptada con ella |
| Conversaciones | Ana y Bruno acceden a su chat; Carla no puede leer, enviar ni descargar sus adjuntos |
| Autoría | Enviar un identificador de otro usuario no cambia el remitente real |
| Grupos | Administrador de A no obtiene permisos administrativos sobre B |
| WebSocket | `CONNECT` inválido, `SUBSCRIBE` ajeno, destino `SEND` prohibido y expulsión después de suscribirse |
| Archivos | Exceso de tamaño, nombre con ruta, descarga ajena y cabeceras de descarga |

`@WithMockUser` es útil para comprobar reglas de permisos, pero no prueba el parser JWT ni el filtro real. Para estos últimos envía un Bearer generado y firmado, como hace la suite actual. Para CORS y cookies añade pruebas de navegador: MockMvc no reproduce todas sus reglas.

## 18. Orden de desarrollo sugerido

| Etapa | Trabajo concreto | Criterio para avanzar |
| --- | --- | --- |
| 1. Comprender la base | Seguir un registro y una petición con JWT usando breakpoints | Puedes explicar dónde se codifica la contraseña y dónde se valida el token |
| 2. Definir contratos | Elegir nombres de DTO, errores y claims obligatorios; corregir validación pendiente | Cliente, servidor y pruebas coinciden en los formatos |
| 3. Implementar login | DTO, consulta del usuario, comprobación de contraseña y respuesta pública | Credenciales correctas emiten un access token; las incorrectas reciben un rechazo genérico |
| 4. Completar sesiones renovables | Repositorio JPA, generación aleatoria, hash, cookies, rotación y logout | Refresh es de un uso, persiste revocaciones y soporta la política de concurrencia |
| 5. Integrar navegador | CORS, CSRF de cookies, interceptor Angular y recuperación al recargar | Funciona desde el navegador y fallan peticiones sin la protección requerida |
| 6. Crear permisos del chat | Membresías y reglas de autoría y administración | Un tercer usuario no accede a la conversación ajena |
| 7. Agregar STOMP | Autenticación de conexión, autorización de suscripción y ciclo de vida | La expulsión del grupo retira también el acceso a eventos |
| 8. Agregar adjuntos | Almacenamiento, límites y descarga autorizada | No hay acceso público accidental a archivos privados |
| 9. Preparar despliegue | Migraciones, secretos, transporte, límites y observabilidad | Las mismas reglas se verifican en el entorno desplegado |

No necesitas introducir OAuth2 completo, un proveedor de identidad externo o múltiples cadenas de seguridad para comprender y completar la primera versión. Evalúa esas opciones cuando una necesidad del producto las justifique.

## 19. Ejercicios para comprobar que lo entendiste

### Ejercicio 1: seguir cuatro peticiones

Sin mirar las respuestas, escribe el recorrido de: salud sin token, ruta protegida sin token, ruta protegida con JWT vencido y ruta protegida con JWT válido.

**Resultado esperado:** salud continúa hasta su endpoint; la segunda llega a autorización y recibe `401`; la tercera termina en el filtro; la cuarta establece el principal y sigue hacia las reglas de permisos y el controlador correspondiente.

### Ejercicio 2: entender `chain.doFilter`

En una rama local de práctica, usa un breakpoint o un filtro de ejemplo para observar qué ocurre si no llamas a la cadena y tampoco escribes una respuesta. Después observa una petición que responde y termina con `return`. Retira el experimento al terminar.

**Resultado esperado:** puedes explicar por qué omitir la cadena impide llegar al controlador, y por qué rechazar una petición requiere producir una respuesta coherente.

### Ejercicio 3: distinguir algoritmo y claims

Usa un token generado exclusivamente para pruebas y observa header y payload sin compartirlo en servicios externos. Compara una clave de pruebas de 32 bytes y una de 64 bytes. Después crea en una prueba un token firmado sin `exp` y define qué debería hacer tu política de aceptación.

**Resultado esperado:** leer un payload no valida su firma; `signWith(key)` puede elegir distintos algoritmos; exigir un claim requiere una regla y una prueba explícitas.

### Ejercicio 4: demostrar un permiso por recurso

Crea Ana, Bruno y Carla en datos de prueba, con una conversación de Ana y Bruno. Usa tokens válidos de los tres y comprueba la lectura del mismo recurso.

**Resultado esperado:** Ana y Bruno pueden leerlo; Carla recibe la denegación definida. El caso de Carla debe fallar por autorización aunque su JWT sea válido.

### Ejercicio 5: verificar una revocación real

Cuando implementes refresh, renueva una vez un token y vuelve a presentar el anterior. Comprueba el estado persistido de la familia usando una transacción nueva. Ejecuta también dos renovaciones concurrentes y verifica que no sobrevivan dos sucesores independientes.

**Resultado esperado:** la revocación cumple tu política y sobrevive a la respuesta de rechazo. Leer solamente el objeto en memoria no basta para demostrarlo.

### Preguntas de repaso

| Pregunta | Respuesta que deberías poder justificar |
| --- | --- |
| ¿JWT válido permite leer cualquier conversación? | No; hace falta autorización sobre el recurso |
| ¿`List.of()` significa usuario anónimo? | No; en el constructor confiable indica ausencia de authorities |
| ¿`permitAll()` evita ejecutar el filtro? | No; una regla pública no omite la cadena anterior |
| ¿`STATELESS` elimina el riesgo CSRF de una cookie? | No; importa el envío automático de la credencial |
| ¿El refresh token debe almacenarse como el original? | No; el diseño persiste su hash y estado |
| ¿Borrar el access token del navegador invalida todas sus copias? | No; el servidor puede seguir aceptándolas hasta su vencimiento |
| ¿El filtro HTTP autoriza cada suscripción STOMP? | No; necesitas autorización del canal de mensajes |
| ¿Una entidad JPA es una respuesta pública segura? | No; selecciona campos mediante DTO |
| ¿La contraseña se verifica volviendo a codificarla y comparando cadenas? | No; utiliza `PasswordEncoder.matches` |

## Referencias para profundizar

Consulta la versión de cada documentación antes de copiar APIs. Las referencias siguientes explican los mecanismos; el estado de implementación de Mocksap es el descrito en la sección 1.

- [Spring Security: arquitectura de filtros](https://docs.spring.io/spring-security/reference/servlet/architecture.html).
- [Spring Boot: registro de Servlet, filtros y listeners](https://docs.spring.io/spring-boot/reference/web/servlet.html).
- [Spring Framework: contrato de OncePerRequestFilter](https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/web/filter/OncePerRequestFilter.html).
- [Spring Security: Authentication y SecurityContext](https://docs.spring.io/spring-security/reference/servlet/authentication/architecture.html).
- [Spring Security: gestión de sesiones](https://docs.spring.io/spring-security/reference/servlet/authentication/session-management.html).
- [Spring Security: PasswordEncoder](https://docs.spring.io/spring-security/reference/features/authentication/password-storage.html).
- [OWASP: almacenamiento de contraseñas y límites de BCrypt](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
- [JJWT 0.12.5: documentación de la versión utilizada](https://github.com/jwtk/jjwt/blob/0.12.5/README.md).
- [Spring Security: CORS](https://docs.spring.io/spring-security/reference/servlet/integrations/cors.html).
- [Spring Security: CSRF para aplicaciones Servlet](https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html).
- [Spring Framework: autenticación STOMP con tokens](https://docs.spring.io/spring-framework/reference/web/websocket/stomp/authentication-token-based.html).
- [Spring Security: autorización WebSocket](https://docs.spring.io/spring-security/reference/servlet/integrations/websocket.html).
- [OWASP: autorización por recurso](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).
- [OWASP: subida de archivos](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).
- [RFC 9700: seguridad de refresh tokens](https://datatracker.ietf.org/doc/html/rfc9700#section-4.14).
