# MockSap · Angular

Desde esta carpeta ejecuta:

```powershell
npm.cmd ci
npm.cmd start
```

Abre <http://localhost:4200>. El proxy de desarrollo reenvía `/api` a Spring Boot en el puerto 8080. Consulta la [guía de desarrollo](../mocksap/DESARROLLO.md) para iniciar el backend.

La pantalla de cuenta requiere una sesión. El access token se conserva en memoria y se recupera al recargar mediante la cookie de refresh.

```powershell
npm.cmd test -- --watch=false
npm.cmd run build
```
