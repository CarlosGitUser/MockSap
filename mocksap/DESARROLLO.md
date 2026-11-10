# Desarrollo local en Windows

Requisitos: Docker Desktop abierto y un JDK 21. El Maven Wrapper del repositorio descarga Maven y sus dependencias cuando sea necesario.

Desde esta carpeta ejecuta:

```powershell
.\start-dev.ps1
```

El script selecciona un JDK 21 instalado en Eclipse Adoptium o en la carpeta `.jdks` del usuario, inicia PostgreSQL con Docker Compose, espera a que este disponible y arranca Spring Boot. Tambien acepta una ruta explicita:

```powershell
.\start-dev.ps1 -JavaHome 'C:\ruta\al\jdk-21'
```

El `.env` local contiene la conexion a PostgreSQL y una clave JWT aleatoria. Git lo ignora. En otra instalacion, copia `.env.example` a `.env` y sustituye el marcador de `JWT_SECRET` por una clave Base64 aleatoria de 64 bytes. No cambies esa clave en cada arranque: los tokens firmados anteriormente dejarian de ser validos.

Comprueba el backend en <http://localhost:8080/api/actuator/health>; debe responder `status: UP`. La URL base de la API es `http://localhost:8080/api`.

## Frontend Angular

Con el backend en marcha y Node.js 24 instalado, abre otra terminal desde la raíz del repositorio.

```powershell
cd frontend
npm.cmd ci
npm.cmd start
```

Abre <http://localhost:4200>. El servidor de Angular reenvía `/api` al backend local. Crea una cuenta, recarga la página para comprobar que la sesión se restaura y usa **Cerrar sesión** para revocar el refresh token en PostgreSQL.

La cookie de refresh usa `Secure` por defecto. Los navegadores modernos permiten esta cookie en `localhost`. Para un entorno de pruebas local que requiera HTTP fuera de `localhost`, puedes configurar `AUTH_COOKIE_SECURE=false` en el `.env` del backend. En producción, sirve Angular y `/api` bajo el mismo origen HTTPS. Si haces solicitudes directas al backend desde otro origen autorizado, configura `AUTH_ALLOWED_ORIGINS` con la lista de orígenes exactos separados por comas.

Desde `frontend`, ejecuta `npm.cmd test -- --watch=false` para probar la recuperación de sesión y `npm.cmd run build` para generar la compilación de producción.

Para detener el backend usa Ctrl+C en su terminal. PostgreSQL conserva los datos en el volumen de Compose. Para detenerlo ejecuta `docker compose stop db`.

En IntelliJ configura Project SDK y Maven Runner con JDK 21 y usa esta carpeta (`mocksap`) como Working directory para que Spring encuentre `.env`. Si aparece `Unable to establish loopback connection`, agrega `-Djdk.net.unixdomain.tmpdir=target/tmp` a las VM options; el script prepara esa carpeta automaticamente.

Las pruebas de integracion requieren Docker y crean su propio PostgreSQL mediante Testcontainers. Con JAVA_HOME apuntando al JDK 21, ejecuta:

```powershell
New-Item -ItemType Directory -Path target/tmp -Force | Out-Null
.\mvnw.cmd test '-DargLine=-Djdk.net.unixdomain.tmpdir=target/tmp'
```
