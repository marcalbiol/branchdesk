# Línea base de escritorio en Windows

## Reproducir

Compila el release de Tauri con `pnpm exec tauri build --no-bundle`. Ejecuta
`node tests/desktop/windows-baseline.mjs 4` y después
`node tests/desktop/windows-baseline.mjs 20`. Si el ejecutable está en otro
directorio, indica su ruta absoluta mediante `BRANCHDESK_RELEASE_EXE`.
Se necesitan Git, Node, WebView2 y las dependencias del proyecto.

El ensayo crea repositorios y un perfil WebView2 temporales. Los proyectos
pequeños contienen un archivo modificado. El último incluye 1.500 archivos y
un archivo de 5.000 líneas con cambios dispersos. Los repositorios no usan
remotos de red. Los resultados completos se guardan en
`.branchdesk/validation/MAR-15/results-{4,20}.json`.

Se miden 20 aperturas desde Inicio y 20 cambios A → B → A después de dos
alternancias de calentamiento. Cada muestra de interfaz termina al aparecer
el nombre y el diff correspondientes. Incluye la interacción de Playwright.
La apertura inicial del proceso hasta Inicio se registra una sola vez. Las
medidas de status y contenido incluyen IPC y el adaptador Git. La llamada de
versión aproxima el coste de IPC sin ejecutar Git. Tras las muestras se
observan 60 segundos de reposo.

## Resultado del 30 de diciembre de 2026

Release de la aplicación en `603179d`, Windows 10.0.26300, Intel Core 5 120U,
12 procesadores lógicos, 16.848.000.000 bytes de RAM, Git 2.56.0.windows.4,
Node 24.22.3 y WebView2 159.0.4402.78. El script de medición se añadió después
de compilar la aplicación.

| Métrica en ms | 4 proyectos p50 / p95 | 20 proyectos p50 / p95 |
| --- | ---: | ---: |
| Apertura hasta diff visible | 1955 / 2359 | 2074 / 2153 |
| Cambio hasta diff visible | 1917 / 2017 | 2125 / 2184 |
| Status pequeño con IPC | 1073 / 1104 | 1169 / 1206 |
| Contenido pequeño con IPC | 718 / 742 | 775 / 800 |
| IPC de versión | 3,90 / 4,77 | 4,63 / 5,46 |
| Status grande con IPC | — | 1204 / 1235 |
| Contenido grande con IPC | — | 787 / 800 |

Con cuatro proyectos, los siete procesos terminaron con 509 MB de working
set y 237 MB privados. La CPU consumió el 0,65 % de un núcleo durante el
reposo. Con veinte terminaron con 495 MB de working set y 229 MB privados,
con el 0,44 % de un núcleo. La suma de working sets puede contar páginas
compartidas varias veces. La apertura inicial hasta Inicio fue de 1250 ms
en la ejecución de cuatro proyectos.

## Presupuestos iniciales

Para repetir este ensayo en el mismo equipo se propone investigar regresiones
si el p95 supera 3 s para abrir o cambiar de proyecto, 1,6 s para status,
1,1 s para contenido, o si los bytes privados superan 350 MiB o la CPU en
reposo supera el 2 % de un núcleo. Son umbrales iniciales basados en las
mediciones anteriores. Conviene recalibrarlos en otros equipos y con
repositorios de mayor tamaño. Las cifras de interfaz incluyen automatización
y las de IPC incluyen el trabajo del adaptador, salvo la consulta de versión.

## MAR-17 · Repetición con cancelación

En el mismo equipo se repitió el escenario de veinte proyectos con el
release de MAR-17. El cambio visible midió 2200 / 2283 ms en p50 / p95,
frente a 2125 / 2184 ms en la línea base. Status pequeño con IPC midió
1161 / 1211 ms y contenido 754 / 798 ms. Tras 60 segundos en reposo,
los siete procesos sumaron 487 MB de working set, 233 MB privados y
un 0,34 % de un núcleo. Una sola ejecución por versión no permite atribuir
las diferencias a la cancelación.
