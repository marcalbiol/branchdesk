# Branchdesk · resultados Cloud

## MAR-14 · validación Windows

El 30 de diciembre de 2026 se ejecutó el release Tauri con WebView2
159.0.4402.78, Windows 10.0.26300, Ryzen 7 7800X3D, 16 procesadores lógicos,
31,1 GiB de RAM, Git 2.56.0.windows.4 y Node 24.24.0. Se usaron perfiles
WebView2 y repositorios temporales, incluidos dos worktrees enlazados.

- A → B → A conservó los cambios y borradores de cada worktree. El staging
  modificó solo el índice de A y el commit se comprobó contra HEAD y el árbol
  limpio. Se rechazó una resolución obsoleta, se preparó la resolución nueva
  y se abortaron un merge y un rebase.
- Se verificaron el inicio del PTY, el redimensionado y la confirmación de
  cierre. La prueba Rust de PTY verificó también entrada y redimensionado.
- Se inspeccionaron Split e Inline con zoom real de WebView2 al 100 % y
  150 %. La relación de píxeles observada fue 1 y 1,5. No se modificó ni se
  verificó la escala física de pantalla de Windows.
- En 20 alternancias la mediana fue 425,33 ms y p95 440,91 ms. La medida
  incluye la interacción y las aserciones de Playwright. Tras 60 s de
  reposo, el grupo de siete procesos pasó de 533.159.936 a 504.651.776 bytes
  de working set y de 425.611.264 a 360.103.936 bytes privados. La CPU
  acumulada aumentó 0,516 s, equivalente al 0,86 % de un núcleo. El working
  set agregado puede contar páginas compartidas varias veces.
- La primera repetición agotó el tiempo de apertura de A. Se corrigió la
  creación de consolas de procesos Git en MAR-47 y el recorrido completo pasó
  después. La relación causal exacta con aquel timeout no se estableció.
- Pasaron 32 pruebas JS, 49 E2E, 40 pruebas Rust y el smoke Git local.
  El benchmark Rust manual pasó por separado. El build release fue correcto.
  Se abrió el selector nativo de carpetas. La herramienta de inspección no
  pudo activar su diálogo modal para completar la selección. La selección
  nativa y la escala física quedan para MAR-48.

El ensayo reproducible está en `tests/desktop/windows-p0.mjs`. Las muestras
y capturas locales se guardan en `.branchdesk/validation/MAR-14/`.
La guía usa WebView2 mediante CDP y un perfil aislado. El smoke anterior con
tauri-driver y msedgedriver no se ejecutó en este equipo.

## MAR-16 · validación de escritorio en Windows

El 30 de diciembre de 2026 se ejecutó el binario Tauri release con WebView2
159.0.4402.78 en Windows 10.0.26300, Ryzen 7 7800X3D y aproximadamente 31 GiB
de RAM. Se usaron repositorios temporales, Git 2.56.0 y Node 24.24.0.
El identificador y el permiso de zoom pertenecen solo a la configuración de prueba.

- Con 50.000 líneas dispersas se recorrieron Split e Inline, el plegado y la
  expansión. Se verificó el zoom real de WebView2 al 100 % y 150 % mediante
  la relación de píxeles observada.
- El diálogo mantuvo menos de 100 filas montadas. Se comprobó Tab y se
  seleccionó el primer cambio. Una modificación externa invalidó la selección
  anterior y dejó el índice intacto. Tras reabrir el diálogo, Git confirmó
  que solo la primera edición entró en el índice y el árbol conservó ambas.
- Con 1.000 líneas densas se verificó el aviso de diff incompleto y la
  apertura del diálogo con filas virtualizadas.
- En 60 segundos de interacción con el diff disperso y el diálogo se tomaron
  20 muestras. El heap JS tras GC forzado osciló entre 10.369.708 y
  10.492.456 bytes. La suma de working sets del proceso y sus descendientes
  osciló entre 443.514.880 y 461.185.024 bytes. Los bytes privados sumados
  oscilaron entre 275.693.568 y 361.082.880. La suma de working sets puede
  contar páginas compartidas más de una vez. Una ejecución corta con GC
  forzado no descarta fugas a largo plazo.

El informe y las capturas locales se generan en
`.branchdesk/validation/MAR-16/`. La prueba es reproducible con
`tests/desktop/tauri.perf.json` y `tests/desktop/large-diff.mjs`.

Base 149f2dc41f669b4e2ea6bee6241514b11a7497dc. Linux, Node 24.24.0, pnpm 11.25.0.
Aplicar el parche acumulativo una sola vez en una rama limpia de esa revisión.
Incluye la planificación y sustituye a v1, v2 y v3. No apilar los parches.

Sigue [la guía de Windows](windows-p0.md) para verificar el SHA, crear un worktree separado, aplicar branchdesk-p0-v4.patch y volver a la carpeta original sin perder cambios. La guía PowerShell se preparó en Linux y queda pendiente de ejecución en Windows.

## Revisión final v4

- Git real. Se reprodujo que preparar [ab].txt también preparaba a.txt. Se corrigieron stage y unstage con nombres literales. Se rechazan acciones sobre archivos que ahora son directorios o están en conflicto. Se verificaron las tres entradas sin fusionar y el contenido del archivo tras las acciones rechazadas. La comprobación y el comando Git son procesos separados. No hay garantía de atomicidad frente a otra aplicación que escriba exactamente entre ambos.
- Staging parcial. Los casos de 50.000 líneas dispersas y 1.000 densas comprueban también deshacer la selección, rechazar su repetición y conservar los cambios en disco. Las pruebas de resolución y rechazo de conflictos obsoletos pasan en el adaptador.
- Renderer. Se reprodujeron una selección restaurada fuera del filtro, contenido inicial tardío, una escritura terminada al volver a A y contenido de trabajo visible bajo el encabezado de índice. Los cuatro casos pasan con IPC simulado. Las 13 pruebas de cambio y las dos de diff grande se repitieron dos veces, 30 ejecuciones correctas. Los dos recorridos Git CLI también pasaron.
- Memoria. Prueba exploratoria temporal con Chromium 158, Vite y el fixture simulado de 50.000 líneas de large.spec.js. Cinco ciclos en Split e Inline. Al inicio, centro y final se contaron entre 24 y 42 filas montadas en 30 muestras. Tras solicitar GC en cada posición, Runtime.getHeapUsage.usedSize osciló entre 14.600.472 y 15.570.292 bytes. Se midió el heap JS del renderer. No se midieron picos, memoria total, uso sostenido ni el diálogo de staging parcial. El modelo completo sigue en memoria. La muestra corta no descarta fugas.
- Compilación final. pnpm exec tauri build --no-bundle --config tests/desktop/tauri.test.json terminó en Linux con perfil release optimizado. Incluye pnpm build. No se abrió la interfaz gráfica ni se generó un instalador. El smoke nativo, la latencia real, la memoria agregada y la validación Windows siguen pendientes. Se mantuvo el aviso de chunks de Vite y el aviso previo de sent en el test de PTY.

| Prueba | Base | Con cambios |
| --- | --- | --- |
| pnpm test | 15 pasan, 1 omitida | 21 pasan, 1 omitida (launcher Windows) |
| Playwright | 14 pasan | 29 pasan, IPC simulado o demo |
| pnpm build | pasa | pasa, aviso de chunks grandes |
| Git CLI offline y online | sin fixture | pasan ambos |
| Rust | error E0282 al compilar perfiles de terminal en Linux | 32 pasan, benchmark manual aparte |
| Cargo build | sin medir | perfil dev correcto en v3 y release Linux correcto en v4 |
| WebDriver | sin sesión gráfica | pendiente por restricción de sockets Unix |

El CDN de Playwright devolvió 403 y faltaba el ejecutable del sistema. Se usó
Chromium 158.0.8127.0 de @sparticuz/chromium fuera del proyecto, con una copia
temporal de playwright.config.js que fija use.launchOptions.executablePath y
dos workers. No se modificaron dependencias. El smoke de escritorio solo pasó
la comprobación de sintaxis. Véase [lista Windows](testing.md#windows-checklist).

## Tercera entrega · PERF-02 y PERF-03

En Git 2.56.1 se midió la acción status del adaptador Rust con tres remotos locales, un archivo sin seguimiento y una rama activa sin upstream. Cada ronda incluye un calentamiento y 20 muestras. Se compara una ronda de v2 instrumentada con el intervalo observado en tres rondas finales de v3. Las referencias indicadas son ramas adicionales. El contador registra invocaciones directas de Git desde el adaptador.

| Archivos y ramas | Comandos v2 → v3 | Mediana v2 → v3 en ms | p95 v2 → v3 en ms |
| --- | --- | --- | --- |
| 10 y 2 | 10 → 6 | 13,01 → 7,32–7,85 | 15,11 → 7,62–8,79 |
| 3.000 y 2.000 | 10 → 6 | 24,61 → 21,24–24,93 | 28,40 → 21,78–27,52 |

Se reducen las invocaciones un 40 % en este caso. La mediana del repositorio grande varía y una ronda superó la base. Son tiempos del adaptador en desarrollo. No miden latencia de escritorio ni garantizan una ganancia en otros equipos.

- Se obtienen raíz y directorio Git por worktree en una consulta y se agrupan las URL de fetch. Los formatos dudosos usan consultas individuales. Se siguen leyendo refs, índice, upstream y archivos sin seguimiento en cada status. No hay caché persistente de Git ni cambios de configuración del usuario.
- Se compararon resultados con Git CLI ante modificaciones externas, cambios simultáneos en índice y árbol, URL de push distinta, varias URL de fetch, detached HEAD, rama sin commits, upstream y worktrees enlazados con marcadores de operación independientes.
- La UI recuerda en memoria hasta ocho resúmenes por ruta. Durante la apertura se identifica el último dato conocido. Solo se guardan nombre, rama y número de cambios en el resumen. El proyecto activo conserva sus acciones hasta que Git confirma el nuevo. Un error invalida el resumen. Las aperturas concurrentes idénticas comparten la solicitud.
- La revisión de v2 reprodujo un fallo de staging con un status anterior en vuelo. Tras escribir se inicia una lectura independiente y se descarta la respuesta antigua. También se limpian la selección del historial y el destino de comparación al cambiar de proyecto. Las nueve pruebas de cambio y las dos de diffs grandes se repitieron dos veces, 22 ejecuciones correctas con IPC simulado.
- Pendientes de P0 quedan el smoke gráfico en Windows, métricas release, invalidación selectiva por eventos, cancelación de procesos y pruebas con fetch lento. La caché solo anticipa un resumen. No se reutilizan contenidos ni índices para ejecutar acciones. P1 sigue pendiente.

## Primera entrega · diff

Las tres regresiones nuevas de Node fallaron primero en la base. Hipótesis
confirmada para ediciones dispersas, el límite de la matriz descartaba el contexto.
Resultados de node scripts/diff-bench.mjs en una ejecución por versión.

| Líneas | Filas antes → después | Cambiadas antes → después | Mediana de cálculo ms |
| --- | --- | --- | --- |
| 10.000 | 19.981 → 10.000 | 19.962 → 2 | 5,94 → 3,70 |
| 50.000 | 99.981 → 50.000 | 99.962 → 2 | 17,72 → 21,73 |

La precisión mejora en ambos casos. El cálculo de 50k tardó más en esta muestra.
No se midió latencia de UI. El test de navegador verifica el DOM al inicio y
al final.

## Segunda entrega

- PERF-01. La nueva regresión falló al tratar como cambios las líneas compartidas dentro de una región densa. Ahora se indica el límite alcanzado y se ocultan las filas inciertas en ambas vistas. Se rechaza construir un parche simulado incompleto. El adaptador Rust verifica con Git real selección, rechazo de parche obsoleto y conservación del árbol de trabajo en 50.000 líneas dispersas y 1.000 densas. No se afirma alineación exacta más allá del presupuesto.
- PERF-03. Antes del cambio fallaron apertura tardía, status e historial A → B → A. El contenido inicial ya pasaba. También se reprodujo un historial de apertura que sobrescribía un refresco más reciente. Se separan las solicitudes de apertura de las sesiones activas y se ordenan las lecturas de historial. Las seis pruebas de switch.spec.js pasan con IPC simulado. Quedan caché de snapshots por worktree, cancelación del trabajo en curso y validación en escritorio. No se avanzó a PERF-02 ni P1.
- Linux. Rust y Cargo 1.101.0 instalados por rustup en el espacio de trabajo. Paquetes Debian trixie descargados y extraídos en el directorio de usuario, con WebKitGTK 2.52.6 y GTK, sin instalación del sistema. Se tipó el vector de perfiles de shell para resolver E0282. Pasaron pnpm test:native y cargo build --locked --manifest-path src-tauri/Cargo.toml. Queda un aviso previo de asignación a sent en el test PTY.
- Se compiló tauri-driver 2.2.0 y se extrajo WebKitWebDriver. Sin DISPLAY, Xvfb no pudo abrir sockets locales. Un bind AF_UNIX en una carpeta temporal devolvió EPERM. En v2 no se ejecutó el flujo gráfico, instalador ni build release. Seguir docs/testing.md en Windows.
