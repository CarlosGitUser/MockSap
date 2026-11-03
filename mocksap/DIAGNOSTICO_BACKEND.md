# Diagnóstico y corrección del backend

## 1. Qué se reprodujo

El proyecto compilaba, pero el arranque normal con `mvn spring-boot:run` se cancelaba durante la inicialización de JPA. En el entorno revisado, el contenedor PostgreSQL `mocksap` estaba detenido y no había una base de datos escuchando en `localhost:5433`.

Los mensajes relevantes eran:

```text
Connection to localhost:5433 refused
Failed to initialize JPA EntityManagerFactory
Unable to determine Dialect without JDBC metadata
Application run failed
```

Esto explica la diferencia entre **compilar** e **inicializar**: Java puede compilar las clases sin conectarse a PostgreSQL, pero Spring necesita crear los beans de persistencia para terminar de iniciar el servidor. Si Hibernate no puede conectarse, no obtiene los metadatos de la base y falla la creación de `entityManagerFactory`.

El mensaje sobre el dialecto es una consecuencia de la conexión fallida. Añadir manualmente `hibernate.dialect` no restablece esa conexión.

Además, en esta ejecución Maven llegó a imprimir `BUILD SUCCESS` después de `Application run failed`, con DevTools y su hilo `restartedMain` activos. Por eso hay que comprobar el log de Spring y una respuesta HTTP; el resultado de Maven por sí solo no confirmó que la aplicación hubiera iniciado.

La prueba original `contextLoads` sí pasaba: crea su propio PostgreSQL mediante Testcontainers. Eso comprueba el contexto con una base temporal, pero no que el contenedor local de Docker Compose esté encendido.

## 2. Configuración externa: `env` y `.env` son archivos distintos

En `src/main/resources/application.properties` estaba esta línea:

```properties
spring.config.import=optional:file:./env
```

El archivo que existe en el backend se llama `.env`. Con `optional:`, la ausencia de `env` no detiene el arranque: la aplicación continúa sin importar el archivo esperado. Los valores predeterminados del datasource coincidían con el `.env` local, lo que ocultaba este error de configuración.

Se cambió por:

```properties
spring.config.import=optional:file:./.env[.properties]
```

`[.properties]` indica a Spring cómo interpretar un archivo cuya extensión no reconoce como configuración. El contenido debe tener formato `CLAVE=valor`, sin `export` ni comillas que rodeen los valores. Esta importación la realiza Spring; no ejecuta un script de shell. Las variables de entorno del proceso también pueden proporcionar los valores.

La ruta `./` depende del **directorio de trabajo**. Ejecuta el backend desde la carpeta que contiene `pom.xml`, `docker-compose.yaml` y `.env`. Si lo ejecutas desde el IDE, configura esa carpeta como working directory.

Se agregó `.env.example` con las variables necesarias. El `.env` existente se conservó.

## 3. Por qué solo se veía el banner de Spring

La configuración incluía:

```properties
logging.level.root=warn
```

Los mensajes de arranque satisfactorio se escriben normalmente en nivel `INFO`, por ejemplo:

```text
Tomcat started on port 8080 (http) with context path '/api/v1'
Started MocksapApplication
```

Con nivel `WARN` quedaban ocultos. Eso no impide iniciar Spring, pero hace que una aplicación iniciada parezca detenida después del banner. Se restauró `logging.level.root=INFO`.

También se retiró el nivel `TRACE` de los parámetros JDBC: no es necesario para comprobar el inicio y puede imprimir datos enviados a la base.

## 4. El filtro capturaba una excepción de otra biblioteca

`JwtService` genera y valida tokens con **JJWT**, usando clases del paquete `io.jsonwebtoken`. Sin embargo, `JwtAuthFilter` importaba:

```java
import org.springframework.security.oauth2.jwt.JwtException;
```

Aunque se llaman igual, las excepciones de Spring OAuth2 y JJWT son clases distintas. Un `catch` de la primera no captura excepciones de la segunda. Por eso los tokens vencidos, mal formados o con firma incorrecta escapaban del filtro y podían terminar en un error de servidor.

La importación correcta es:

```java
import io.jsonwebtoken.JwtException;
```

El filtro también captura `IllegalArgumentException`, que JJWT puede lanzar al recibir un token vacío. Ahora limpia el contexto de seguridad, responde `401 Unauthorized`, agrega `WWW-Authenticate: Bearer error="invalid_token"` y termina la petición cuando el Bearer es inválido.

El filtro acepta el esquema Bearer sin distinguir mayúsculas y minúsculas y elimina espacios alrededor del token. La ausencia de un Bearer no autentica al usuario; la autorización posterior decide si la ruta es pública o exige un token.

Este fallo afecta al procesamiento de peticiones. No fue la causa de la conexión fallida a PostgreSQL durante el arranque.

## 5. Faltaban reglas de autorización

La cadena personalizada solo agregaba el filtro:

```java
http.addFilterBefore(new JwtAuthFilter(jwtService), UsernamePasswordAuthenticationFilter.class);
return http.build();
```

Registrar un filtro no define qué rutas están protegidas. Al proporcionar una `SecurityFilterChain` propia, hay que declarar esas reglas. Las pruebas anteriores a la corrección demostraron que una ruta de prueba protegida devolvía `200` incluso sin token.

`SecurityConfig` ahora establece:

| Petición | Comportamiento |
| --- | --- |
| `/auth/**` | Acceso público para los controladores de autenticación |
| `GET /actuator/health` | Acceso público para comprobar el estado |
| Resto de rutas | Requieren autenticación |
| Ruta protegida sin autenticación | `401 Unauthorized` |
| Bearer inválido | `401 Unauthorized` |

Estas rutas son relativas al contexto `/api/v1`. Por ejemplo, la URL pública de salud es `http://localhost:8080/api/v1/actuator/health`.

Se estableció `SessionCreationPolicy.STATELESS`: cada petición protegida debe enviar su token y la autenticación no se guarda en una sesión HTTP. Se mantiene el filtro antes de `UsernamePasswordAuthenticationFilter`.

También se permiten los despachos internos de tipo `ERROR`, para que la respuesta de un error de validación no sea reemplazada por un error de autenticación al pasar por el manejador de errores de Spring.

## 6. Por qué el registro devolvía `403`

CSRF seguía habilitado y rechazaba el `POST /auth/register` sin un token CSRF, antes de ejecutar el controlador. Declarar una ruta como pública no deshabilita la protección CSRF.

Se deshabilitó CSRF para la API actual, que utiliza un access token enviado explícitamente en `Authorization` y no usa cookies para autenticar las peticiones implementadas.

La especificación del proyecto contempla un futuro refresh token en una cookie. Cuando se implemente ese flujo, habrá que definir la protección CSRF correspondiente a los endpoints que utilicen esa cookie; la configuración actual no completa esa parte del diseño.

## 7. Validación de la clave y del usuario del JWT

Antes se decodificaba la clave secreta cada vez que se generaba o validaba un token. Se cambió `JwtService` para recibir la propiedad por constructor y construir la `SecretKey` una sola vez. Así, una clave Base64 inválida o demasiado corta falla al crear el servicio, en lugar de fallar en la primera petición.

Se eliminó la clave fija de respaldo de `application.properties`. La clave debe venir de `JWT_SECRET`, desde `.env` o desde el entorno del proceso. Si no se configura, Spring no puede inicializar el servicio; usa `.env.example` como referencia. Para HMAC, JJWT requiere una clave de al menos 32 bytes decodificados. El comando recomendado en este proyecto genera 64 bytes aleatorios:

```bash
openssl rand -base64 64
```

Además de validar la firma y el vencimiento, `parse` ahora rechaza un `sub` ausente o en blanco. Este campo contiene el identificador del usuario y se utiliza como principal autenticado; un token sin esa identidad no debe autenticar una petición.

Los access tokens generados conservan una duración de 15 minutos.

## 8. Prefijos duplicados en las rutas

La aplicación configura:

```properties
server.servlet.context-path=/api/v1
```

Spring antepone ese contexto a los mappings de los controladores. Un mapping `/api/conversations` habría producido `/api/v1/api/conversations` al implementar sus métodos.

Se normalizaron los mappings de `AuthController`, `ConversationController`, `MessageController` y `AttachmentController` para que sean relativos al contexto:

| Mapping del controlador | URL base resultante |
| --- | --- |
| `/auth` | `/api/v1/auth` |
| `/conversations` | `/api/v1/conversations` |
| `/conversations/{conversationId}/messages` | `/api/v1/conversations/{conversationId}/messages` |
| `/attachments` | `/api/v1/attachments` |

`UserController` ya tenía `/auth`, por lo que el registro sigue en `/api/v1/auth/register`. Los matchers de Spring Security también omiten el context path.

`SPEC.md` usa ejemplos con el prefijo antiguo `/api`; para ejecutar esta versión, la base configurada es `/api/v1`.

## 9. Otros errores corregidos

### Nombre de usuario duplicado

`UserAlreadyExistsException` no tenía un estado HTTP asociado y podía convertirse en `500 Internal Server Error`. Se agregó `@ResponseStatus(HttpStatus.CONFLICT)` para responder `409 Conflict` cuando el servicio detecta un nombre existente.

### Revocación que no se guardaba

En `RefreshTokenEntity`, `revokedAt` tenía `@Column(updatable = false)`. Hibernate excluía esa columna de los `UPDATE`: llamar a `setRevokedAt()` cambiaba el objeto Java, pero no persistía la revocación de un token ya guardado.

Se retiró `updatable = false` de esa columna. La prueba guarda un token, lo vuelve a cargar, lo revoca y vuelve a leerlo después de `flush` y `clear`. Así verifica el valor realmente almacenado en PostgreSQL.

## 10. Cómo iniciar el backend

Requisitos: Java 21, Docker en ejecución y acceso a Maven o al wrapper del proyecto.

Desde la raíz del repositorio:

```bash
cd mocksap
```

Si todavía no tienes `.env`, copia `.env.example` como `.env` y sustituye `JWT_SECRET` por la salida de `openssl rand -base64 64`. No sobrescribas un `.env` que ya tengas configurado.

Después ejecuta:

```bash
docker compose up -d --wait db
./mvnw spring-boot:run
```

Se agregó un healthcheck con `pg_isready` a Docker Compose. `--wait` permite esperar a que PostgreSQL esté listo antes de iniciar Spring. El puerto `5433` corresponde al host; dentro del contenedor PostgreSQL escucha en `5432`.

En otra terminal:

```bash
curl -i http://localhost:8080/api/v1/actuator/health
```

Debe responder `200` con `status: UP`. Acceder solo a `/` no muestra una interfaz: este proyecto es una API y no tiene una página de inicio implementada.

Para probar la validación de registro sin crear usuarios:

```bash
curl -i -X POST http://localhost:8080/api/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{}'
```

Debe responder `400`, porque faltan los campos obligatorios. El DTO actual espera `username`, `rawPassword` y opcionalmente `displayName`; el nombre del campo de contraseña es `rawPassword`.

## 11. Verificaciones realizadas

Se amplió `MocksapApplicationTests` usando PostgreSQL 16 real mediante Testcontainers y MockMvc con la cadena de seguridad completa. La clave utilizada en las pruebas es exclusiva del entorno de pruebas.

Antes de corregir el código, las 13 pruebas iniciales de diagnóstico produjeron **6 fallos y 5 errores**. Mostraron acceso sin token, bloqueo del registro por CSRF y excepciones de JJWT sin manejar. Después se agregaron las comprobaciones de usuario duplicado y revocación.

La suite final terminó con:

```text
Tests run: 15, Failures: 0, Errors: 0, Skipped: 0
BUILD SUCCESS
```

Se verificaron el contexto y la conexión SQL, salud pública, rechazo de peticiones sin token, autenticación con token válido, ausencia de sesión, rechazo de Bearer vacío o mal formado, esquema Basic no habilitado, token vencido, firma incorrecta y ausencia de `sub`. También se comprobó el registro con contraseña BCrypt verificable, la validación de entrada, el conflicto por usuario duplicado y la persistencia de revocaciones. Los datos de las pruebas de escritura se revierten con transacciones de prueba.

Para ejecutar la suite:

```bash
./mvnw test
```

Durante la revisión se utilizó `mvn -o test` con las dependencias ya disponibles localmente. Testcontainers necesita Docker, pero no depende de que el servicio `db` de Compose esté iniciado.

Además se inició la aplicación con su `.env` local y PostgreSQL de Compose, y se comprobaron respuestas HTTP reales:

| Comprobación | Resultado |
| --- | --- |
| Inicio de Tomcat y `Started MocksapApplication` | Correcto |
| `GET /api/v1/actuator/health` | `200`, `status: UP` |
| Ruta protegida sin token | `401` |
| Ruta protegida con `Bearer invalid` | `401` |
| Registro con cuerpo `{}` | `400` |

El endpoint `/test/security` utilizado para comprobar un principal autenticado existe únicamente en las pruebas.

## 12. Alcance y funcionalidades pendientes

La aplicación puede iniciar y procesar las operaciones implementadas. `AuthService` y los controladores de login, refresh, logout, conversaciones, mensajes y adjuntos todavía son esqueletos: no tienen esos endpoints implementados. Una clase `@RestController` con solo `@RequestMapping` no crea una operación HTTP por sí sola.

Tener `JwtService.generateAccessToken` tampoco crea un endpoint de login. Las pruebas generan tokens mediante el servicio para verificar el filtro. El flujo completo de autenticación descrito en `SPEC.md`, incluyendo las cookies y la rotación de refresh tokens, sigue pendiente de desarrollo.

## Referencias oficiales

- [Spring Boot: configuración externa e importación de archivos sin extensión reconocida](https://docs.spring.io/spring-boot/reference/features/external-config.html).
- [Spring Security: reglas de autorización HTTP](https://docs.spring.io/spring-security/reference/servlet/authorization/authorize-http-requests.html).
- [JJWT: lectura, validación de JWT y claves de firma](https://github.com/jwtk/jjwt#reading-a-jws).
