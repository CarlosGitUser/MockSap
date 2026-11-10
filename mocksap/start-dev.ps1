param(
    [string]$JavaHome
)

$ErrorActionPreference = 'Stop'
$previousJavaHome = $env:JAVA_HOME
Push-Location $PSScriptRoot
try {
    if (-not (Test-Path -LiteralPath '.env')) {
        throw 'Falta .env. Copia .env.example y configura JWT_SECRET antes de iniciar.'
    }

    $candidates = @($JavaHome)
    if (-not $JavaHome) {
        $candidates += $env:JAVA_HOME
        $candidates += @(Get-ChildItem 'C:\Program Files\Eclipse Adoptium', "$env:USERPROFILE\.jdks" -Directory -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName)
    }
    $selectedJdk = $candidates | Where-Object {
        $_ -and (Test-Path -LiteralPath (Join-Path $_ 'bin/java.exe')) -and
        (Test-Path -LiteralPath (Join-Path $_ 'release')) -and
        (Select-String -LiteralPath (Join-Path $_ 'release') -Pattern '^JAVA_VERSION="21[."]' -Quiet)
    } | Select-Object -First 1
    if (-not $selectedJdk) {
        throw 'No se encontro JDK 21. Usa .\start-dev.ps1 -JavaHome "ruta al JDK 21".'
    }
    $env:JAVA_HOME = $selectedJdk
    Write-Host "Usando Java: $selectedJdk"

    & docker compose up -d --wait db
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo iniciar PostgreSQL. Comprueba que Docker Desktop este abierto.' }

    # Una ruta corta evita problemas con sockets de Java en temporales de Windows.
    New-Item -ItemType Directory -Path 'target/tmp' -Force | Out-Null
    & .\mvnw.cmd spring-boot:run '-Dspring-boot.run.jvmArguments=-Djdk.net.unixdomain.tmpdir=target/tmp'
    if ($LASTEXITCODE -ne 0) { throw "El backend termino con codigo $LASTEXITCODE." }
}
finally {
    $env:JAVA_HOME = $previousJavaHome
    Pop-Location
}
