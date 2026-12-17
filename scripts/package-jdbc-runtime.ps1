param()

$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path.TrimEnd('\')
$repoPrefix = "$repoRoot\"
$bridgeDir = Join-Path $repoRoot 'jdbc-bridge'
$resourceRoot = Join-Path $repoRoot 'app\src-tauri\resources\jdbc'
$runtimePath = Join-Path $resourceRoot 'jre'
$stagingPath = Join-Path $resourceRoot ".jre-staging-$PID"

function Assert-RepoPath([string]$Path) {
    $absolutePath = [System.IO.Path]::GetFullPath($Path)
    if (-not $absolutePath.StartsWith($repoPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "La ruta de salida queda fuera del repositorio: $absolutePath"
    }
    return $absolutePath
}

$runtimePath = Assert-RepoPath $runtimePath
$stagingPath = Assert-RepoPath $stagingPath
$javaHome = $env:JAVA_HOME
if ([string]::IsNullOrWhiteSpace($javaHome)) {
    throw 'Configura JAVA_HOME con un JDK Temurin 21 para generar el runtime incluido.'
}

$java = Join-Path $javaHome 'bin\java.exe'
$jlink = Join-Path $javaHome 'bin\jlink.exe'
if (-not (Test-Path -LiteralPath $java) -or -not (Test-Path -LiteralPath $jlink)) {
    throw "JAVA_HOME no apunta a un JDK completo: $javaHome"
}
$javaVersion = Get-Content -LiteralPath (Join-Path $javaHome 'release') |
    Where-Object { $_ -match '^JAVA_VERSION=' } | Select-Object -First 1
if ($javaVersion -notmatch '^JAVA_VERSION="21(?:\.|")') {
    throw "Se requiere JDK 21; se encontró $javaVersion"
}

Push-Location $bridgeDir
try {
    & .\mvnw.cmd -q test package
    if ($LASTEXITCODE -ne 0) { throw 'Falló la compilación o las pruebas del puente JDBC.' }
}
finally {
    Pop-Location
}

New-Item -ItemType Directory -Path $resourceRoot -Force | Out-Null
if (Test-Path -LiteralPath $stagingPath) {
    Remove-Item -LiteralPath $stagingPath -Recurse -Force
}

$modules = 'java.base,java.desktop,java.logging,java.management,java.naming,java.sql,java.sql.rowset,java.xml,jdk.crypto.ec,jdk.localedata,jdk.security.jgss,jdk.unsupported'
& $jlink --add-modules $modules --include-locales=en,es --strip-debug --no-header-files --no-man-pages --compress=zip-6 --output $stagingPath
if ($LASTEXITCODE -ne 0) { throw 'Falló la generación del runtime Java reducido.' }

if (Test-Path -LiteralPath $runtimePath) {
    Remove-Item -LiteralPath $runtimePath -Recurse -Force
}
Move-Item -LiteralPath $stagingPath -Destination $runtimePath
Copy-Item -LiteralPath (Join-Path $bridgeDir 'target\openpl-jdbc-bridge.jar') -Destination (Join-Path $resourceRoot 'openpl-jdbc-bridge.jar') -Force
Copy-Item -LiteralPath (Join-Path $repoRoot 'docs\third-party-notices.md') -Destination (Join-Path $resourceRoot 'THIRD-PARTY-NOTICES.txt') -Force

$bundledJava = Join-Path $runtimePath 'bin\java.exe'
$process = New-Object System.Diagnostics.Process
$process.StartInfo.FileName = $bundledJava
$process.StartInfo.Arguments = '-version'
$process.StartInfo.UseShellExecute = $false
$process.StartInfo.RedirectStandardError = $true
$process.StartInfo.RedirectStandardOutput = $true
[void]$process.Start()
$null = $process.StandardError.ReadToEnd()
$null = $process.StandardOutput.ReadToEnd()
$process.WaitForExit()
if ($process.ExitCode -ne 0) { throw 'El runtime JDBC generado no pudo iniciar Java.' }
Write-Output "Runtime JDBC Thin listo en $resourceRoot"
