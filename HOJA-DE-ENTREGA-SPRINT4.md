# Hoja de entrega — Sprint 4 (Vento)

> Documento vivo. Cada punto describe **qué se hizo para resolverlo** (redactado para
> convertirse en HU). Estado 2026-11-19. Front verificado por revisión + balance (sin
> build en el entorno); backend compila (`py_compile`). Validación en runtime pendiente.

---

## 1) Funcionalidades nuevas

### 1.1 Pantalla de Calibración (admin)
Se creó una nueva sección de administración **`/admin/calibracion`** para ajustar, desde
la interfaz, los parámetros de normalización y presentación **sin editar archivos ni
re-ingerir**:
- **Intervalos min–max por variable** (`hexagon_meta`), agrupados por **cómo se usan**
  (mapa calor / escala de color / área / modelo / informe) y por dimensión. Por cada
  variable se puede editar el intervalo, **"Usar datos"** (recalcula al rango real con
  un barrido SQL) y **"Restaurar ancla"** (vuelve al valor oficial de la última ingesta).
- **Parámetros globales**: los **cortes de las clases de idoneidad** y el **umbral por
  defecto del heatmap**.
- Backend: servicio `calibration_service`, endpoints de intervalos y de calibración, y
  un snapshot de las anclas oficiales durante la ingesta para poder restaurarlas.

### 1.2 Clasificación de idoneidad en 5 clases
Se reemplazó la clasificación de 3 bandas (ALTA/MEDIA/BAJA) por el esquema de **5 clases**
del cliente — Muy favorable · Favorable · Moderadamente favorable · Poco favorable · Muy
poco favorable — más los estados **Excluida** e **Información insuficiente**. Se clasifica
por el score 1–5 del modelo pero se muestra en 0–100 %. Se aplicó en el **Gauge** y la
síntesis del informe, en el **tooltip del mapa** (clase del hexágono), y los **cortes son
editables** en la pantalla de Calibración. Hay un módulo central único (`idoneidadClass`)
como fuente de verdad.

### 1.3 Integración de aerogeneradores (datos D. Técnica)
Se integró el modelo oficial de turbinas (S/M/L) entregado por D. Técnica:
- **Specs por turbina**: potencia (kW), diámetro de rotor (m) y altura de buje (m).
- **Elegibilidad por capacidad de proyecto** (rangos que pueden solaparse): S 0–1 MW,
  M 0.5–25 MW, L ≥20 MW. En Características, el tipo de turbina **se habilita o
  deshabilita** según la capacidad, y si queda fuera de rango se limpia la selección.
- **Nº de turbinas por proyecto** = capacidad ÷ potencia por turbina, con el tope del
  tipo (máx. 30 pequeñas).
- **Área** por distribución tipo grid sobre hexágonos H3 res8 (turbinas por hex: L 2 /
  M 8 / S 100).
- Se **cambió el método de edición** del admin de aerogeneradores a esos campos nuevos
  (potencia, rotor, buje, elegibilidad, turbinas por hex, tope).
- Backend: modelo, migración, seed con los valores reales y mapeo al front.

### 1.4 Ingesta de máster resiliente en segundo plano (admin)
Se hizo que la ingesta de la máster corra en **segundo plano** y **sobreviva al cierre de
la pestaña**: barra de progreso visible solo para admin, posibilidad de **cancelar**, y un
aviso de **concurrencia** si ya hay una ingesta en curso.

---

## 2) Informe de idoneidad

### 2.1 Representación porcentual por dimensión + referencias (B8)
Se pasaron los gráficos del informe (barras / radar / circular) a lectura **porcentual
(0–100 %)**: las barras ahora llevan **color por dimensión** y un **eje de referencia**
(0·25·50·75·100 %); el radar y el circular muestran "%". Además se **unificó todo el
informe a %** (lista por dimensión, síntesis, rango del área, encabezados) para que
coincida con el Gauge, que ya mostraba porcentaje.

### 2.2 Ajuste de la "regla" del radar
La escala del radar (los valores de cada anillo) **se tapaba** detrás de las zonas de
datos y se montaba sobre el eje superior. Se movió la escala **al frente** con un halo
blanco para que se lea sobre cualquier color, y se **separó del centro** para que no
estorbe la medición. Con esto el radar general vuelve a mostrar su escala.

### 2.3 Botón visible para cerrar la previsualización (B7)
Se agregó un botón **"Cerrar"** visible en la esquina superior derecha de la
previsualización del informe (además del "Cancelar" del panel de configuración).

### 2.4 Quitar botón "datos por hex" (B12)
El botón "datos por hexágono" ya no aparece en la UI del informe; la exportación de
crudos por hexágono para admin se conserva como función aparte.

### 2.5 Unificar "idoneidad" (no "viabilidad") (B13)
Se verificó que en la interfaz no quede "viabilidad" como sinónimo del índice; la app usa
"idoneidad" de forma consistente.

### 2.6 Conservar la configuración del análisis entre secciones (B2)
El borrador del flujo ahora persiste también la **configuración del análisis económico**
(escenario, horizonte, modo comparar, variables ocultas de la gráfica, incluir en
informe), de modo que al navegar o recargar no se pierde. Se restaura al volver y se
limpia al empezar de cero.

### 2.7 Metadatos de variables: período y cobertura (B10)
Se añadieron los campos **período** (rango temporal) y **cobertura** (alcance espacial) a
la ficha técnica de cada variable: nuevo campo en BD + migración, soporte en el **perfil
de ingesta** (para que entren desde el InfoVariables), edición en el **admin de
variables**, y despliegue en el **detalle (ℹ)** de la variable. Se dejó listo el
**template de metadata** con esas columnas para que el cliente las llene.

### 2.8 Interpretación de clases de idoneidad (preliminar)
*(Material del cliente sobre cimentación: se usó para alimentar la clasificación de 5
clases — ver 1.2 — no se insertó como sección del informe.)*

---

## 3) Flujo / navegación / modales

### 3.1 Botones "Continuar a …" consistentes (C3)
Los botones de avance de fase ahora dicen **"Continuar a Características / Dimensiones /
Informe"**, de forma consistente entre el panel y el cartel flotante del mapa, dejando
claro a qué acción llevan.

### 3.2 Textos nuevos del modal de onboarding (C1 — parte texto)
Se aplicaron los **textos nuevos (verbatim del cliente)** en las 5 slides del modal de
bienvenida (Bienvenido a Vento · Selecciona el área · Características · Dimensiones ·
Informe). *(El rediseño de ícono/título por acción queda como esquema nuevo = Sprint 5.)*

---

## 4) Ingresar características / turbinas

### 4.1 Combinación turbina ↔ categoría por capacidad (G1)
Ver 1.3: la selección del tipo de turbina ahora responde a la capacidad nominal del
proyecto (elegibilidad por rango) y el nº de turbinas se deriva de la potencia.

### 4.2 Descripción y potencia por turbina + arreglo H3 (G2)
Cada turbina muestra potencia, rotor y buje; la cantidad por hexágono H3 res8 alimenta el
cálculo de área (simplificación acordada; el cálculo H3 robusto queda como refinamiento
futuro con Mavalan).

### 4.3 Aviso de área en positivo (G3)
El aviso "el área seleccionada es mayor/menor" se **reformuló en positivo** como una
**sugerencia** ("para X MW el área recomendada es ~a–b km²… no es obligatorio, puedes
continuar") y se le cambió el estilo de alerta ámbar a **info azul Vento**.

---

## 5) Dimensiones / variables

### 5.1 Económica y regulatoria son informativas (no puntúan)
Se dejó explícito que las dimensiones **económica** y **regulatoria** son **informativas**:
se sacaron del gráfico de score (radar) y de las dimensiones puntuables, de modo que no
alteran el índice de idoneidad.

### 5.2 Contador "activas" + bug de económica (H6)
Se añadió la palabra **"activas"** tras el contador de cada dimensión (p.ej. "18/20
activas"). El valor "−8" que mostraba la económica era síntoma de tratarla como
puntuable; al reclasificarla como informativa, desaparece.

### 5.3 Quitar la primera definición de la variable (H9)
Se quitó la descripción que aparecía bajo el nombre de cada variable en la lista; ahora el
detalle vive **solo en el detalle (ℹ)**, reduciendo ruido visual.

### 5.4 ℹ muestra el detalle de la variable (H10)
El ícono informativo (ℹ) junto a cada variable ahora **abre el detalle** completo
(fuente/origen) al hacer clic.

### 5.5 Especies endémicas sí aporta (H11)
Se corrigió "Especies endémicas" para que **puntúe/aporte** al modelo (antes figuraba como
que no aportaba).

### 5.6 Definición de "informativa" (H12)
Los textos dejan claro que las informativas **no puntúan**: aportan contexto y **no
modifican el índice de idoneidad**.

### 5.7 Económicas activables (H13)
Las variables económicas son informativas **activables/desactivables** por el usuario; al
activar al menos una se habilita el análisis prospectivo.

### 5.8 Mensaje y botón del análisis económico (H14 / H15)
El botón **"Ver análisis prospectivo"** ahora **siempre se muestra**, inactivo mientras no
haya ninguna variable económica activa, con un mensaje **ℹ** que indica "activa al menos
una variable económica para generar las proyecciones".

### 5.9 Recordatorio al continuar al informe (H21)
Antes de "Continuar a Informe" se muestra un recordatorio **no bloqueante** sugiriendo
activar al menos una proyección económica o un marco regulatorio para enriquecer el
informe.

### 5.10 Renombrar botones del análisis (H17)
En el modal económico: "Restablecer" → **"Proyección con todas las variables"** y "Guardar
configuración" → **"Guardar análisis seleccionado"**.

### 5.11 2º switch informe vs mapa (H8)
Diferenciación de variables activas en el informe vs en el mapa (confirmado).

### 5.12 Normativas agrupadas en categorías (H20)
El modal de marco normativo ahora **agrupa las normas por categoría** (sub-dimensión
Regulación-*), **sin las definiciones largas**, eliminando el scroll infinito. Backend:
campo `categoria` en la norma + migración + ingesta desde el InfoVariables.

---

## 6) Administración de variables (pulido)

- **Íconos de librería (lucide)**: todos los íconos de variables/mapa son de lucide; se
  añadió un **buscador de íconos** en el editor y se quitó la subida de imágenes (para que
  no haya símbolos "hechos a mano").
- **Íconos repetidos (M-05)**: aviso cuando dos variables comparten ícono (banner + badge
  por fila + aviso en el editor) y el botón 🎲 elige un ícono **no usado**.
- **Eliminar variable**: se puede borrar desde la **modal** y también las del **modelo**
  (antes bloqueadas); el backend limpia la metadata relacionada.
- **Clic en la fila** de una variable **abre directamente la edición**.
- **Dropdown de master_id**: el campo despliega los **códigos disponibles** de la máster.
- **Aviso al crear variable**: recuerda vincular el master_id o subir datos, o quedará
  vacía.
- **¿Puntúa? independiente del tipo**: una informativa también puede puntuar; el peso es
  editable y se refleja de inmediato.
- Ajustes visuales: modal más ancho y con más margen; botón de eliminar en **rosa** con
  borde circular (antes rojo fuerte / casi invisible).

---

## 7) Mapa / selección

### 7.1 Borrado de un hexágono de la selección (F3)
Se corrigió que **quitar** un hexágono de la selección funcione **siempre**: las
restricciones (zoom mínimo, zona prohibida, cercanía) ahora solo aplican al **añadir**, no
al deseleccionar (antes, p.ej. tras alejar el zoom, no se podía borrar).

---

## 8) Pendiente del lado del cliente / runtime (no es código)

- **Ingestas:** `InfoVariables(2).xlsx` (siembra 8 económicas + ~38 normas → H7),
  `panel_por_variable` (escenarios → H18), y el template `-con-metadatos` lleno (B10).
- **Migraciones a correr:** 0023 (turbinas), 0024 (período/cobertura), 0025 (categoría de
  norma).
- **Validación en runtime:** carga de máster (A5), rendimiento (E1/E2/E3), descuadre por
  res (F5), colores de íconos (H2), capas por defecto (H3), y re-verificar lo de esta
  tanda.
- **Sprint 5 (fuera de alcance):** rediseño de modales/íconos (C1-resto, C2, C4), layout de
  tooltips/capas del mapa (F1, H1), deselección por coordenadas (F2), filtros/eliminar
  usuarios y SMTP (A2/A3/A4), y demás HUs nuevas.

---

# PARTE B — Features de plataforma del Sprint 4

> Bloques técnicos grandes (más allá de los fixes de feedback). Cada bloque describe
> qué hace el cambio. Síntesis del historial (257 commits front + ~40 back).

## 9) Cargas / Ingestas de la máster (admin)
- **Subir máster arrastrando** el bundle desde el PC del admin (drag-and-drop), como
  una sola característica con fases, sin rutas manuales; con botón "Enviar" explícito
  (no auto-subida al elegir).
- **Ingesta por paquetes (chunks)** con **barra de progreso** y **registro por lote**;
  por cada lote muestra las **variables con su clase y el estado de su metadata**.
- **Ingesta en 2º plano resiliente**: el estado vive en BD, así la subida **sobrevive
  al cierre de la pestaña / recarga**; **barra global visible solo para admin**;
  **cancelar** la subida (cooperativo + SIGTERM); **candado de concurrencia** (409)
  con aviso si ya hay otra ingesta en curso. Modo **template** para probar la UI del
  2º plano sin backend.
- **Motor de ingesta por clases** (bundle del modelo) con **UI de conciliación**:
  clasifica las columnas del parquet/InfoVariables y las concilia por `master_id`.
- **Actualizador de metadatos multi-archivo con auto-detección** (InfoVariables,
  paneles económicos, etc.), con guías en carrusel.
- **Tool de consola** para ingerir el bundle de forma memory-safe
  (`ingest_bundle_chunked`), y timeout largo del BFF→FastAPI para subidas grandes.

## 10) Rendimiento y estabilidad del mapa (anti-caída / anti-OOM)
Resuelve el "se cae con varios usuarios" y los tiempos de carga:
- **Consultas por bbox + resolución** (no el país entero) y **streaming** en todos los
  endpoints de área/bbox → memoria acotada (evita OOM en servidor chico ~2 GB).
- **Escalera de vistas materializadas (MV) por resolución** (res 2–7): al alejar el
  zoom se consulta el resumen del padre, no res8-país; **presupuesto de hexágonos en
  pantalla** (N≈50) por zoom.
- **Capa de excluidos en UNA petición cacheada** (mata el `get_tile` por-tile);
  **caché local** de datos de BD de solo-lectura; **dedupe del bbox** para matar el
  parpadeo de re-render.
- **Fix de saturación**: se agotaba el `QueuePool` bajo ráfaga de tiles → pool
  explícito + tope de threadpool ≤ pool de BD; **traza de peticiones** en consola para
  diagnosticar cuelgues.
- **PostGIS + H3 por bbox**, índice parcial de excluidos, y **suite de load-testing**
  por endpoint (rampa aislada, histórico CSV, RAM del server, py-spy).
- **Base de datos espacial**: PK `h3_index` como token y la arquitectura por
  resolución documentada (benchmark de carga incluido).

## 11) Capas del mapa / visualización de variables
- **Fuente única de ícono + color por variable**; las capas se dibujan como **bandas
  concéntricas rellenas** de color (no bordes vacíos/negros), con el **ícono siempre
  encima** y borde por color de la variable.
- **Métodos de visualización por variable**: **área** (presencia), **interconectado**
  (nodos al más cercano), **mapa de calor** (viridis) y **escala de color**
  (choropleth por **cuantiles**). Endpoint `GET /tiles/variable-quantiles`.
- **Un solo mapa de calor activo a la vez** (gana el último); capas de variable
  también disponibles en **Dimensiones** (no solo en el Informe).
- **Tooltip al pasar** sobre una variable del mapa (nombre + descripción); **mini-mapa
  locator** del área; **leyenda viridis** con solo valores + muesca del área; se quitó
  la malla hexagonal gris y se cambió el **basemap** a OpenFreeMap Positron (uso
  comercial, sin API key).

## 12) Buscador de lugares (geocoder)
- **Geocoder propio en el backend** (sin Nominatim en producción), con **dedupe de
  homónimos** de OSM (varios "Medellín" → 1), **auto-selección del área** al elegir un
  lugar (anillo por tipo), endpoint configurable y un botón (template) para descargar
  los geocodes de Colombia desde OSM.

## 13) Informe / PDF
- **PDF nativo por fases**: charts SVG a **vector** (svg2pdf) también en multipágina,
  **capa de texto seleccionable/buscable**, **compresión + metadatos + índice navegable
  (bookmarks)**; sin fallback a html2canvas (evita lentitud/OOM).
- **Paginación** que no corta tablas/normas/intervalos a mitad de hoja (chunks).
- **Resumen del cálculo** con números reales, muesca de idoneidad y paginación;
  **fuentes desde BD**; valores reales en lista/tabla e historial restaurado; overlay
  del informe por portal con captura acotada en memoria.

## 14) Administración (paneles)
- **Turbinas (CRUD)**, **columnas consumidas**, **texto del informe editable**,
  **metadatos**, y **correo de soporte** editable (modal de soporte con correo de BD,
  `app_config`).
- **Gestión de usuarios**: rol admin desde los miembros del rol del realm;
  **eliminación DEFINITIVA de Keycloak** + purga del espejo local (cascade de informes)
  con guard de autoborrado; aclaración de downgrade de rol reversible.
- **Verificación de BD** (`GET /api/admin/db/overview`); pantalla de **carga de
  permisos**; **editar el `master_id`** de cada variable (vincular a la máster);
  **catálogo VIVO desde BD** en modo backend (nada hardcodeado).

## 15) Usabilidad / UX general
- **Diálogos y modales por portal** (ConfirmDialog, detalle de variable) para que no se
  recorten dentro del panel/subpágina; **modales de tamaño fijo con scroll** (no se
  salen de pantalla).
- **Barras de carga** en vez de spinners (lista de usuarios, carga de admin);
  **aviso de reconexión** ámbar/compacto (no franja roja); **borrar informe** con modal
  propio (no `window.confirm`); **copys de admin no técnicos**.

## 16) Autenticación / sesión / modos
- **`sub` estable de Keycloak** → el histórico deja de "perderse" en cada login; el
  historial **re-consulta la BD** al abrirse y **avisa el fallo** con reintento (no lo
  silencia como vacío).
- **Modo sin mixtura** (backend | template) con log de arranque: con backend ON **no se
  muestran valores template** como si fueran reales; resiliencia con backend caído.

## 17) Dimensiones / catálogo / modelo
- **Catálogo reconciliado con InfoVariables(2)** (modelo anidado dimensión → criterio →
  subcriterio → variable); **fuente única**, variables del **modelo obligatorias**
  (switches bloqueados) y módulo dentro de la card.
- **Scoring en escala 1–5** (−1 = excluida) normalizada a 0–100; `app_config`,
  importador de metadatos y **registro de columnas** consumidas.
- **Características antes de Dimensiones**; **excluidas reales** desde backend;
  **heatmap de viento** y **selección por coordenadas/polígono** en res8.

---

# PARTE C — Ítems adicionales del consolidado de feedback (1.x–10.x)

> El archivo `fixs 4/Consolidado_fix_Sprint4.xlsx` es el feedback detallado (otra
> numeración del mismo trabajo). Estos puntos concretos ya resueltos y no explicitados
> arriba:

- **(7.1) Emplazamiento onshore/offshore pegado al borrar el área.** Al borrar la
  selección, el tipo de emplazamiento detectado quedaba "pegado" (p.ej. onshore) y al
  elegir offshore no cambiaba. Se limpia el tipo residual al pasar de un tipo detectado
  a sin-área, distinguiendo "se borró el área" de "nunca hubo área".
- **(7.3) Variables informativas que no se podían activar.** Se quitó la restricción
  que bloqueaba activar ciertas informativas; ahora cualquier informativa es
  activable, y "¿Puntúa?" es independiente del tipo (ver bloque 6).
- **(7.4 / 9.3) Lentitud con volumen de datos.** Precarga/caché de las capas y
  consultas por bbox+resolución (ver bloque 10) — la lentitud venía del volumen.
- **(10.3) Aviso de dimensiones en las instrucciones.** Se conserva/ajusta el aviso
  sobre los tipos de variable en el paso de Dimensiones (bloque "¿Qué tipo de variables
  puedes activar?").
- **(5.1 / 5.2 / 10.4) Zonas excluidas — color y lenguaje.** Las zonas excluidas usan
  el lenguaje solicitado por el cliente; el color/estilo fino queda a falta de que el
  cliente defina el estilo exacto (dependencia de insumo).

> **Dependen de insumo del cliente / infra (no código):** 2.2 y 10.1 (capa de envío
> SMTP para recuperación de contraseña), 3.1 (nuevas delimitaciones cartográficas onshore/
> offshore), 9.2 (listado de pesos/valores del modelo). **Sprint 5 / aclaración:** 1.1
> (tutorial guiado), 7.2-zoom ya hecho, 10.6 (selección por arrastre), vista móvil (3.2,
> 4.1, Fila 6).

---

# Tiempos de implementación

> **Trabajo real: 15 días (≈ 120 h)**, repartidos en **~1 mes de calendario**. La
> diferencia entre trabajo real y calendario se debe a **reuniones, cambios de alcance
> y la caída del servidor**. Desglose por bloque en días de trabajo (1 día = 8 h). Los
> fixes de feedback tienen su detalle fino en `fixs 4/Consolidado_fix_Sprint4.xlsx`.

## Parte A — Fixes de feedback y ajustes
| Bloque | Días |
|---|---|
| Pantalla de Calibración (intervalos + clases + umbral) | 0.75 |
| Clasificación de idoneidad en 5 clases | 0.5 |
| Integración de turbinas (datos D. Técnica) | 0.75 |
| Informe (% por dimensión, radar, cerrar preview, período/cobertura, caché análisis) | 0.75 |
| Flujo / modales (Continuar a…, textos onboarding) | 0.25 |
| Características (elegibilidad, nº turbinas, aviso en positivo) | 0.25 |
| Dimensiones / variables (H6–H21, económica/regulatoria informativas) | 0.75 |
| Admin de variables (lucide + buscador, íconos repetidos, eliminar, ¿Puntúa?, pulido) | 0.5 |
| Mapa (borrado de hex, etiquetas de cuartil en % / valores) | 0.25 |
| **Subtotal A** | **4.75 días** |

## Parte B — Plataforma
| Bloque | Días |
|---|---|
| Cargas / Ingestas (drag-drop, chunks, 2º plano, cancelar, concurrencia, motor por clases, metadatos) | 2.0 |
| Rendimiento / anti-OOM (bbox+res, escalera de MVs, streaming, caché, QueuePool, PostGIS, load-testing) | 2.5 |
| Capas del mapa (fuente única ícono/color, área/interconectado/calor/escala por cuantiles, bandas) | 1.5 |
| Buscador de lugares (geocoder propio + dedupe + auto-select) | 0.5 |
| Informe / PDF nativo por fases (vector, texto, compresión, paginación) | 1.0 |
| Administración (turbinas, usuarios Keycloak, soporte, verificación BD, master_id) | 1.0 |
| Usabilidad / UX (portales, barras de carga, reconexión, copys) | 0.5 |
| Autenticación / sesión / modos (sub estable, backend|template) | 0.5 |
| Catálogo / modelo (InfoVariables anidado, escala 1–5, app_config, registro de columnas) | 0.75 |
| **Subtotal B** | **10.25 días** |

## Total
| | Trabajo real | Calendario |
|---|---|---|
| Parte A (fixes) | 4.75 días | |
| Parte B (plataforma) | 10.25 días | |
| **Total Sprint 4** | **15 días (≈ 120 h)** | **~1 mes** (reuniones, cambios, caída del server) |
