# Finanzas del Hogar

Aplicación web (sin backend) para registrar y analizar las finanzas domésticas. Todos los datos se guardan en el navegador (IndexedDB) y la app funciona sin conexión una vez cargada.

## Uso

```bash
npm install
npm run dev        # desarrollo en http://localhost:5173
npm run build      # build de producción en dist/
npm run preview    # sirve dist/ (http://localhost:4173), con service worker offline
npm test           # tests de lógica de negocio y persistencia
```

Publicada en **https://alexevh.github.io/homefinance/** (se despliega automáticamente con cada push a `main` mediante `.github/workflows/deploy.yml`).

`dist/` se puede publicar en cualquier hosting estático. El modo offline necesita que la app se sirva por http(s) (no abriendo el archivo directamente).

## Arquitectura

| Capa | Ubicación | Responsabilidad |
|---|---|---|
| Dominio | `src/domain/` | Tipos, dinero en centésimos, fechas, cálculos (resúmenes, comparaciones, proyecciones, presupuestos), validación de import/export. Funciones puras con tests. |
| Persistencia | `src/db/database.ts` | IndexedDB vía Dexie. Única capa que conoce el almacenamiento. |
| Estado | `src/store/useFinanceStore.ts` | Store central (Zustand). Cada acción escribe primero en IndexedDB y después actualiza la memoria. |
| Gastos diarios | `src/daily/` | Módulo independiente con su propia base IndexedDB (`homefinance-daily`). Solo lee de Home Finance, a través de `homeLink.ts`. |
| Reino | `src/kingdom/` | Gamificación: ahorro y presupuestos → puntos → obras. Solo lee las finanzas. |
| UI | `src/components/`, `src/pages/` | React + Recharts. |

## Personal Hub

Al abrir y después de cada cambio, la app deja en el navegador un resumen para [Personal Hub](https://alexevh.github.io/personal-hub/): qué se registró y cuándo, y el mes en que se cumplió la meta de ahorro de cada año. No incluye importes, descripciones, categorías ni bancos. El código está en `src/hub/`. Si el hub no existe o falla, la app funciona igual.

## Reglas de cálculo

- **Gastos a pagar**: al registrar un gasto se puede indicar "Todavía no lo pagué" con su fecha de vencimiento (p. ej. la contribución inmobiliaria, que llega antes de vencer). Aparece en "Pagos pendientes" hasta marcarlo como pagado; mientras tanto se contabiliza en el mes del vencimiento y, al pagarlo, en la fecha de pago.
- **Recordatorios de pago**: un gasto fijo puede tener "Recordarme el pago" con un día límite del mes. El dashboard muestra el indicador "Por pagar" y la lista de pagos pendientes (fijos con recordatorio del mes anterior que aún no se registraron este mes), con íconos según la categoría o la descripción y el estado: vencido, por vencer (próximos 3 días) o más adelante. "Pagar" abre el formulario precargado sin importe y conserva el recordatorio para el mes siguiente.
- **Cambios vs. mes anterior**: en el dashboard, diferencia de gasto por categoría (rojo: más, verde: menos), ordenada por impacto. Con el mes en curso compara el mismo período (primeros N días) o, a elección, el mes anterior completo.
- **Fijos vs. variables**: dentro de la proyección, cuánto se lleva en gastos fijos (más los pendientes estimados) y en variables, comparado con el mes anterior. Un gasto cuenta como fijo si está marcado o si corresponde a un fijo del mes anterior.
- **Importes**: enteros en centésimos, para no tener errores de coma flotante.
- **Monedas**: la moneda principal (por defecto USD) es la de los totales, gráficas y presupuestos. Con la opción de segunda moneda (activada por defecto, configurable en Ajustes; por defecto UYU) cada operación puede registrarse en cualquiera de las dos. Las de la moneda secundaria guardan el importe original y el tipo de cambio usado (cotizado como "1 USD = X UYU") y se convierten a la principal al registrarlas; si después cambia el dólar, el historial no se recalcula. El tipo de cambio lo ingresa el usuario (se precarga el último usado); no se consulta ningún servicio externo. Cambiar la moneda principal convierte todos los importes (operaciones, presupuestos y saldos iniciales) con el tipo de cambio que se indique; las operaciones registradas en la nueva moneda recuperan su importe original exacto.
- **Disponible** = saldo inicial del mes + ingresos del mes − gastos del mes. El saldo inicial (opcional, editable desde el dashboard) es dinero con el que ya contabas al empezar el mes: no se cuenta como ingreso.
- **Comparación con el mes anterior**: en el mes en curso se comparan los mismos días transcurridos.
- **Gastos fijos**: pantalla propia (menú "Gastos fijos") con el ABM: descripción, categoría, moneda, día límite de pago opcional y pausa. Los pagos se reconocen solos (misma categoría y misma descripción o primera palabra). La casilla "Gasto fijo" del formulario crea el gasto fijo si no existe. Los datos de versiones anteriores (movimientos marcados como fijos) se convierten automáticamente una sola vez, también al importar copias viejas.
- **Proyección**: lo gastado hasta hoy + los gastos fijos activos que todavía no se pagaron este mes (con el importe de su último pago como estimación). Nada se registra automáticamente. Sin gastos fijos definidos, no se proyecta. Las proyecciones por categoría en Presupuestos usan el mismo criterio.
- **Presupuestos**: se definen por mes y se heredan a los meses siguientes hasta que se cambien. Alertas al 80 %, al 100 % y al superarlo.
- **Categorías eliminadas**: si tienen movimientos se archivan (el historial conserva nombre y color, y se pueden restaurar); si no tienen movimientos se borran.
- **Importación desde el banco**: en Movimientos → Importar se puede pegar el texto copiado de un estado de cuenta en PDF o cargar un CSV. Se toman las líneas con fecha e importe (formato uruguayo o con punto decimal), se detecta US$/$U, se sugiere la categoría según movimientos anteriores con la misma descripción y se desmarcan los que parecen ya registrados. Todo se revisa antes de importar y se procesa en el navegador.
- **Fecha de pago**: cada movimiento puede tener, además de su fecha (p. ej. la de la compra con tarjeta), una fecha de pago opcional. Si existe, todos los cálculos mensuales (dashboard, gráficas, presupuestos, proyección, historial) lo cuentan en la fecha de pago. Al importar un resumen de tarjeta se ofrece contabilizar todo en la fecha de pago, y en Movimientos se puede asignar a varios movimientos a la vez.
- **Ahorros**: cuentas de ahorro (banco, nombre opcional, moneda) con su saldo registrado mes a mes. Cada cuenta muestra si aumentó, disminuyó o quedó igual respecto del mes anterior (o del último saldo registrado antes); el total se convierte a la moneda principal con el tipo de cambio de referencia, el mismo para ambos meses, para que la variación refleje ahorro y no tipo de cambio. Las cuentas eliminadas con historial se archivan.
- **Respaldo**: la app registra desde cuándo hay cambios sin exportar y muestra un aviso al superar el intervalo configurado en Ajustes (14 días por defecto).
- **Tipo de cambio**: Historial muestra la evolución de las cotizaciones usadas y lo que costaron, en la moneda principal, los gastos registrados en la secundaria.
- **Importación de copias**: se valida la estructura y las referencias. *Combinar* omite duplicados (mismo id o mismo contenido); *Reemplazar* pide confirmación.

## Gastos diarios

Registro de consumo del mes en curso para controlar el ritmo de gasto. No genera movimientos ni modifica datos de Home Finance.

- **Meses**: cada mes calendario es un objeto con sus gastos, categorías y presupuestos de referencia. El mes en curso se crea solo y se actualiza cuando cambian los presupuestos; al terminar queda de solo lectura con los últimos valores que tuvo.
- **Presupuestos**: cada categoría del seguimiento se asocia a una de Home Finance y usa su presupuesto. Si varias se asocian a la misma, comparten ese presupuesto: se cuenta una sola vez y se compara con la suma de todas. Las categorías de Home Finance con presupuesto que no estén asociadas a ninguna se agregan solas al seguimiento, salvo que el usuario las haya quitado.
- **Días restantes**: incluyen hoy.
- **Proyección**: promedio diario hasta hoy × días del mes.
- **Monedas**: los importes y presupuestos de un mes están en la moneda principal; se puede registrar en la secundaria con su tipo de cambio. Si cambia la moneda principal, se pide un tipo de cambio para convertir el mes en curso; los meses cerrados conservan la suya.
- **Respaldo**: JSON propio con versión de esquema, separado de la copia de Home Finance. Importar reemplaza todos los datos del módulo, previa confirmación.

## Reino

El ahorro y el gasto por debajo del presupuesto dan puntos, y los puntos levantan un reino.

- **Anual**: cada año tiene su reino, que empieza de cero en enero. No se guarda: se calcula con los datos de ese año, y los anteriores se pueden volver a ver.
- **Puntos**: cada unidad ahorrada de la moneda principal es un punto. Lo gastado por debajo del presupuesto suma aparte, con una regla configurable ("cada X son Y puntos").
  - Solo cuentan los meses cerrados: el saldo cargado en enero da puntos (y puede cumplir la meta) a partir del 1 de febrero, con el último valor registrado para enero.
  - El ahorro cuenta lo máximo que se superó el saldo de diciembre anterior (o el primer saldo registrado), así que retirar no quita puntos ni permite sumarlos dos veces. Las cuentas en la moneda secundaria se convierten todo el año con la misma cotización, la del comienzo.
  - El presupuesto se mira por categoría y por mes cerrado: sin presupuesto no suma, pasarse no resta, y los meses sin gastos registrados no cuentan.
- **Obras**: lista ordenada en `rules.ts`, desde un terreno vacío. Los puntos completan una y siguen con la próxima. Los precios se calculan para que cumplir la meta de ahorro del año (configurable, 12.000 por defecto) complete el reino.
- **Cueva del tesoro**: al tocarla se ve el interior. El dragón crece con el nivel de la cueva (huevo, cría, joven, adulto) y el oro sube un paso cada 10 % de la meta ahorrado.
- **Separación**: `homeLink.ts` lee Home Finance y arma un `KingdomSnapshot`; `rules.ts` solo conoce ese resumen. No se guarda nada salvo la configuración.
- **Ilustraciones**: `src/kingdom/art/` tiene una vista por etapa y un retrato por obra, renderizados con Blender desde `tools/kingdom/` (los pasos están en `scene.py`). Si cambia el orden de las obras en `rules.ts`, hay que cambiarlo también en `scene.py` y volver a renderizar. El interior de la cueva sale de `cave.py`. Texturas, árboles, barco, cofres y cielo son de [Poly Haven](https://polyhaven.com) (CC0). El dragón está adaptado de [Sleeping Dragon](https://sketchfab.com/3d-models/8c005da8895a48cabfa3fb182e4762a0), de cebbi ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es)): hay que mantener el crédito, que también se ve en la app.
