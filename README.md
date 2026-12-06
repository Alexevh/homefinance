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
| UI | `src/components/`, `src/pages/` | React + Recharts. |

## Reglas de cálculo

- **Importes**: enteros en centésimos, para no tener errores de coma flotante.
- **Disponible** = saldo inicial del mes + ingresos del mes − gastos del mes. El saldo inicial (opcional, editable desde el dashboard) es dinero con el que ya contabas al empezar el mes: no se cuenta como ingreso.
- **Comparación con el mes anterior**: en el mes en curso se comparan los mismos días transcurridos.
- **Proyección**: si hay meses anteriores con gastos, se toma lo que solés gastar en lo que resta del mes, ajustado por tu ritmo actual (así un gasto grande a principio de mes, como el alquiler, no se extiende a todos los días). Sin historial, se usa el ritmo diario lineal. Siempre se muestra como estimación.
- **Presupuestos**: se definen por mes y se heredan a los meses siguientes hasta que se cambien. Alertas al 80 %, al 100 % y al superarlo.
- **Categorías eliminadas**: si tienen movimientos se archivan (el historial conserva nombre y color, y se pueden restaurar); si no tienen movimientos se borran.
- **Importación**: se valida la estructura y las referencias. *Combinar* omite duplicados (mismo id o mismo contenido); *Reemplazar* pide confirmación.
