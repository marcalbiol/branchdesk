---
name: branchdesk-task-analysis
description: "Use when a BranchDesk task (MAR-...), feature request, or roadmap area needs technical analysis, comparison with WebStorm, Fork and Sourcetree, and a Linear specification ready for another Codex model to implement. Not for implementing the application."
---

# BranchDesk — análisis técnico y preparación de tareas

## Roles y resultado

- **Analizador: GPT-6.2 Sol, razonamiento High.** Investiga, decide la solución propuesta y prepara Linear. No implementes código de producto ni hagas commits de implementación.
- **Ejecutor: GPT-6.0 Luna.** Recibe una tarea concreta de Linear y un contrato de implementación verificable. No se le pide repetir el análisis salvo si cambia la base, existe una contradicción o falta evidencia imprescindible.
- El modelo y el esfuerzo se eligen en Codex antes de cada sesión; esta skill no cambia el modelo por sí sola. Si no puedes comprobar el modelo activo, indica que no está verificado y no afirmes haber ejecutado Sol.
- Linear es la fuente de verdad: el entregable principal es el ticket actualizado o creado y su enlace. No guardes el análisis solo en un chat o un archivo local.

## 1. Seleccionar el alcance y comprobar la realidad

Entrada: uno o varios identificadores MAR, una feature propuesta, o un ámbito para descubrir mejoras.

1. Lee los AGENTS.md aplicables y consulta README.md, docs/roadmap.md, docs/testing.md, docs/desktop-baseline.md y análisis previos SOLO en lo relevante. Comprueba el repositorio marcalbiol/branchdesk, rama base y SHA efectivos, estado del árbol de trabajo, ramas/PR activos y tareas relacionadas. Nunca resetees ni toques trabajo ajeno.
2. En Linear verifica la conexión **mark**, workspace **branchdesk**, proyecto **Branchdesk** (https://linear.app/branchdesk/project/branchdesk-21a85ed7bc90/overview). Nunca uses la cuenta marcalbiol48 u otro proyecto por coincidencia del prefijo MAR. Obtén la descripción completa, estado, relaciones y avances; busca duplicados, aunque estén Done.
3. Inspecciona el flujo y código existente por rutas y símbolos concretos (React, IPC Tauri, Rust, Git CLI, pruebas). Distingue implementado en main, parcialmente implementado, en otra rama, planeado o desconocido. Una descripción de Linear no prueba que una feature exista; contrasta el código y, cuando aporte valor, el comportamiento de la app. Identifica módulos que reutilizar.
4. Si la tarea ya existe, enriquécela sin borrar criterios ni comentarios previos; si está terminada y funciona, no la reabras ni dupliques. Si descubres una carencia distinta y accionable dentro del alcance solicitado, crea un ticket enlazado. En una petición de investigación del roadmap, crea solo las mejoras justificadas, priorizadas, independientes y sin duplicados. Si es demasiado grande, descompón en incrementos integrables con dependencias explícitas.

## 2. Benchmark competitivo y decisión

Para cada funcionalidad de producto relevante, compara el mismo flujo de usuario en **JetBrains WebStorm, Fork y Atlassian Sourcetree**. Usa documentación oficial, changelogs, trackers de incidencias y, si hay acceso, observación directa de la UI en la versión examinada. Reutiliza evidencia reciente y pertinente de los análisis del proyecto antes de buscar de nuevo.

Por cada competidor: capacidad real, interacción (ruta, clics, atajos, estados), limitaciones/quejas respaldadas y oportunidad transferible a BranchDesk. Registra URL, fecha de consulta y versión o estado que puedas verificar. Distingue observaciones de inferencias y bugs históricos de limitaciones actuales. Si no hay datos fiables o la comparación no aplica (p. ej. un bug interno), márcalo y explica por qué; no inventes ni fuerces paridad.

Compara dos alternativas si cambian complejidad, rendimiento o UX. Recomienda una, con pros/contras y criterio de elección. Si falta una decisión de producto que cambia el resultado, propón un valor por defecto razonado y deja el ticket bloqueado si no puede resolverse sin Marc. No copies interfaces o código literalmente.

## 3. Filtro de producto y arquitectura

BranchDesk es un workspace Git **ligero**, Tauri 2 + React + Rust: revisión, ramas, worktrees, varios repos y proveedores, scripts y procesos explícitos. No es un IDE general. No añadir LSP, indexación/analítica semántica, autocompletado, debugger, exploración masiva de dependencias ni ejecución al abrir repos. IA de producto limitada a mensajes de commit y ayuda revisable en conflictos de merge, sin panel de chat o agentes autónomos; separa esto del flujo de agentes que desarrolla BranchDesk.

- Reutiliza vistas, IPC, adaptadores y componentes existentes; conserva estado por worktree, identidad inequívoca, cancelación/coalescencia si aplica, protecciones frente a respuestas A→B→A y límites de memoria/salida.
- API de hosting separada de Git local; cuenta, host y permisos explícitos, HTTPS, secretos en almacén del SO; no enviar a IA diffs/archivos sin acción explícita ni secretos. Para commits, propuesta editable basada en cambios preparados; para merges, propuesta de resolución revisada, nunca aplicar/commitear/push automáticamente.
- Sin nuevos servicios o dependencias pesadas si una alternativa local y bajo demanda resuelve el caso. Valora arranque, CPU/memoria en reposo, latencia, seguridad, coste de tokens y mantenimiento. No inventes métricas: base medida, objetivo propuesto, método y criterio de no regresión por separado.
- Si toca Git o filesystem, detalla validaciones de rutas/refs, cambios concurrentes, recuperación y confirmaciones. Si toca procesos, define cwd exacto, propiedad, parada, limpieza y separación por worktree. Si toca UI, describe interacción, estados, atajos, tema claro/oscuro, tamaños y accesibilidad.

## 4. Entregable obligatorio: especificación de Linear

Conserva el título y contenido existente salvo ajustes necesarios. Añade o actualiza una sección de análisis fechada; no crees tickets duplicados ni reemplaces evidencia/decisiones humanas. Usa Markdown con los apartados siguientes y contenido específico (no rellenar por rellenar).

### Análisis para implementación — fecha
**Base:** rama + SHA; entorno observado; enlaces a tareas/PR relacionados. **Estado:** LISTA PARA LUNA / BLOQUEADA / YA IMPLEMENTADA; razón.
**Objetivo y valor:** problema, usuario, flujo actual, resultado observable y prioridad razonada. Para bugs incluye reproducción y resultado actual/esperado.

### Referencias competitivas
| App | Flujo y hallazgo verificable | Lección para BranchDesk | Fuente/fecha |
|---|---|---|---|
| WebStorm | ... | ... | ... |
| Fork | ... | ... | ... |
| Sourcetree | ... | ... | ... |

### Alcance / fuera de alcance
Comportamientos incluidos y explícitamente excluidos, dependencias, restricciones y decisiones resueltas. Incluye versión/plataformas/proveedores cuando importe.

### Diseño propuesto
Solución elegida y alternativa descartada. Flujo de usuario paso a paso, vista/ubicación de controles, estados vacío/carga/error/éxito, persistencia, permisos, recuperación y fallback relevantes. Para interfaz, añade esquema textual breve o enlaza captura autorizada. Para cambios técnicos, concreta contratos IPC/API (entradas, salidas, errores, identidad), modelos de datos, migración si aplica y comportamiento frente a concurrencia.

### Plan de implementación para Luna
Lista ordenada de pasos pequeños, cada uno con ruta/símbolo existente a modificar o nuevo archivo propuesto, cambio concreto, dependencia y forma de comprobarlo. No inventes archivos o funciones: marca explícitamente los nuevos. Indica qué reutilizar y dónde no tocar. Si una tarea depende de otra, enlaza el identificador de Linear y el orden. No pegues código entero ni manuales de competidores; facilita decisiones y referencias para que Luna no investigue de nuevo.

### Criterios de aceptación
Checklist objetiva y verificable (Dado/Cuando/Entonces cuando ayude): caso normal, límites, cancelación/error, permisos y seguridad, aislamiento A→B→A cuando corresponda, persistencia, compatibilidad y rendimiento. Describe cómo comprobar cada criterio. Evita criterios vagos como "funciona bien" o "igual a WebStorm".

### Validación y cierre
- Pruebas a añadir/modificar (rutas existentes o propuestas), fixtures desechables, comandos enfocados concretos comprobados en package.json/docs y matriz mínima según el riesgo.
- Por tarea, pruebas afectadas y regresiones; revisión visual real cuando corresponda, pruebas nativas reales para Git/IPC/procesos. Marcar lo que no se pudo validar. No volver a ejecutar toda la suite local por defecto ni reducir cobertura.
- Antes de integrar: CI completo verde para el SHA exacto, importar evidencia con el flujo de AGENTS.md; si merge crea SHA nuevo, validar ese SHA. Leer resúmenes antes de logs; mirar logs detallados solo al fallar. No Done con CI fallido/pendiente, comprobaciones necesarias ausentes o cambios no integrados según el flujo del repositorio.
- Documentación/README a actualizar cuando cambie el comportamiento; presupuesto de performance y prueba comparativa si aplica.

### Handoff
**Modelo:** GPT-6.0 Luna (esfuerzo configurable por Marc). **Estimación:** S/M/L con riesgos e incógnitas concretas. **Listo cuando:** criterios comprobados, evidencia y estado integrados en Linear, sin cambios de alcance.
Incluye un prompt corto, por ejemplo:
> Ejecuta MAR-N en BranchDesk siguiendo su análisis de Linear. Comprueba la base actual y AGENTS.md; usa una rama/worktree de MAR-N. Implementa el plan y criterios, valida por riesgo, registra resultados y CI exacto en Linear. No repitas el benchmark salvo evidencia obsoleta/contradictoria ni amplíes alcance. Si el diseño no encaja en el código actual, detente en la discrepancia y devuelve una propuesta concreta.

## 5. Publicar y verificar

- Guarda el análisis en la **descripción del ticket en Linear** (no solo como comentario); preserva contexto anterior y relaciona tickets. Si una tarea nueva está lista, usa el estado pendiente apropiado del proyecto; para una existente en curso conserva el estado salvo decisión explícita. No marques Done por haberla analizado. Indica LISTA PARA LUNA en la descripción; no crees estados/labels nuevos sin autorización.
- Relee cada ticket escrito y verifica identificador, proyecto, descripción y relaciones. Si Linear no está disponible o el workspace no coincide, no escribas en otro sitio; devuelve el borrador y explica la sincronización pendiente.
- Cierra la sesión de Sol con una tabla breve: MAR, título, prioridad, estado de preparación, dependencias y enlace. Una línea por tarea. No ejecutes las implementaciones ni arranques agentes sin petición adicional. Luna debe recibir el ticket, no un transcript de investigación.

## Control de calidad antes del handoff

¿Existe y coincide el SHA? ¿Se ha comprobado que no está ya implementado o en otra rama? ¿Hay fuentes fechadas para cada comparación relevante? ¿La solución es ligera y concreta? ¿Luna puede saber exactamente qué tocar, qué probar y cuándo parar? ¿El ticket se guardó y verificó en el proyecto correcto? Si falta alguno, completa el análisis o marca el bloqueo con evidencia, sin fingir que está listo.
