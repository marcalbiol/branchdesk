# Branchdesk — análisis de producto y rendimiento

**Fecha:** 30/12/2026 · **Base revisada:** `149f2dc41f669b4e2ea6bee6241514b11a7497dc` (`main`).

## 1. Visión de producto

**Un centro de trabajo Git y ejecución para desarrolladores, no otro IDE.** Mantener la comodidad del panel de control de versiones y de Run de WebStorm sin indexar código, resolver tipos ni cargar proyectos para autocompletado. Abrir múltiples repositorios y servicios, saltar de contexto y ejecutar aplicaciones sin reconstruir el entorno mental o técnico.

El flujo que debe definir el producto: elegir un workspace → ver ramas/cambios/PRs → cambiar a un worktree o crear otro → arrancar frontend, API y dependencias con un perfil → revisar cambios → commit/PR. Cada repositorio mantiene su estado, y cada worktree mantiene sus propias rutas y procesos. El usuario puede seguir editando en WebStorm, VS Code u otro editor.

La base actual ya tiene grupos por namespace remoto y varios proyectos por grupo; contexto por proyecto; acciones Git, staging por línea, historial, stash, rebase interactivo, editor de conflictos y terminal PTY con pestañas. No se propone reimplementar esas funcionalidades. El [README](README.md) y el [roadmap](roadmap.md) ya anticipan ejecución y conectores; aquí se concreta qué construir y cómo medirlo.

## 2. Evidencia de mercado: incidencias reales

La muestra es cualitativa, no una encuesta ni una clasificación por número de usuarios. Reportes antiguos pueden haber sido resueltos; se usan como señales de diseño y regresiones que conviene evitar. Se contrastaron además las capacidades recientes de Fork y WebStorm.

| Señal | Fuente original | Requisito derivado |
|---|---|---|
| Sourcetree pierde fluidez al operar con muchos cambios/refrescos y al navegar por historias con miles de ramas. | [SRCTREE-6538](https://jira.atlassian.com/browse/SRCTREE-6538), [SRCTREEWIN-14638](https://jira.atlassian.com/browse/SRCTREEWIN-14638), [SRCTREEWIN-13842](https://jira.atlassian.com/browse/SRCTREEWIN-13842) | Status incremental, paginación, menús inmediatos, trabajo en segundo plano y virtualización. |
| Sourcetree solicita grupos de repositorios, acciones de grupo y refresco independiente. | [SRCTREEWIN-13883](https://jira.atlassian.com/browse/SRCTREEWIN-13883), [SRCTREE-7732](https://jira.atlassian.com/browse/SRCTREE-7732), [SRCTREEWIN-6104](https://jira.atlassian.com/browse/SRCTREEWIN-6104) | Workspaces definidos por el usuario, no solo por host; fetch por grupo y políticas por repo. |
| Sourcetree ha tenido problemas al restaurar ventanas/pestañas y listar repositorios de cuentas o workspaces compartidos. | [SRCTREE-8137](https://jira.atlassian.com/browse/SRCTREE-8137), [SRCTREE-5364](https://jira.atlassian.com/browse/SRCTREE-5364), [SRCTREE-7806](https://jira.atlassian.com/browse/SRCTREE-7806) | Restauración completa, selector de identidad y descubrimiento paginado por proveedor. |
| Fork: usuarios con muchos repos buscan actualizar un grupo y automatizar el arranque de su entorno. | [TrackerWin #2140](https://github.com/fork-dev/TrackerWin/issues/2140), [Tracker #2104](https://github.com/fork-dev/Tracker/issues/2104) | Operaciones de grupo con resultados por repo, CLI y perfiles ejecutables. Fetch no equivale a Pull. |
| Fork: crear/descubrir worktrees, filtros y jerarquía de navegación. | [#2544](https://github.com/fork-dev/Tracker/issues/2544), [#2555](https://github.com/fork-dev/Tracker/issues/2555), [#2565](https://github.com/fork-dev/Tracker/issues/2565) | Crear rama+worktree en una acción, navegación/filtros consistentes y estado de procesos. |
| Fork: problemas de identidad SSH o variables PATH de hooks/comandos. | [#2142](https://github.com/fork-dev/Tracker/issues/2142), [#1227](https://github.com/fork-dev/Tracker/issues/1227), [#2617](https://github.com/fork-dev/Tracker/issues/2617) | Usar Git y credenciales del sistema; diagnóstico de shell, PATH y permisos por cuenta, sin almacenar secretos en config. |
| WebStorm: carga de proyectos TS y reindexación ralentizan proyectos grandes (hay ejemplos Angular/NestJS). | [WEB-72792](https://youtrack.jetbrains.com/issue/WEB-72792), [WEB-76899](https://youtrack.jetbrains.com/issue/WEB-76899), [WEB-53914](https://youtrack.jetbrains.com/issue/WEB-53914) | No LSP, análisis semántico, indexado masivo ni vigilancia de dependencias del editor. Leer solo los metadatos necesarios. |
| JetBrains: cambios de worktree, agentes paralelos y reutilización de configuraciones. | [IJPL-240212](https://youtrack.jetbrains.com/issue/IJPL-240212), [IJPL-192852](https://youtrack.jetbrains.com/issue/IJPL-192852), [IJPL-240172](https://youtrack.jetbrains.com/issue/IJPL-240172) | Worktree como entidad de primer nivel, perfiles heredables y preparación explícita sin copiar secretos indiscriminadamente. |

**Competencia actual:** [Fork release notes Windows](https://git-fork.com/releasenoteswin) ya incluye cambio de workspaces, creación de worktrees, herencia de configuraciones y selector del proveedor de PR. [Fork Mac](https://git-fork.com/releasenotes) también tiene workspaces y comandos. [WebStorm worktrees](https://www.jetbrains.com/help/webstorm/use-git-worktrees.html) ya permite incluir archivos locales y ejecutar scripts de preparación. [Run Anything](https://www.jetbrains.com/help/webstorm/running-anything.html), [npm tool window](https://www.jetbrains.com/help/webstorm/npm-tool-window.html) y [multi-launch](https://www.jetbrains.com/help/webstorm/run-debug-multiple.html) son patrones útiles, no carencias de WebStorm. La diferenciación no es tener cada función aislada, sino unificarla en una app rápida, agnóstica al proveedor y sin editor pesado.

## 3. Roadmap recomendado

### P0 — Confianza y rendimiento, antes de ampliar superficie

- Completar E2E nativo del punto 4 de la lista actual. Fixtures clonados a revisiones fijas, remotos locales y estado Git real comprobado. No escribir en repositorios públicos de prueba. Verificar Windows primero y después Linux/macOS.
- Añadir benchmark reproducible y presupuestos de latencia/memoria; corregir el diff de gran tamaño, concurrencia de cambio de proyecto y estados obsoletos. Véase sección 4.
- Convertir operaciones costosas en tareas observables, cancelables cuando resulte seguro, sin congelar navegación. Registrar contexto y resultado; no presentar éxito sin comprobar Git. Preservar recuperación para operaciones de historial.

### P1 — Workspace libre y cambio de contexto

- Crear workspaces con nombre, icono/color y favoritos que agrupen repos por finalidad (p.ej. Hartmann, Mythros, personales). Un repositorio puede pertenecer a varios workspaces independientemente de proveedor. Conservar también vista por host/namespace actual.
- Dashboard de repos: rama, upstream, sucio/limpio, ahead/behind, operaciones en curso, procesos, última actualización. Persistir pestañas/paneles, borradores y rutas por proyecto/worktree. Cambiar con Ctrl+P o paleta Ctrl+K existente, favoritos, filtro y recientes.
- Fetch seleccionado o de todo el workspace, concurrencia acotada, resultado individual y reintento; pull grupal solo explícito, `--ff-only`, omitiendo sucios/divergidos y mostrando por qué. Nunca mezclar ni hacer push global silencioso.
- Worktrees en primer nivel: crear rama y worktree desde una base, abrir existente en vez de checkout conflictivo, mostrar rama, ubicación, dirty state, bloqueos y procesos. Preparación opt-in mediante lista de archivos no versionados que el usuario seleccione y scripts revisables. Al borrar, bloquear si hay procesos/cambios salvo resolución explícita; reparar/rastrear ausentes. [Git worktree](https://git-scm.com/docs/git-worktree).

**Aceptación:** workspace de tres repos de hosts distintos; cambio A→B→A durante un fetch evita estado cruzado; reinicio restaura vistas sin ejecutar scripts; worktree nuevo inicia desde base exacta y conserva independencia.

### P1 — Ejecutar como WebStorm, sin su motor de análisis

- Run Configurations: detectar `scripts` de `package.json` elegido (npm/pnpm/yarn/bun) y comandos configurables para Go, Python, Rust, Maven, PowerShell, Docker Compose. No recorrer todo el repo ni instalar dependencias al abrir. Para monorepos, seleccionar manifiestos o leer metadatos de workspace de forma acotada.
- Perfil con nombre, ejecutable/argumentos, directorio relativo, shell/runtime, entorno y variables no sensibles, secretos referenciados al almacén local; plantillas por proyecto, compartidas entre worktrees con overrides específicos (config local frente a config versionable). Ejecutar solo tras acción explícita; repositorios nuevos requieren confianza para scripts/importación. No ejecutar código ni hooks extra al abrir una carpeta.
- Process Manager independiente de la vista del terminal: iniciar, detener, reiniciar, salida, código de salida, duración y proyecto/rama visible. Usar control de árbol de procesos adecuado por SO; no matar servicios ajenos al detectar puerto ocupado. Separar "detener" de "ocultar" y mostrar servicios que siguen corriendo al cambiar de contexto.
- Perfiles compuestos: arrancar frontend Angular, API NestJS y Docker Compose en paralelo o con dependencias y chequeo de disponibilidad. Enlaces locales, selección de `.env`/entorno, asignación explícita de puertos por worktree, aviso de conflictos. Poder abrir el navegador o editor elegido sin cerrar Branchdesk.

**Aceptación:** arrancar dos servicios desde un perfil; cambiar de repo sin perderlos; volver y ver logs; detener uno y sus hijos sin afectar el otro; probar argumentos con espacios, Windows/Linux/macOS, errores de PATH y puertos ocupados. No copiar `.env` ni secretos automáticamente.

### P2 — GitHub, Bitbucket y Gitea (arquitectura multi-provider)

- Separar operaciones Git locales (funcionan con cualquier remoto válido por SSH/HTTPS y Git del sistema) de APIs de plataforma. Adaptadores Rust con capacidad declarada: repos/clone URLs, PRs/reviews, estado CI, enlaces a la web; sin asumir que todos exponen las mismas acciones.
- Identidad por instancia+cuenta+protocolo: GitHub personal/corporativo, Bitbucket Cloud, Gitea/Forgejo self-hosted con URL base y certificado validado. Distinguir GitHub Enterprise y Bitbucket Data Center como variantes futuras. Los tokens API y las credenciales Git son diferentes; usar almacén del SO, permisos mínimos, OAuth cuando aplique, no secretos en logs o configuración compartida.
- Fase A: alta de cuentas, comprobación de permisos y conexión, repos paginados, selección de host remoto, clone y enlace PR web. Fase B: inbox de PRs pendientes, diff/revisión y estado CI de solo lectura inicial. Fase C: crear PR, feedback, aprobar/merge solo explícitos con políticas del servidor. Rate limits, expiración, reconexión y degradación offline.
- APIs de referencia: [GitHub PR](https://docs.github.com/en/rest/pulls/pulls), [GitHub checks](https://docs.github.com/en/rest/checks/runs), [Bitbucket PR](https://developer.atlassian.com/cloud/bitbucket/rest/api-group-pullrequests/), [Pipelines](https://developer.atlassian.com/cloud/bitbucket/rest/api-group-pipelines/), [Gitea API](https://docs.gitea.com/development/api-usage). Validar capacidades contra la versión de cada instancia.

### P3 — Automatización de agentes y pulido Git

- Acciones de workspace/worktree por CLI: abrir, seleccionar, crear worktree, lanzar perfil, consultar estado. Integración opcional con Codex/Claude Code a través de su CLI ya instalada, sin indexar/reanalizar código, sin transmitir secretos y sin ejecutar automáticamente. Etiquetas "en trabajo", "listo para revisar", rama y proceso asociado; abrir diff y PR desde la misma vista.
- Historial de operaciones con comandos saneados y recuperación; favoritos de ramas y filtros persistentes; submódulos, LFS, Git Flow, vista previa binaria y búsqueda de commits. WebStorm o editor externo para edición real, Monaco solamente para revisión/resolución. Evitar Git rewrite automático, editor general, LSP, marketplace de plugins o microservicios prematuros.

## 4. Auditoría de rendimiento del código actual

Revisión estática de `main` y prueba puntual de la función `diffRows` en Linux x86_64 con Node 24.24.0. No se ejecutó el binario nativo de Windows ni se compararon aplicaciones competidoras instaladas. No se afirma ninguna mejora cuantitativa del cliente completo.

### Aspectos positivos a conservar

- `main.rs` usa `spawn_blocking` para sacar Git del hilo asíncrono que atiende la UI (391–401), `GIT_OPTIONAL_LOCKS=0` en status (19–32) y una clave de historial basada en refs (173–211). `main.jsx` evita recargar log cuando la clave no cambia, omite polling en segundo plano/operación y aplica debounce de 250 ms a persistencia. Monaco y el terminal se cargan bajo demanda (18–19). El historial inicial está acotado a 100 commits.
- Ya hay tests Node, Rust y Playwright, y casos de conflictos y recuperación. No sustituir Git CLI por libgit2 de entrada: primero medir llamadas y conservar semántica/compatibilidad de Git, hooks y credenciales configuradas.

### Hallazgos y acciones

| ID | Evidencia actual | Mejora propuesta |
|---|---|---|
| PERF-01 | [`src/diff.js`](https://github.com/marcalbiol/branchdesk/blob/149f2dc41f669b4e2ea6bee6241514b11a7497dc/src/diff.js), 20–25: cuando el producto de tamaños supera 250.000, marca el tramo intermedio como todo borrado/añadido. [`src/main.jsx`](https://github.com/marcalbiol/branchdesk/blob/149f2dc41f669b4e2ea6bee6241514b11a7497dc/src/main.jsx), 29–47, renderiza y colorea todas las filas. | Prioridad crítica: usar hunks producidos por Git o un algoritmo acotado correcto (Myers/patience/histogram según pruebas); representar contexto plegable, listas virtualizadas, resaltado de filas visibles y cálculo fuera del hilo UI. Si el límite impide un resultado exacto, mostrar vista parcial explícita, no cambios falsos. No romper staging parcial. |
| PERF-02 | `main.rs` 125–132, 173–211: cada status resuelve root, consulta rama, todas las refs, remotos y URL por remoto, upstream y archivos; `changes()` enumera todos los untracked a 76–80. | Dividir status rápido (branch/worktree/cambios) y metadata de refs/remotos/graph. Cachear metadatos estables en Rust, invalidar por refs/index/config y eventos. Evaluar `status --porcelain=v2 --branch -z` solo tras tests equivalentes (rename, detached, upstream ausente, submodules). Evitar re-resolver root en lecturas ya registradas con validación de ruta segura. No modificar gitconfig del usuario automáticamente. |
| PERF-03 | `main.jsx` 114–159 y 208–231: polling cada 15 s, compara snapshots con `JSON.stringify`, solicita el diff seleccionado en refresco sin cambios; al abrir siempre espera status y vuelve a pedir log. El guard de path descarta algunas respuestas pero no identifica generaciones A→B→A, y aperturas concurrentes pueden resolver fuera de orden. | Cache de snapshot por identidad de worktree, TTL/estado fresco visible y cambio inmediato de UI; tokens de generación para datos/acciones; coalescer lecturas por worktree, no cargar contenidos/log si ocultos; watcher de archivos Git y cambios relevantes con debounce/fallback (rescan tras overflow), ignorar node_modules/build sin perder untracked visibles. |
| PERF-04 | `main.jsx` 85–88, 365, 386–395 y 424: recorre arrays repetidamente y materializa ramas y archivos, sin virtualización. `graph.js` usa búsquedas lineales de carriles. Rust log fija 100 commits, sin cursor. | Separar árbol de cambios, ramas, graph y paneles por estado independiente, memoizar contadores/filtrado por versión; virtualizar listas y graph, paginar por cursor estable, preservar posición al recibir refs nuevas. Medir antes de cambiar layout. |
| PERF-05 | `main.rs` 214–238 y `revisions.rs`: objetos/archivos completos en memoria y respuesta IPC; `main.rs` 19–32 usa `Command::output()`. | Inspeccionar tamaño y tipo antes de leer; para archivos grandes, hunks paginados/streaming y límites de memoria. Investigar `git cat-file --batch` para lecturas repetidas una vez medido el beneficio; preservar encoding/binarios y errores. |
| PERF-06 | `terminal.rs` 189–223 y `TerminalPanel.jsx` 10–42, 101–102: chunks de salida mediante eventos JSON y todas las pestañas tienen instancia xterm aunque estén ocultas. Portal persistente es funcional pero puede consumir al crecer. | Medir presión IPC y scrollback. Para alto caudal, evaluar Channels de Tauri (datos ordenados), batching, backpressure y buffer circular; lazy attach de vistas ocultas, límites y limpieza PTY. Mantener procesos independientes del panel y no perder datos silenciosamente. |
| PERF-07 | `main.jsx` 103–107 y `workspace.js` 9–12, 49–52: persiste el workspace completo serializado en localStorage. | Persistencia versionada por workspace/proyecto, escritura agrupada y diferencial; mantener cache RAM con LRU, no guardar historial/diffs enteros ni secretos. Medir tamaño/memoria antes de introducir una DB. |
| PERF-08 | `main.rs` entrega operaciones en workers y frontend tiene `busy` global (175–207); no se observa una cola nativa por repositorio/worktree. | Scheduler con lecturas coalescidas, límite global y serialización de escrituras Git por repositorio común (refs) y worktree (índice/archivos); no bloquear otros proyectos por red. Cancelar/ignorar lecturas obsoletas; no interrumpir una mutación sin estado de recuperación. |

Referencias técnicas: [Git status](https://git-scm.com/docs/git-status) explica coste de untracked y aceleradores opcionales; [cat-file batch](https://git-scm.com/docs/git-cat-file); [Tauri channels](https://v2.tauri.app/develop/calling-frontend/); [React performance tracks](https://react.dev/reference/dev-tools/react-performance-tracks). FSMonitor/untracked cache son opcionales, dependientes de entorno y deben validarse sin modificar ajustes de cada repo silenciosamente.

### Prueba puntual reproducible, antes de modificar código

Se generaron líneas únicas `const item_N = N;` y se cambió una o dos añadiendo un comentario. Tras 5 calentamientos, 20 ejecuciones; percentiles por orden de muestra. Esto mide **solo** `diffRows`, no IPC, DOM, resaltado ni WebView. La cardinalidad de filas demuestra el caso incorrecto aunque el tiempo puro sea bajo.

| Fixture | Cambios reales | Filas emitidas | Filas no `same` | p50 / p95 JS, ms |
|---|---:|---:|---:|---:|
| 10.000 líneas, cambio en índice 5000 | 1 | 10.000 | 1 | 0,84 / 4,87 |
| 10.000 líneas, cambios en índices 10 y 9990 | 2 | 19.981 | 19.962 | 1,31 / 5,10 |
| 50.000 líneas, cambios en índices 10 y 49.990 | 2 | 99.981 | 99.962 | 5,25 / 17,68 |

Reproducción desde raíz sin instalar paquetes (Node):

```js
// node --input-type=module
import {diffRows} from './src/diff.js';
import {performance} from 'node:perf_hooks';
for (const [n, edits] of [[10000,[5000]],[10000,[10,9990]],[50000,[10,49990]]]) {
  const a=Array.from({length:n},(_,i)=>'const item_'+i+' = '+i+';');
  const b=a.slice(); for(const i of edits)b[i]+=' // edit';
  const old=a.join('\n'), next=b.join('\n');
  for(let i=0;i<5;i++)diffRows(old,next);
  const samples=[]; let rows;
  for(let i=0;i<20;i++) {const t=performance.now(); rows=diffRows(old,next); samples.push(performance.now()-t);}
  samples.sort((a,b)=>a-b);
  console.log({n,edits,rows:rows.length,nonSame:rows.filter(r=>r.kind!=='same').length,p50:samples[9],p95:samples[18]});
}
```

### Presupuestos propuestos y pruebas de regresión

Medir primero una versión release nativa, no Vite/dev. Registrar versión OS, Git, CPU, RAM y disco, estado cold/warm, tamaño del repo y número de procesos. Usar Branchdesk, un monorepo público fijado a commit (p.ej. Angular/Nx) y fixtures sintéticos: 1k/10k/50k archivos, 1k/10k refs, 20 repos abiertos con y sin servicios, diff grande, Git externo modificando index/refs. Git CLI sirve de referencia de tiempo de disco/Git, no de render.

| Indicador | Objetivo inicial provisional (no medido aún) |
|---|---|
| Primer frame útil cold (release Windows, repos pequeño, disco local) | < 2 s p95; mostrar UI antes de cargar historial |
| Cambio workspace/proyecto caliente | < 150 ms p95 para pintar snapshot; estado real después, marcado si pendiente |
| Cambio de rama, archivos, filtros | respuesta visual < 100 ms p95; operación Git puede durar más, mostrar progreso |
| Status pequeño caliente | < 300 ms p95 o cerca de `git status` CLI + overhead documentado |
| Scroll y diff grande | mantener interacción, ningún montaje de 100k nodos; medir frames y tareas largas, contexto virtualizado |
| Idle | < 1% CPU agregado en máquina de referencia con repos quietos; red limitada a política opt-in |
| Memoria base | objetivo inicial < 200 MB PSS/RSS agregado según métricas del SO, proceso Tauri + WebView, sin procesos usuario; calibrar tras baseline |
| 20 repos inactivos y 100 cambios de contexto | memoria acotada, sin tendencia sostenida de crecimiento ni procesos/listeners huérfanos |

Medir tiempo de cola, Git, serialización, IPC y React por separado; timers de Rust y `performance.mark`/Profiler de React en build de profiling, sin guardar archivos/código/secretos en métricas. Automatizar tests de semántica (incluyendo comparación con Git) y benchmarks; al principio publicar resultados comparables, después gate orientativo de regresiones >15–20% p95 con hardware constante y repetición. No degradar exactitud por velocidad.

## 5. Orden práctico

1. E2E real y baseline; corregir PERF-01 y PERF-03 antes de nuevos flujos. Mantener objetivos de P0 como release gates.
2. Workspace y worktrees (P1) sobre el estado/cachés ya aislados.
3. Run Configurations con Process Manager; perfil compuesto después de ejecutar un comando de modo fiable.
4. Provider abstraction + GitHub/Bitbucket/Gitea de lectura; después PR/CI, escrituras graduales.
5. CLI de agentes y herramientas Git complementarias.

Cada entrega pequeña debe incluir aceptación, prueba de regresión y actualización de [testing](testing.md). No introducir una reescritura de stack, microservicios, indexador o un sistema de extensiones para perseguir velocidad. No publicar ni incorporar permisos/credenciales sin autorización. Las tareas concretas se agregan en [TODO 30/12](todo-2026-12-30.md).
