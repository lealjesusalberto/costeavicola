# Avícola Coste — Demo local

Aplicación web (React + Vite) para la gestión de una granja avícola: producción diaria de huevos,
inventario animal (ponedoras y engorde), tareas del personal y usuarios con roles.

> **Demo local:** no requiere backend. Los datos se guardan en el `localStorage` del navegador
> y se siembran desde `src/data/db.json`.

## Ejecutar

```bash
npm install
npm run dev
```

Abrir http://localhost:5180

## Cuentas demo

| Rol | Correo | Contraseña |
|---|---|---|
| Administrador | admin@coste.com | admin123 |
| Trabajador | pedro@coste.com | pedro123 |
| Trabajador | maria@coste.com | maria123 |

- **Admin:** acceso total (usuarios, galpones, lotes, movimientos, producción, tareas).
- **Trabajador:** registra producción solo en sus galpones asignados y gestiona sus tareas.
  El inventario es de solo lectura.

## Módulos

1. **Inicio (dashboard):** KPIs de huevos hoy/mes, aves vivas por tipo, tareas pendientes/vencidas
   y gráfica de los últimos 14 días.
2. **Producción de huevos:** registro diario por lote (aptos, rotos, sucios), validación de
   duplicados por lote+fecha y sin fechas futuras. El trabajador solo edita registros del día.
3. **Inventario animal:** galpones, lotes por tipo de ave, movimientos
   (ingreso, mortalidad, venta, descarte, traslado) con existencias calculadas y % mortalidad.
4. **Tareas:** creación/asignación por el admin; estados pendiente → en progreso → completada;
   detección de vencidas; notas de cierre.
5. **Usuarios:** CRUD con roles y asignación de galpones.

## Restaurar datos demo

En el dashboard, botón **“Restaurar datos demo”** (solo admin). También puedes limpiar el
`localStorage` manualmente.

## Estructura

```
src/
├── data/db.json          # datos semilla de la demo
├── services/db.js        # capa de almacenamiento sobre localStorage
├── context/AuthContext.jsx
├── components/           # Layout, ProtectedRoute, ui compartida
├── pages/                # Login, Dashboard, Produccion, Inventario, Tareas, Usuarios
└── utils/format.js       # fechas y cálculos comunes
```

## Documentación

Ver `DOCUMENTO_FUNCIONAL.md` para alcance completo, reglas de negocio y fases futuras.
