# Insumos pendientes — origen, flujo de datos y formato

> ## ✅ VERIFICADO contra `docs/InfoVariables(2).xlsx` (2026-11-19)
> El archivo YA está en el repo. Tiene 3 hojas: **Características** (4 filas),
> **Variables_conPesoModelo** (55 var del modelo: AMB/TEC/SOC/SOE), **Informativas**
> (65: incluye **Económica** y **Regulación-***). Hallazgos:
>
> - **H7 — DATOS LISTOS en el archivo:** hay **8 económicas** (ECO-001 Precio spot …
>   ECO-008 Emisiones) y **~38 normas** (REG-001-L Ley 1715/2014 … + Regulación-
>   Social/Ambiental/Técnica). → Al **ingerir** el archivo se siembran y la económica
>   y la regulatoria dejan de verse "0/N". **Acción:** Admin → **Metadatos** →
>   arrastrar `InfoVariables(2).xlsx` → *plan* → *aplicar* (concilia por `master_id`).
>   Es acción de runtime (la haces tú con el backend arriba).
>
> - **B10 — PARCIAL:** el archivo trae **descripción, fuente, licencia, URL** (sí
>   ingieren). **NO trae `unidad`, `período` ni `cobertura`** en ninguna hoja. →
>   B10 **no se puede cerrar** con este archivo: falta que el cliente **agregue esas
>   columnas**; y `período`/`cobertura` además **no tienen campo** en la BD (código).
>
> - **H20 — base presente:** las normas vienen con sub-dimensión **Regulación-
>   Incentivos / -Social / -Ambiental / -Técnica** (son **4**). El cliente pide **3**
>   → debe decidir cómo mapear esas 4 a 3 (o cuáles 3). Luego: campo `categoria` en
>   `catalog_norma` + agrupar (código corto).
>
> - **Pesos del modelo:** la hoja se llama "conPesoModelo" pero **no trae columna de
>   peso/polaridad** → los pesos AHP siguen sin entregarse (quedan editables en
>   Admin, placeholder).
>
> ---


> Para los ítems que dependen de que **tú/el cliente entreguen datos**. Cada ficha
> dice **qué dato · de dónde sale (origen) · por qué camino entra (flujo) · a qué
> tabla/campo cae · quién lo consume · formato exacto · si además falta código**.
> Estado 2026-11-19.
>
> **Dato clave de arquitectura:** casi todo esto entra por **un solo documento, el
> `InfoVariables`** (el catálogo maestro de variables del cliente), que se sube en
> **Admin → Metadatos**. El motor `metadata_ingest` hace **plan → conciliar →
> aplicar**: clasifica las COLUMNAS del archivo contra un perfil (encabezado →
> campo destino) y **concilia cada fila con su variable por `master_id`** (NUNCA por
> nombre). La misma subida alimenta variables, económicas y normas, según el
> prefijo del `master_id` y la dimensión.

---

## B10 — Metadatos de variables (unidad, descripción, fuente, período, cobertura)

**Qué dato:** por cada variable, sus metadatos de ficha técnica.

**Origen:** el documento **InfoVariables** del cliente (una fila por variable, con
columnas de encabezado reconocibles). Es la **fuente de verdad** del catálogo.

**Flujo:** Admin → **Metadatos** → subir `InfoVariables` (CSV/XLSX) →
`metadata_ingest.plan()` muestra qué columnas casó y qué variables concilió → al
**aplicar**, escribe los campos en la tabla **`catalog_variable`**, conciliando por
`master_id`. El front los muestra en el **detalle de variable (ℹ)** y en la sección
**"Fuentes de datos"** del informe.

**Columnas que el perfil YA reconoce** (encabezado → campo): `dimension`,
`criterio`, `subcriterio`, `emplazamiento`, `se muestra en el mapa`, `menú`,
`cómo se calcula/método/fórmula` → `metodo_calculo`, `unidad`, `rango`, `polaridad`,
`peso`, `descripción`, `url`, `tipo de licencia/licencia`, `fuente`, `id` →
`master_id`, `variable`/`norma` → nombre.

**⚠️ Falta código (corto), no solo dato:** de los 5 que pide el cliente,
`unidad / descripción / fuente` **ya tienen campo y se ingieren hoy**. Pero
**`período` y `cobertura` NO existen** como campo en `catalog_variable` ni en el
perfil. Para soportarlos hay que: (1) añadir 2 columnas a `catalog_variable`
(`periodo`, `cobertura`) + migración; (2) añadir 2 entradas al perfil de
`metadata_ingest` (`("periodo",)→periodo`, `("cobertura",)→cobertura`); (3)
mostrarlos en el detalle/informe. Es media hora de código — avísame y lo dejo listo
para que al llegar el InfoVariables ya ingiera esos dos campos.

**Formato que te pido (columnas del InfoVariables):**
`master_id | variable | unidad | descripción | fuente | url | período | cobertura`
(el `master_id` debe casar EXACTO con el código de la máster).

**Criterio de aceptación:** el detalle (ℹ) de cada variable y la tabla de fuentes
muestran unidad/fuente/período/cobertura reales (no "Por definir").

---

## H7 — Que económica y regulatoria no se vean "0/45"

Son **dos sub-insumos** (económicas y normas), **ambos salen del mismo InfoVariables**,
diferenciados por el `master_id`:

### (a) Variables económicas (dimensión macroeconómica)
- **Qué dato:** ≥2 variables económicas (p.ej. precio spot, PIB, IPC…).
- **Origen:** filas del **InfoVariables** con `master_id` tipo **`ECO-xxx`** y
  dimensión económica/macroeconómica.
- **Flujo:** misma ingesta de Metadatos → caen en `catalog_variable` como
  **informativas** de la dimensión macroeconómica (no puntúan). Se muestran como
  switches en la card "Económica" de Dimensiones; al activar ≥1 se habilita el
  "Análisis prospectivo".
- **Formato:** iguales columnas que B10, con `master_id = ECO-001, ECO-002, …` y
  `dimension = macroeconómica` (o "económica").

### (b) Normas regulatorias
- **Qué dato:** ≥2 normas.
- **Origen:** filas del **InfoVariables** regulatorias — el motor las detecta por
  `master_id` que empieza con **`REG`** o dimensión "regulatoria" (`_is_norma_row`).
- **Flujo:** misma ingesta → caen en la tabla **`catalog_norma`**
  (`nombre, descripcion, estado, fuente, url_fuente, condicion, variable_ref`). Se
  listan en la card "Regulatoria" y en el modal "Marco normativo" (semáforo).
- **Formato (columnas):** `master_id(REG-…) | norma(nombre) | descripción |
  estado(aplica/trámite/verificación/no-aplica) | condición de activación | fuente | url`.

**Criterio de aceptación:** las cards de económica y regulatoria muestran ≥2 ítems
activables cada una; el contador deja de verse "0/N".

---

## H18 — Escenarios del paso 1 del análisis (económico/prospectivo)

Hay **dos capas** de "escenario" y conviene aclarar cuál faltan:

### (a) Escenarios cualitativos (base / optimista / conservador)
- **Qué dato:** los escenarios que el usuario elige en el paso 1 y su efecto.
- **Origen:** el cliente los define. Hoy la app los lee de la tabla
  **`catalog_escenario`** (`id, label, description, horizonte, mult, impacto`),
  sembrada desde el archivo **`data/escenarios_seed.csv`** (o editable en Admin →
  Escenarios económicos).
- **Flujo:** `seed_catalog` siembra `catalog_escenario` desde el CSV; el contexto
  económico del front los ofrece en el selector; `mult` modela la curva e `impacto`
  es el texto ILUSTRATIVO de sostenibilidad.
- **Formato (`escenarios_seed.csv`):**
  `id | label | description | horizonte(años) | mult(factor, p.ej. 1.03) | impacto(texto)`.

### (b) Escenarios de generación (MW) + series de proyección
- **Qué dato:** las series económicas por escenario de MW y año (los números que
  dibuja la gráfica).
- **Origen:** el **bundle económico** del cliente: `panel_por_variable.xlsx`
  (26 hojas OUTPUT, formato tidy `escenario_mw | cat… | anio | valor`) y/o
  `variables_esce.xlsx` / `VARIABLES_2.xlsx` (INPUTS, formato ancho con columnas
  `Escenario_mw_<N>`).
- **Flujo:** Admin → ingesta económica (`economic_ingest`) → tabla LONG
  **`economic_series`** (`panel, escenario_mw, cat1..cat3, anio, valor`) + catálogo
  de hojas **`economic_panel`** (con flag `curado` = se muestra en el panel). El
  informe/panel económico consume esas series por escenario/horizonte.
- **Formato:** el bundle Excel tal como lo produce el modelo macro (26 hojas); el MW
  del escenario va en el **nombre de columna** `Escenario_mw_1000` → 1000.

**Criterio de aceptación:** en el paso 1 aparecen los escenarios reales; al elegir
uno, la proyección del informe cambia según ese escenario/horizonte.

---

## H20 — Agrupar normativas en 3 categorías

- **Qué dato:** la **taxonomía**: cuáles son las 3 categorías y a qué categoría
  pertenece cada norma.
- **Origen:** **decisión del cliente** (no es un dato que exista hoy en ningún lado).
- **Estado en código:** ✅ ya se quitaron las definiciones largas del modal (scroll
  corto). Pero `catalog_norma` **no tiene campo de categoría**.
- **⚠️ Falta código (corto) + dato:** cuando el cliente defina las 3 categorías:
  (1) añadir `categoria` a `catalog_norma` + migración; (2) una entrada en el perfil
  de `metadata_ingest` para una columna "categoría" del InfoVariables regulatorio;
  (3) agrupar por categoría en `RegulatoryModal`. Si el InfoVariables trae esa
  columna con uno de los 3 valores, queda conciliado automático.
- **Formato que te pido:** (i) el nombre de las **3 categorías**; (ii) por cada
  norma, a cuál pertenece (idealmente como columna `categoría` en el InfoVariables
  regulatorio).
- **Criterio de aceptación:** el modal agrupa las normas bajo 3 encabezados, sin
  definiciones, sin scroll infinito.

---

## Resumen del origen (una línea por insumo)

| Ítem | Dato | Origen | Entra por | Cae en |
|---|---|---|---|---|
| B10 | unidad/descr./fuente/período/cobertura | **InfoVariables** | Admin → Metadatos | `catalog_variable` (+ 2 campos nuevos para período/cobertura) |
| H7a | ≥2 variables económicas | **InfoVariables** (ECO-*) | Admin → Metadatos | `catalog_variable` (macroeconómica) |
| H7b | ≥2 normas | **InfoVariables** (REG-*) | Admin → Metadatos | `catalog_norma` |
| H18a | escenarios base/optimista/… | cliente / `escenarios_seed.csv` | seed / Admin → Escenarios | `catalog_escenario` |
| H18b | series de proyección por MW | **bundle económico** (Excel) | Admin → ingesta económica | `economic_series` + `economic_panel` |
| H20 | taxonomía 3 categorías | **decisión del cliente** | columna en InfoVariables | `catalog_norma.categoria` (campo nuevo) |

**Lo que requiere código además del dato:** B10 (período/cobertura = 2 campos +
perfil), H20 (campo categoría + agrupado). El resto es **solo dato/ingesta**.
