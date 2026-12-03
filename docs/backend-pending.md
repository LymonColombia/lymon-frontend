# Pendientes de backend para el admin

Lo que el admin (`/admin/*`) necesita del backend y hoy falta o está mal. Cada punto dice qué
pasa, dónde lo parchea el frontend y qué haría falta. Cuando un punto se resuelva, el parche del
frontend se borra y la entrada sale de este documento.

Revisado el 2026-12-03 sobre la rama `feat/admin-shell-crm-redesign`.

---

## 1. Transversal

### 1.1 Un solo formato de respuesta y de paginación

Cada módulo responde con una envoltura distinta: `{ data: { items, pagination } }` en CRM,
`{ data }` en experiencias, y en reservas a veces un array suelto y a veces
`data | items | reservations | results`, con el total en `total | totalItems | pagination.total`.
`reservation.repository.impl.ts` prueba todas esas variantes. `plan.repository.impl.ts`
también acepta un array suelto o `{ data }`.

**Hace falta:** una sola envoltura para todas las listas, por ejemplo
`{ data: { items: T[], pagination: { page, limit, total, totalPages } } }`, y `{ data: T }` para
un solo recurso.

### 1.2 Un solo nombre por campo

- Turnos, staff y propiedades llegan a veces con `id`, a veces con `_id`, `shiftId`, `userId` o
  `propertyId`, y con `propertyId` o `property_id`. Ver `staff-shift.ts`, en `loadFixedShifts`
  y en el mapeo de miembros y propiedades.
- `tutorialCompleted` llega como booleano o como el texto `'true'` (`auth.mapper.ts`).
- Las notas fijadas del CRM llegan como `status: 'is_pinned'`, no como `pinned`
  (`crm.mapper.ts`).
- El nombre del huésped llega como `fullName`, `name`, `primaryEmail` o `email`, según el
  endpoint (`reservation-list.ts` y `staff-management.ts`).

**Hace falta:** `id` en todos los recursos, camelCase en todo, booleanos como booleanos.

### 1.3 Límite máximo de `limit`

La API no tiene tope en `limit`. Por eso el frontend pide `limit: 10000` (reservas) y
`limit: 1000` (notificaciones) para traer todo. Cuando haya filtros del lado del servidor
(ver más abajo), conviene fijar un máximo, por ejemplo 100.

### 1.4 Nombres en vez de ids en las respuestas

Muchas pantallas reciben solo `propertyId`, `unitId` o `guestId` y tienen que bajarse el catálogo
entero (propiedades, luego las unidades de cada propiedad, luego los huéspedes) para mostrar
nombres. Esto pasa en la lista de reservas, el dashboard, el perfil CRM y las notificaciones.

**Hace falta:** que toda respuesta que referencie una propiedad, unidad o huésped traiga también
su nombre: `propertyName`, `unitName`, `guestName`. Alcanza con un objeto anidado
(`property: { id, name }`).

---

## 2. Barra superior

### 2.1 Búsqueda

La caja "Buscar huéspedes…" de la barra superior solo lleva a `/admin/crm/guests?q=…`, y esa
lista filtra en el navegador sobre todos los huéspedes ya descargados (`tenant-topbar.ts`,
`submitSearch`; `guests-crm.ts`, `filteredRows`).

**Hace falta:**
- `GET /crm/guests?q=` que busque por nombre, correo, teléfono y documento del lado del servidor.
- Para una búsqueda global de verdad: `GET /search?q=&types=guest,reservation,unit&limit=`, que
  devuelva resultados agrupados por tipo, con id, título y subtítulo. Así se puede buscar una
  reserva por su código o una unidad por su nombre desde la barra.

### 2.2 Notificaciones

No hay endpoint de notificaciones. `notification-polling.service.ts` consulta cada 15 s
`GET /reservations?status=pending&limit=1000` y los incidentes, y arma los mensajes en el
navegador. Problemas:

- **Muestran ids en vez de nombres.** El mensaje es "Nueva reserva de {guestName || guestId} —
  Habitación {room || unitId}", y como `/reservations` no trae `guestName` ni `room`, se ve el
  UUID. Ver 1.4.
- **"Leído" vive en memoria.** Se pierde al recargar, y cada recarga vuelve a mostrar todas las
  reservas pendientes como nuevas.
- **La hora es la de detección, no la del evento** (`detectedAt: new Date()`).
- **Los incidentes no llegan.** El servicio llama a `GET /incident-reports/by-property/{id}`
  pasándole el **tenantId** como si fuera un `propertyId`. Ese error es del frontend y se
  corrige solo, pero hoy no existe un endpoint de incidentes por tenant (ver 4.4).

**Hace falta:**
- `GET /notifications?unread=&page=&limit=` con `{ id, type, title, body, entity: { type, id, name }, createdAt, readAt }`.
- `PATCH /notifications/{id}/read`.
- `POST /notifications/read-all`.
- Opcional: `GET /notifications/unread-count`, o un stream SSE/WebSocket para no hacer polling.

---

## 3. CRM (`/admin/crm/guests`)

### 3.1 Lista de huéspedes

- **No hay paginación ni filtros reales.** `crm.repository.impl.ts` (`getAllPages`) descarga
  todas las páginas de `GET /crm/guests`, y la búsqueda, el estado, las etiquetas, el alcance
  de propiedad, el orden y la paginación se hacen en el navegador.
- **Hay una petición de reservas por cada huésped.** Para mostrar cuántas estadías tiene, sus
  fechas y su estado, `guests-crm.ts` lanza un `GET /crm/guests/{id}/bookings` por huésped, de a
  pocos a la vez. Con 500 huéspedes son 500 peticiones. El código lo marca con
  `shortcut: one bookings request per guest`.

**Hace falta:**
- `GET /crm/guests?q=&status=&tags=&propertyId=&sortBy=&sortDirection=&page=&limit=`.
  - `status` es el estado de estadía que ve el staff: alojado, llega pronto, próxima, pasada, sin estadías.
  - `tags` acepta varias, separadas por coma.
  - `propertyId` es el alcance de propiedad de la barra superior.
- Que cada huésped de la lista traiga un resumen: `staysCount` y
  `referenceStay: { checkIn, checkOut, status, propertyName, unitName }`. Es la estadía actual,
  o si no hay, la próxima, o si no, la última.
- Los conteos por estado para los chips (`counts: { all, staying, arriving, upcoming, past, none }`),
  calculados con los mismos filtros salvo el de estado.

### 3.2 Perfil del huésped

- **No hay `GET /crm/guests/{id}`.** El perfil descarga la lista entera y busca al huésped en
  ella (`guest-profile-state.service.ts`: `shortcut: the API has no single-guest endpoint`).
- **Las reservas no traen nombres.** Llegan solo con `propertyId` y `unitId`, así que el perfil
  baja todas las propiedades y luego las unidades de cada una para nombrar las estadías
  (`guest-profile-state.service.ts`, `withPlaceNames`).

**Hace falta:**
- `GET /crm/guests/{id}`.
- `propertyName` y `unitName` en cada reserva de `GET /crm/guests/{id}/bookings`.

### 3.3 Pestaña Estadías: filtros y paginación

La pestaña muestra 10 estadías por página, con filtros de lugar, estado, canal y rango de fechas.
Hoy todo se hace en el navegador sobre todas las reservas descargadas.

**Hace falta, en `GET /crm/guests/{id}/bookings`:**

| Param | Tipo | Uso |
|-------|------|-----|
| `propertyId` | uuid | Lugar de la estadía |
| `unitId` | uuid, opcional | Lugar más fino, si se quiere |
| `status` | `PENDING,CONFIRMED,CHECKED_IN,CHECKED_OUT,CANCELLED,NO_SHOW`, varios separados por coma | Estado |
| `source` | `DIRECT,BOOKING,AIRBNB,VRBO,MANUAL`, varios separados por coma | Método o canal de reserva |
| `from`, `to` | `YYYY-MM-DD` | La estadía **se cruza** con el rango: `checkIn <= to` y `checkOut >= from` |
| `sortBy`, `sortDirection` | `checkIn` y `desc` por defecto | Orden de la línea de tiempo |
| `page`, `limit` | número | 10 por página |

Además:
- **Opciones de los filtros.** Para llenar los selectores sin descargar todo:
  `GET /crm/guests/{id}/bookings/facets`, que devuelva las propiedades, estados y canales que el
  huésped realmente tiene, con su conteo.
- **Resumen por año.** Cada año de la línea de tiempo muestra "N estadías, M noches", sin contar
  las canceladas, calculado sobre todas las estadías filtradas de ese año y no solo sobre la
  página. Con paginación del servidor eso necesita
  `GET /crm/guests/{id}/bookings/summary?groupBy=year&<mismos filtros>`, o que la respuesta
  paginada lo incluya.

### 3.4 Otras pestañas

- **Notas:** `GET /crm/guests/{id}/notes` se descarga completo. Faltan `page` y `limit` reales si
  hay huéspedes con muchas notas.
- **Mensajes:** `GET /guests/{id}/emails` guarda solo el asunto y el estado, no el cuerpo
  (`messages-tab.ts`). Tampoco está bajo `/crm` como el resto. Hace falta guardar y devolver el
  `body`, y unificar la ruta en `/crm/guests/{id}/emails`.
- **WhatsApp:** no hay endpoint. El botón del perfil solo abre `wa.me`, y no queda registro en
  el historial.
- **Documentos:** la pestaña existe pero no hay endpoint. Falta el CRUD de documentos del
  huésped: subir, listar y borrar, con tipo, nombre, url y fecha.
- **Estadísticas:** `GET /crm/guests/{id}/stats` funciona. Revisar que el gasto total cuente
  solo las estadías terminadas, igual que la cabecera del perfil, para que las dos cifras
  coincidan.

---

## 4. Operación

### 4.1 Reservas (`/admin/reservations`)

- **Trae hasta 10 000 reservas de una vez** (`reservation-list.ts`, `limit: 10000`) y filtra y
  pagina en el navegador.
- **No trae nombres.** Por eso baja propiedades, todas las unidades de cada propiedad y todos
  los huéspedes del tenant para armar los mapas id → nombre. Si falta alguno, se ve el UUID
  (`mapToViewModel`).
- **Crear o editar no siempre devuelve la reserva.** El repositorio acepta `data`,
  `reservation`, `item` o solo `reservationId`, y si no reconoce la forma, reconstruye la
  reserva a partir del formulario (`buildReservationFromInput`).
- **Estados distintos según el endpoint.** El modelo de reservas usa minúsculas
  (`active | pending | finished | confirmed | cancelled`), y el CRM usa mayúsculas con otros
  valores (`CHECKED_IN`, `CHECKED_OUT`, `NO_SHOW`).

**Hace falta:**
- `GET /reservations?q=&status=&propertyId=&unitId=&source=&from=&to=&sortBy=&page=&limit=`,
  con `guestName`, `propertyName` y `unitName` en cada fila.
- `POST /reservations` y `PATCH /reservations/{id}` que devuelvan `{ data: Reservation }`.
- Un solo enum de estados para toda la API.

### 4.2 Dashboard (`/admin/dashboard`)

- Descarga todas las reservas página por página (`loadAllReservations`) para calcular
  ocupación, ingresos del mes y estadísticas mensuales en el navegador.
- Para saber cuántas unidades hay, pide las unidades de cada propiedad una por una
  (`loadRoomCapacity`).

**Hace falta:** `GET /dashboard/summary?propertyId=&from=&to=`, con unidades totales y ocupadas,
tasa de ocupación, ingresos del mes y del año, reservas terminadas, y la serie mensual.

### 4.3 Propiedades y unidades

- No hay un endpoint de unidades del tenant: solo `GET /properties/{id}/units`. Lista de reservas,
  dashboard, CRM e inventario repiten un forkJoin de una petición por propiedad.

**Hace falta:** `GET /units?propertyId=` (opcional) para todas las unidades del tenant, con el
nombre de su propiedad.

### 4.4 Incidentes (`/admin/incidents`)

- **No hay `GET /incident-reports/{id}`.** La página de edición depende del `history.state` que
  deja la lista. Si se abre `/admin/incidents/{id}/edit` directo o se recarga, muestra "no
  encontrado" (`edit-incident-report.ts`).
- **Solo existe `GET /incident-reports/by-property/{propertyId}`.** No hay vista de todo el
  tenant, ni filtros de estado, fecha o paginación.

**Hace falta:**
- `GET /incident-reports/{id}`.
- `GET /incident-reports?propertyId=&status=&from=&to=&page=&limit=`.

### 4.5 Turnos (`/admin/shifts`)

- **Cambiar a un empleado de turno son dos llamadas** (desasignar y asignar). Si la segunda
  falla, el empleado queda sin turno; el frontend solo puede avisar (`confirmChangeShift`).
- Los ids llegan con nombres distintos (ver 1.2).

**Hace falta:** `PUT /shifts/staff/{staffId}` (o `POST /shifts/{id}/move`) que mueva al empleado
en una sola transacción.

---

## 5. Equipo

### 5.1 Staff (`/admin/staff`)

- `GET /users/staff` a veces responde un array suelto y a veces `{ data }` (`staff.repository.impl.ts`).
- No tiene paginación, búsqueda ni filtro por rol o propiedad. Todo se filtra en el navegador.
- Los mensajes de error llegan en inglés y el frontend los traduce comparando el texto
  (`employee-messages.constants.ts`, `shift-messages.constants.ts`, `http-error-translator.ts`).

**Hace falta:**
- `GET /users/staff?q=&roleId=&propertyId=&page=&limit=`.
- Errores con un `code` estable (`USER_ALREADY_MEMBER`, `SHIFT_OVERLAP`…) además del `message`,
  para traducir por código y no por texto.

### 5.2 Registro de auditoría (`/admin/audit-log`)

- El filtro de usuario pide **un UUID a mano** ("ID de usuario").
- La columna de entidad muestra el `entityId` crudo.

**Hace falta:**
- `entityName` en cada entrada, o el objeto `entity: { type, id, name }`.
- Un filtro de usuario por correo o nombre (`userQuery=`), o un endpoint de usuarios del tenant
  para llenar un selector.

---

## 6. Negocio

### 6.1 Planes (`/admin/plans`)

El cambio de plan es una simulación: "Pasarela de pago simulada", una tarjeta fija `**** 4242`
y un `setTimeout` que cambia el plan solo en memoria (`plans.ts`,
`simulatePaymentConfirmation`). Nada llega al backend.

**Hace falta:**
- `GET /tenants/subscription`: plan actual, estado, vencimiento y método de pago enmascarado.
- `POST /tenants/subscription/change`: devuelve la URL de checkout de la pasarela (Wompi), igual
  que el checkout del huésped.
- El webhook o la URL de retorno que confirme el cambio.

### 6.2 Resumen de ventas (`features/sales-summary`)

Toda la pantalla es estática: métricas, gráfico semanal, métodos de pago y facturas son arrays
fijos en `sales-summary.ts`. No está en las rutas, pero existe.

**Hace falta:** `GET /sales/summary?propertyId=&from=&to=` (totales, serie, desglose por método
de pago) y `GET /invoices?from=&to=&page=&limit=`.

### 6.3 Inventario (`/admin/properties/:propertyId/inventory`)

- **Una petición por proveedor.** Para saber qué proveedor tiene cada artículo, se hace
  `GET /suppliers/{id}/items` por cada proveedor (`loadSupplierItems`). Bastaría con que cada
  artículo de `GET /properties/{id}/inventory/items` traiga `supplier: { id, name }`.
- **Borrar un proveedor no es atómico.** Primero se desasigna de cada artículo con una petición
  por artículo y después se borra el proveedor (`inventory.ts`). Si algo falla a la mitad, queda
  a medias.

**Hace falta:** que `DELETE /suppliers/{id}` desasigne él mismo sus artículos en una
transacción, o que responda `409` con la lista de artículos.

---

## 7. Del lado del frontend

Esto no es del backend, pero sale de la misma revisión y conviene arreglarlo junto:

- `notification-polling.service.ts` llama a los incidentes con el `tenantId` como `propertyId`
  (ver 2.2).
- `features/storage-test` está registrada en las rutas del admin (`/admin/storage-test`). Es una
  página de pruebas y no debería salir a producción.
- Cuando el backend resuelva 3.1, 3.2 y 3.3, se borran los comentarios `shortcut:` de
  `guests-crm.ts` y `guest-profile-state.service.ts`, además de `getAllPages` y `withPlaceNames`.
