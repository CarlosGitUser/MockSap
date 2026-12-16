# Excepciones HTTP

Las excepciones que llegan a Spring MVC se convierten a JSON con el mismo estado HTTP en el cuerpo:

```json
{"status":404,"message":"Usuario no encontrado"}
```

## Uso

Lanza la excepción desde el servicio; no necesitas capturarla en el controlador:

```java
throw new ResourceNotFoundException("Usuario no encontrado");
throw new UserAlreadyExistsException("El nombre de usuario ya está registrado");
```

| Excepción | Estado HTTP |
| --- | --- |
| `InvalidTokenException` | 401 |
| `ResourceNotFoundException` | 404 |
| `SelfConversationException` | 400 |
| `UserAlreadyExistsException` | 409 |

El constructor `ResourceNotFoundException(code, message)` y `getCode()` siguen disponibles. El código se conserva en Java; el JSON mantiene únicamente `status` y `message`.

## Agregar un error

Extiende `ApiException` con un estado fijo y un mensaje público. El handler detecta automáticamente cualquier subclase:

```java
public class ConversationClosedException extends ApiException {
    public ConversationClosedException() {
        super(HttpStatus.CONFLICT, "La conversación está cerrada");
    }
}

// En el servicio:
throw new ConversationClosedException();
```

También puedes lanzar `new ApiException(HttpStatus.BAD_REQUEST, "Mensaje público")` para un caso puntual. Solo acepta estados 4xx/5xx y mensajes no vacíos. No agregues `@ResponseStatus` ni un nuevo método al handler.

## Otros errores

- `@Valid`: 400 con los campos y sus mensajes de validación, sin sus valores rechazados.
- Restricciones de parámetros MVC y `ConstraintViolationException`: 400 con el nombre del campo/parámetro y su mensaje. Si falla la validación de un valor retornado por MVC, responde 500 con mensaje genérico.
- JSON malformado, parámetros inválidos y restricciones de entrada: 400 con mensaje genérico.
- Credenciales inválidas (`AuthenticationException`): 401; permisos insuficientes (`AccessDeniedException`): 403.
- Errores MVC: conservan estado y encabezados originales, por ejemplo 404, 405 con `Allow`, y 415.
- `ResponseStatusException`: conserva estado y motivo público para 4xx; oculta el motivo para 5xx.
- Errores inesperados: 500 con mensaje genérico y detalle registrado en el servidor.

Los mensajes de `ApiException`, los motivos 4xx de `ResponseStatusException` y los mensajes de validación son públicos: no incluyas secretos ni detalles de infraestructura.

## JWT y Spring Security

`SecurityErrorHandler` implementa `AuthenticationEntryPoint` y `AccessDeniedHandler` y serializa `ApiErrorResponse` con el `ObjectMapper` de Spring. `SecurityConfig` lo conecta a Spring Security y al filtro JWT.

| Caso | Estado | Mensaje |
| --- | --- | --- |
| Ruta protegida sin autenticación | 401 | Es necesario autenticarse para realizar esta acción. |
| JWT inválido o expirado | 401 | El token de acceso es inválido o ha expirado. |
| Usuario autenticado sin permisos | 403 | No tienes permiso para realizar esta acción. |

El JWT inválido conserva el encabezado `WWW-Authenticate: Bearer error="invalid_token"`. No se devuelve el token ni el detalle de la excepción.

## Campos inválidos en login y registro

Los controladores usan `@Valid` con restricciones declaradas en el DTO. El handler `handleMethodArgumentNotValid` reúne los errores en `message`, ordenados por campo y sin duplicados; el contrato sigue teniendo solo `status` y `message`.

Por ejemplo, `POST /auth/login` con `{}` devuelve HTTP 400:

```json
{
  "status": 400,
  "message": "Validación fallida: password: La contraseña es obligatoria; username: El usuario es obligatorio"
}
```

En login, usuario y contraseña son obligatorios y no pueden contener solo espacios. En registro, además, el usuario requiere entre 3 y 64 caracteres, la contraseña al menos 4 y `displayName` no puede estar vacío. Para nuevos campos usa una restricción con mensaje público, por ejemplo `@NotBlank(message = "El nombre es obligatorio")`, y `@Valid` en el argumento del controlador.

WebSocket y los controladores que devuelven directamente una respuesta de error no pasan por estos handlers. Sus respuestas actuales permanecen iguales.

## Verificación

Con JDK 21, desde la raíz del repositorio:

```powershell
mvn -f mocksap/pom.xml -Dtest=GlobalExceptionHandlerTests test
mvn -f mocksap/pom.xml '-Dtest=SecurityErrorHandlerTests,AuthValidationTests' test
mvn -f mocksap/pom.xml test
```

Las pruebas del handler, de filtros de seguridad y de validación no necesitan base de datos. La suite de integración existente requiere Docker para iniciar PostgreSQL con Testcontainers.
