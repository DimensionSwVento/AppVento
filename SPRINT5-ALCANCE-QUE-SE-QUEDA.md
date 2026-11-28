# Sprint 5 — Qué se queda y qué se deja (contra lo implementado y el plan)

**Criterio (no es "si es barato"):** un ítem solo cuenta si **(a) ya lo implementamos** o **(b) está en el plan/memoria** (asumibles S5, agenda S5, backlog). Lo que **no estaba en el plan ni se comunicó a tiempo NO es un fix gratis** — se cotiza aparte como HU nueva. (Política confirmada: feedback tardío → solo lo que ya es asumible; lo nuevo se dimensiona y cobra aparte.)

- ✅ **YA IMPLEMENTADO** (hecho en `fix-sprint4`; mayoría pendiente de prueba del cliente).
- 📋 **EN EL PLAN** (está en memoria como asumible/agenda/backlog → entra; algunos **pospuestos** porque esperan dato del cliente).
- ❌ **FUERA DEL PLAN** (no estaba, no se comunicó a tiempo → **nueva HU, se cotiza aparte**; o explícitamente fuera de alcance).

---

## ✅ YA IMPLEMENTADO (cerrado)
| Ítem del cliente | Evidencia (memoria) |
|---|---|
| Renombrar "Gestión de usuarios" → "Gestión Admin" | FB2 ✅ |
| Unificar "idoneidad" (no "viabilidad") | ✅ |
| Quitar botón "datos por hex" | ✅ (bitácora) |
| Conservar config del análisis al navegar (no perder info) | FB8 autoguardado de borrador ✅ |
| Zoom in/out + navegación por hoja de la previsualización | ✅ (zoom/pan preview + preview por-hoja) |
| Reducir espacios en blanco / mejor distribución | ✅ (empaquetado por hoja sin huecos) |
| Ampliar resumen ejecutivo con síntesis por dimensión | #33 ✅ |
| Gráfica/escala porcentual por dimensión + etiquetas | #32 (barras con escala/unidad) + síntesis ✅ |
| Colores de iconos coinciden con el mapa (no todo azul) | 10.15 ✅ (color = color del mapa) |
| Quitar capas del mapa por defecto (inactivas) | ✅ (opt-in `shownLayers`) |
| Mensaje nuevo de variables puntuables + "Conoce más" desplegable | 10.3 ✅ |
| Bloque "¿Qué tipo de variables?" (puntuables/informativas/excluyentes) | 10.3 ✅ (panel "Conoce más") |
| Correspondencia del área al alejar (descuadre) | ✅ (resumen de selección por resolución) |
| ℹ️ → abre el detalle de la variable | ✅ (esta sesión) |
| 2º switch informe vs mapa | ✅ (se hizo; **retirado temporalmente a pedido del cliente**) |
| Letra del informe muy pequeña | 4.3 ✅ |

## 📋 EN EL PLAN (entra al Sprint 5; está en memoria)
| Ítem del cliente | Evidencia / nota |
|---|---|
| Filtrar usuarios activos/inactivos | Agenda S5 (filtros por rol/estado) |
| Permitir eliminación de usuarios | #59 / agenda (borrado real Keycloak) |
| Recuperación de contraseña por SMTP | 2.2 + 10.2 (asumibles 🟡) |
| Probar las funcionalidades de carga de máster (Admin) | Agenda #21 (E2E admin) + backlog admin-máster |
| Videos guía (Analista + Admin) + manual PDF | FB1 (asumible 🟡) |
| Mejorar tiempo de vista inicial del mapa / selección | 7.4 🔴 + Fase 2 h3-pg (parcial hecho) |
| Mejorar visualización de variables respecto del área | 7.4 + `/tiles/variable` por res (parcial hecho) |
| Que con varios usuarios no se caiga el mapa | Fase 2 rendimiento / benchmark (parcial: sin variables-bulk/OOM) |
| Legibilidad de botones + tooltips de uso | Agenda (tooltips/leyenda por capa) |
| Deselección por coordenadas / borrado de hexágono no funciona | FB-FIX-04 + agenda (bug deselección hex grandes) |
| Revisar turbinas ↔ perfiles + descripción + potencia | **#26 turbinas** (agenda, con valores del cliente) |
| Basemap satelital para orientar la selección | Agenda S5 (selector basemap satélite — HU nueva, validar proveedor) |
| **Pospuestos (esperan dato del cliente):** completar metadatos/unidades de variables (10.17); ≥2 ítems económica/regulatoria 0/45 (ingesta de normas); escenarios faltantes del paso 1; pesos reales (9.2) | 🟡 pospuestos — **ponerles fecha de corte de dato** |

## ❌ FUERA DEL PLAN (nuevo / no se comunicó a tiempo → se cotiza aparte)
| Ítem del cliente | Por qué queda fuera |
|---|---|
| **Esquema nuevo de modales** (Bienvenido a Vento, textos por paso) | HU nueva de UX, no estaba en el plan |
| Ícono + título por slide del flujo | HU nueva de UX |
| Botones "Continuar a Características/Dimensiones/Informe" (rediseño/consistencia) | No estaba en los asumibles → nuevo |
| "Mejorar toda la UX para guiar al usuario" | Paraguas sin ticket; nuevo |
| Etiquetas de ayuda dentro del informe | Nuevo (parte del esquema UX) |
| Botón visible para cerrar la previsualización | No estaba en el plan |
| Indicar ubicación del área en el territorio (locator) | Nuevo (la captura del área ya existe desde S3; el locator no estaba) |
| **Mapa por dimensión en el informe** (variables + leyendas/escalas) | Explícitamente **fuera de alcance** (HU nueva) |
| **Trazabilidad/transparencia del modelo** | Explícitamente fuera — **equipo datos-modelo** |
| Detalle interpretativo del análisis prospectivo | Explícitamente fuera — **equipo macro** |
| Reformular en positivo el aviso "el área es mayor" | No estaba en el plan |
| Quitar tooltips / reubicar botones y tooltip de capas | Rediseño nuevo, no listado |
| "activas" tras los números (18/20) + bug **-8** en económica | No estaba en el plan |
| Económica: variables no obligatorias (activar/desactivar) + avisos | No estaba en el plan |
| Botón "Ver análisis prospectivo" inactivo + label | No estaba en el plan |
| Etiquetas guía por paso del modal del análisis (1–4) | HU nueva de UX |
| Renombrar botones (restablecer / guardar config) | No estaba en el plan |
| Quitar primera definición y verla solo en el detalle | No estaba en el plan |
| "Especies endémicas" sí aporta al modelo | No estaba en el plan (revisar si es dato) |
| Agrupar normativas en 3 categorías (sin scroll infinito) | No estaba en el plan |
| Labels de alerta (activar económica/regulatoria antes de continuar) | No estaba en el plan |

---

## Resumen para el cliente
- **Ya implementado:** ~16 ítems (renombrado admin, idoneidad, botón datos por hex, autoguardado, preview zoom/por-hoja, resumen ejecutivo, barras con escala, iconos con color del mapa, capas opt-in, aviso de variables + "Conoce más", descuadre, ℹ️→detalle, letra del informe…).
- **En el plan (entra S5):** ~13 ítems (filtros/eliminar usuarios, SMTP, probar carga máster, videos+PDF, rendimiento, tooltips de capas, bug de deselección, turbinas #26, basemap satelital) + **pospuestos por dato** (metadatos, normas, escenarios, pesos).
- **Fuera del plan (se cotiza aparte):** ~21 ítems — casi todo el **rediseño de UX/flujo** (modales nuevos, botones "Continuar", etiquetas guía, reubicar controles), **mapa por dimensión**, **trazabilidad del modelo**, y textos/avisos/comportamientos nuevos de Variables y del modal económico que **no estaban en el plan**.

> **Mensaje al cliente:** *"Lo que ya estaba acordado está hecho o entra al Sprint 5. El resto del feedback es rediseño de UX y funciones nuevas que no estaban en el plan ni se comunicaron a tiempo: no son fixes gratis — los dimensionamos y cotizamos como HU nuevas para un sprint siguiente. Y hay un grupo que depende de datos de ustedes (metadatos, normas, escenarios, turbinas): necesitan fecha de entrega."*
