# Documento Funcional — Avícola Coste

**Producto:** Aplicación Web de Gestión Avícola
**Stack:** ReactJS + Vite
**Versión del documento:** 1.0
**Fecha:** Agosto 2026

---

## 1. Introducción

### 1.1 Propósito
Definir los requerimientos funcionales y alcance de la aplicación web **Avícola Coste**, orientada al control operativo de una granja avícola: producción diaria de huevos, inventario animal (gallinas ponedoras y pollos de engorde) y asignación de tareas a empleados.

### 1.2 Objetivo general
Digitalizar y centralizar la operación diaria de la granja, permitiendo registrar en tiempo real la producción, el estado del inventario animal y las actividades del personal, con roles diferenciados para administrador y trabajador.

### 1.3 Objetivos específicos
- Registrar la producción de huevos por día, galpón y lote.
- Mantener un inventario actualizado de aves por tipo (ponedora / engorde), lote y galpón.
- Asignar tareas a los empleados con seguimiento de estado.
- Generar reportes e indicadores de producción e inventario.

---

## 2. Alcance

### 2.1 Incluye
| Módulo | Descripción |
|---|---|
| Autenticación | Login seguro, sesión, recuperación de contraseña |
| Usuarios y roles | Administración de usuarios, roles admin/trabajador |
| Producción de huevos | Registro diario por lote/galpón, huevos aptos, rotos, incobles |
| Inventario animal | Aves por tipo (ponedora, engorde), lotes, mortalidad, ingresos, ventas/sacrificio |
| Tareas | Creación, asignación, seguimiento y cierre de tareas |
| Reportes | Dashboard con indicadores y exportación básica |

### 2.2 No incluye (fase 1)
- Facturación y contabilidad.
- Control de insumos/alimentos (posible fase 2).
- App móvil nativa (se prioriza diseño responsive).
- Integración con sensores/IoT.

---

## 3. Actores y Roles

| Rol | Permisos |
|---|---|
| **Administrador (admin)** | Acceso total: gestión de usuarios, lotes, galpones, inventario, producción, tareas y reportes. Aprueba/corrige registros. |
| **Trabajador** | Registra producción diaria de su(s) galpón(es) asignado(s), consulta su inventario (solo lectura) y gestiona sus propias tareas (iniciar, completar, reportar novedades). |

> Un trabajador puede estar asociado a uno o varios galpones/lotes.

---

## 4. Módulos Funcionales

### 4.1 Autenticación y Seguridad
- **RF-01:** Inicio de sesión con correo/usuario y contraseña.
- **RF-02:** Cierre de sesión y expiración de sesión por inactividad.
- **RF-03:** Recuperación de contraseña por correo electrónico.
- **RF-04:** Protección de rutas según rol (guards). Un trabajador no accede a vistas administrativas.
- **RF-05:** El admin puede activar/desactivar usuarios.

### 4.2 Usuarios
- **RF-06:** CRUD de usuarios (nombre, documento, teléfono, correo, rol, galpones asignados, estado).
- **RF-07:** Listado y búsqueda/filtrado de usuarios.

### 4.3 Producción de Huevos (Diaria)
- **RF-08:** Registro diario por lote/galpón con los campos:
  - Fecha (una recolección o varias jornadas por día)
  - Lote / galpón
  - Cantidad total de huevos recolectados
  - Huevos aptos (comercializables), rotos, sucuros/inviables
  - Peso promedio (opcional)
  - Observaciones
  - Registrado por (usuario)
- **RF-09:** Edición solo el mismo día; después requiere aprobación del admin (auditoría de cambios).
- **RF-10:** Validaciones: no permitir fechas futuras ni duplicar registro por lote+turno+día.
- **RF-11:** Historial consultable por rango de fechas, lote y responsable.

### 4.4 Inventario Animal
Tipos de ave: **Ponedora** (huevo comercial) y **Engorde** (carne).

- **RF-12:** CRUD de galpones (código, nombre, capacidad).
- **RF-13:** CRUD de lotes: código, tipo de ave, raza/linaje, fecha de ingreso, cantidad inicial, edad (semanas), proveedor, galpón.
- **RF-14:** Movimientos que afectan existencias:
  - Ingreso (compra/nacimiento de pollitos)
  - Mortalidad (registro diario, causa opcional)
  - Venta / sacrificio / descarte
  - Traslado entre galpones
- **RF-15:** Existencias calculadas = ingresos − salidas (mortalidad + ventas + descartes ± traslados).
- **RF-16:** Indicadores por lote:
  - % mortalidad acumulada
  - Semanas de edad / semanas de postura
  - Curva de postura (% hen-day) para ponedoras
  - Peso promedio (engorde, si se registra)
- **RF-17:** Alertas sugeridas:
  - Lote de engorde cercano a peso/semana objetivo de salida
  - Lote de ponedoras cerca del fin de ciclo productivo

### 4.5 Gestión de Tareas
- **RF-18:** El admin crea tareas con: título, descripción, tipo (limpieza, vacunación, alimentación, recolección, mantenimiento, otra), lote/galpón asociado, empleado asignado, fecha límite y prioridad (baja/media/alta).
- **RF-19:** Estados de tarea: `Pendiente → En progreso → Completada` (+ `Cancelada`, `Vencida` automática).
- **RF-20:** El trabajador ve solo sus tareas y puede iniciarlas, completarlas y agregar notas/evidencia (texto; foto opcional en fase 2).
- **RF-21:** Notificaciones internas: nueva tarea asignada, tarea próxima a vencer/vencida (campana de notificaciones en app).
- **RF-22:** Vista calendario/lista para el admin con filtros por empleado, estado y fecha.

### 4.6 Dashboard y Reportes
- **RF-23:** KPIs principales:
  - Huevos del día / semana / mes y tendencia vs. período anterior
  - Total aves vivas por tipo
  - Mortalidad del mes
  - Tareas pendientes y vencidas
- **RF-24:** Gráficas: producción por día (línea), producción por galpón (barras), composición del inventario (torta).
- **RF-25:** Exportación CSV/PDF de producción e inventario (alcance básico).

---

## 5. Reglas de Negocio

| ID | Regla |
|---|---|
| RN-01 | Solo se registra producción sobre lotes activos con existencias > 0. |
| RN-02 | La mortalidad nunca puede dejar existencias negativas. |
| RN-03 | Un lote de ponedoras inicia postura aprox. a las 18–20 semanas (parámetro configurable). |
| RN-04 | Los trabajadores solo registran en los galpones que tienen asignados. |
| RN-05 | Las ediciones históricas de producción quedan en bitácora (usuario, fecha, valor anterior/nuevo). |
| RN-06 | Al vender/sacrificar un lote completo, este pasa a estado `Finalizado` y deja de recibir registros. |

---

## 6. Modelo de Datos (entidades principales)

```
Usuario      { id, nombre, documento, email, password_hash, rol[admin|trabajador], telefono, activo, created_at }
Galpon       { id, codigo, nombre, capacidad, activo }
Lote         { id, codigo, tipo_ave[ponedora|engorde], raza, galpon_id, fecha_ingreso,
               cantidad_inicial, existencias, semana_inicio_postura?, estado[activo|finalizado] }
RegistroProduccion { id, lote_id, fecha, turno?, total_huevos, aptos, rotos, sucios,
                     observaciones, registrado_por, created_at }
MovimientoAnimal   { id, lote_id, tipo[ingreso|mortalidad|venta|descarte|traslado],
                     cantidad, causa?, destino_galpon_id?, fecha, usuario_id }
Tarea        { id, titulo, descripcion, tipo, lote_id?, galpon_id?,
               asignado_a, creado_por, prioridad, estado, fecha_limite,
               notas, completed_at, created_at }
BitacoraAuditoria  { id, entidad, entidad_id, accion, usuario_id, datos_anteriores, datos_nuevos, created_at }
Notificacion { id, usuario_id, mensaje, leida, referencia_tipo, referencia_id, created_at }
```

---

## 7. Pantallas / Navegación

### Admin
1. **Login**
2. **Dashboard** (KPIs y gráficas)
3. **Producción**: listado diario + formulario de registro/edición + aprobación de correcciones
4. **Inventario**: galpones → lotes → detalle de lote (existencias, movimientos, curva de postura)
5. **Tareas**: tablero/lista + crear/editar tarea
6. **Usuarios**: listado + crear/editar
7. **Reportes**: filtros por fecha/lote + exportar

### Trabajador
1. **Login**
2. **Inicio**: resumen del día (sus galpones, producción ya registrada, tareas del día)
3. **Registrar producción** (sus galpones)
4. **Mis tareas**: lista + iniciar/completar/nota
5. **Consultar inventario** (solo lectura de sus galpones)

> Diseño responsive mobile-first: los registros diarios se hacen típicamente desde el celular en campo.

---

## 8. Requerimientos No Funcionales

| ID | Requerimiento |
|---|---|
| RNF-01 | Responsive (móvil, tablet, escritorio). |
| RNF-02 | Tiempo de carga inicial < 3 s en conexión 3G media. |
| RNF-03 | Contraseñas cifradas (bcrypt/argon2); comunicación HTTPS. |
| RNF-04 | Auditoría de cambios críticos (producción, inventario). |
| RNF-05 | Disponibilidad de datos offline básica (borrador local) — deseable fase 2. |
| RNF-06 | Código mantenible con componentes reutilizables y TypeScript recomendado. |

---

## 9. Stack Tecnológico Propuesto

| Capa | Tecnología |
|---|---|
| Frontend | ReactJS 18+ con Vite, React Router, React Hook Form + Zod |
| UI | TailwindCSS (o Material UI) + Recharts/Chart.js para gráficas |
| Estado/Datos | TanStack Query + Context/Zustand según complejidad |
| Backend (sugerido) | Supabase/Firebase (rápido) o API Node.js + PostgreSQL |
| Auth | JWT o Auth nativa del BaaS elegido |

---

## 10. Historias de Usuario Prioritarias (MVP)

| # | Como… | Quiero… | Para… |
|---|---|---|---|
| HU-01 | Trabajador | registrar la recolección diaria de huevos de mi galpón desde el celular | llevar la producción sin papel. |
| HU-02 | Admin | ver el total de huevos producidos por día y por galpón | medir la productividad. |
| HU-03 | Admin | registrar ingresos, mortalidad y ventas de aves por lote | mantener el inventario exacto. |
| HU-04 | Admin | crear tareas y asignarlas a un trabajador con fecha límite | organizar la operación diaria. |
| HU-05 | Trabajador | ver mis tareas pendientes y marcarlas como completadas | saber qué hacer cada día. |
| HU-06 | Admin | administrar usuarios y sus roles | controlar quién registra qué. |

---

## 11. Fases Sugeridas

| Fase | Entregable |
|---|---|
| 1 — MVP | Auth + roles, registro de producción diaria, inventario básico por lote, tareas simples, dashboard mínimo. |
| 2 | Reportes avanzados y exportación, notificaciones push, control de alimentación/insumos, evidencias fotográficas en tareas. |
| 3 | Modo offline, costos de producción, trazabilidad completa del huevo, integraciones (básculas, IoT). |

---

## 12. Criterios de Aceptación Generales

- Cada módulo cumple los RF listados y valida los errores comunes (fechas futuras, valores negativos, duplicados).
- Un trabajador jamás ve datos ni acciones fuera de su rol y galpones asignados.
- Los totales del dashboard coinciden con los registros detallados.
- La aplicación es usable en un teléfono de gama media en condiciones de campo.
