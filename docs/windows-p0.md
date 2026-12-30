# Branchdesk P0 v4 · revisión segura en Windows

## 1. Aislar el trabajo

Usa PowerShell 7.4 o posterior. Ejecuta cada bloque en orden y detente si hay un error. Descarga solo branchdesk-p0-v4.patch en Descargas, fuera del repositorio. Si la carpeta está redirigida, ajusta $patch. No apiles v1, v2 o v3.

Desde el repositorio de Branchdesk, comprueba el estado. Si hay trabajo local, cierra cualquier operación Git en curso de forma normal y conserva ese directorio intacto. Puedes empezar en otro clon limpio. No uses reset, clean ni stash automático. Estos comandos requieren una copia limpia situada en main y crean una segunda carpeta para la revisión. No actualizan main.

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$base = '149f2dc41f669b4e2ea6bee6241514b11a7497dc'
$patch = (Resolve-Path "$HOME\Downloads\branchdesk-p0-v4.patch").Path
$original = git rev-parse --show-toplevel
Set-Location $original
git status --short --branch
if (git status --porcelain) { throw 'Conserva esta copia y usa otra limpia' }
if ((git branch --show-current) -ne 'main') { throw 'Usa una copia limpia de main' }
if ((git rev-parse HEAD) -ne $base) { throw 'Revisar la base antes de aplicar' }
git remote get-url origin
git ls-remote origin refs/heads/main
Get-FileHash $patch -Algorithm SHA256
```

Comprueba que origin corresponde a marcalbiol/branchdesk y que el SHA remoto coincide con $base. Compara el hash del parche con el de la entrega. Si ha avanzado el remoto, detente para revisar la integración. Los nombres de rama y carpeta deben estar libres.

```powershell
$review = Join-Path (Split-Path $original -Parent) 'branchdesk-review-v4'
if (Test-Path $review) { throw 'Carpeta ocupada' }
git worktree add -b review/p0-v4 $review $base
Set-Location $review
if ((git rev-parse HEAD) -ne $base -or (git status --porcelain)) { throw 'Base inesperada' }
git apply --check --index $patch
git apply --index $patch
git diff --cached --check
git diff --cached --stat
git status --short
```

La aplicación deja los cambios preparados únicamente en el índice de revisión. Si falla el chequeo, no fuerces la aplicación. No hay que hacer push.

## 2. Validar en la carpeta de revisión

Requisitos locales: Git, Node 24, pnpm 11.25, Rust estable MSVC, Visual Studio Build Tools con desarrollo de escritorio C++ y SDK Windows, WebView2 y msedgedriver.exe compatible con la versión de Edge instalada. Usa una VM o una cuenta de prueba sin perfil personal de Branchdesk. Mantén la ubicación predeterminada de Cargo para target.

```powershell
git --version
node --version
pnpm --version
rustc --version
pnpm install --frozen-lockfile
pnpm test
pnpm test:native
node tests/desktop/git.mjs
pnpm exec playwright install chromium
pnpm test:e2e
pnpm build
node scripts/diff-bench.mjs
cargo test --locked --manifest-path src-tauri/Cargo.toml benchmark_status -- --ignored --nocapture
```

El benchmark se omite en la suite habitual. Con red, ejecutar además `node tests/desktop/git.mjs --online`. Solo lee GitHub y usa remotos bare locales para las escrituras. En caso de error, guarda la salida sin credenciales. Playwright usa la demo o IPC simulado.

## 3. Smoke nativo con perfil desechable

En la primera consola, instala tauri-driver si falta. Compila con la configuración de prueba. El perfil nuevo y la restricción de transporte solo se aplican en esta consola y sus procesos hijos. Anota la ruta de $review para la segunda consola.

```powershell
if (-not (Get-Command tauri-driver -ErrorAction SilentlyContinue)) {
  cargo install tauri-driver --locked
}
pnpm exec tauri build --no-bundle --config tests/desktop/tauri.test.json
Get-Item .\src-tauri\target\release\branchdesk.exe
$env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $env:TEMP ([guid]::NewGuid().ToString())
$env:GIT_ALLOW_PROTOCOL = 'file'
$review
tauri-driver --native-driver (Get-Command msedgedriver.exe).Source
```

En otra consola, abre la ruta de revisión impresa y ejecuta `node tests/desktop/smoke.mjs`. Comprueba que termina con código 0. La prueba restaura un repositorio temporal, pulsa Stage all, comprueba el índice, confirma un commit y comprueba HEAD y árbol limpio. Detén el driver con Ctrl+C en la primera consola. La apertura mediante selector nativo, los conflictos y el teclado se prueban aparte.

## 4. Ejercicio manual con dos worktrees desechables

En la primera consola, desde $review, crea datos de prueba independientes. Se usan rutas con espacios y un índice separado por worktree. Las escrituras se limitan al directorio temporal.

```powershell
$lab = Join-Path $env:TEMP ("Branchdesk " + [guid]::NewGuid())
$A = Join-Path $lab 'A'
$B = Join-Path $lab 'B'
git init -b main $A
git -C $A config --local user.name Fixture
git -C $A config --local user.email fixture@example.invalid
git -C $A config --local commit.gpgSign false
git -C $A config --local core.hooksPath (Join-Path $lab 'no-hooks')
git -C $A config --local core.autocrlf false
$lines = [string[]](0..49999 | ForEach-Object { "line $_" })
$large = Join-Path $A 'large.txt'
$dense = Join-Path $A 'dense.txt'
[IO.File]::WriteAllLines($large, $lines)
[IO.File]::WriteAllLines($dense, $lines[0..999])
git -C $A add -- large.txt dense.txt
git -C $A commit -m base
git -C $A worktree add -b topic $B
$lines[10] = 'first A'
$lines[49990] = 'last A'
[IO.File]::WriteAllLines($large, $lines)
$many = [string[]](0..999 | ForEach-Object { if ($_ % 2) { "line $_" } else { "edit $_" } })
[IO.File]::WriteAllLines($dense, $many)
[IO.File]::AppendAllText((Join-Path $B 'large.txt'), "only B`n")
$A
$B
$env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $lab 'profile'
Start-Process .\src-tauri\target\release\branchdesk.exe
```

- [ ] Abre A y B desde el selector. Escribe borradores diferentes. Alterna A → B → A rápidamente diez veces, también durante Refresh. Verifica ruta, rama, cambios, borrador y log. El resumen provisional debe desaparecer al abrir. A debe mostrar main y B topic. Comprueba `git -C $A status --short --branch` y lo mismo con $B.
- [ ] En A abre large.txt en Split e Inline. Solo deben aparecer sustituciones en las líneas 11 y 49991. Desplázate al final y vuelve, también al 150 % de escala. En dense.txt exige el aviso Partial diff sin cambios inventados.
- [ ] En large.txt usa Select lines. Selecciona la eliminación y adición del primer cambio. Pulsa Stage selected. Comprueba `git -C $A diff --cached -- large.txt` y `git -C $A diff -- large.txt`. El índice debe contener solo first A y el segundo diff solo last A. Cambia a Staged y deshaz las dos líneas con Unstage selected. El índice debe quedar limpio y las dos ediciones seguir en disco. El índice de B debe permanecer vacío.
- [ ] Reabre Select lines y, antes de aplicar, añade otra línea con `[IO.File]::AppendAllText($large, "external")`. Al aplicar la selección antigua espera rechazo. Verifica índice vacío y edición externa intacta. Repite Refresh durante staging y verifica que el contador coincide con Git.
- [ ] En un tercer repositorio temporal, crea dos commits divergentes que editen la misma línea. Haz merge, comprueba `git ls-files -u`, abre el lápiz y modifica el archivo externamente. Debe rechazarse la resolución obsoleta. Reabre, resuelve y verifica que no quedan entradas sin fusionar. Prueba también un segundo conflicto y su aborto. Nunca uses la copia del proyecto como fixture.
- [ ] Para rendimiento anota CPU, RAM, versión de Git y escala. En release realiza un calentamiento y 20 aperturas o alternancias por escenario. Mide desde el clic hasta que la rama y el diff correctos estén visibles. Ordena las muestras y registra mediana y p95 (posición 19). En el Administrador de tareas registra memoria del grupo Branchdesk y sus WebView2 y CPU tras 60 segundos en reposo. Repite tras 20 cambios de proyecto. No mezcles esas medidas con el benchmark del adaptador.

## 5. Volver a main conservando todo

Cierra la aplicación y el driver. Desde la primera consola:

```powershell
git -C $review status --short --branch
Set-Location $original
git branch --show-current
git status --short --branch
git worktree list
```

La carpeta original sigue en main. El worktree de revisión queda con sus cambios y sus archivos nuevos preparados, incluso si una prueba falló. No elimines esa carpeta ni la rama, ni uses reset o clean. Conserva $lab hasta revisar los resultados y cierra las consolas de prueba para descartar las variables temporales.
