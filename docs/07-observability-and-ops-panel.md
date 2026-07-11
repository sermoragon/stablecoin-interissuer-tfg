# Ops panel y observabilidad

El prototipo incluye dos capas relacionadas pero distintas: `ops` y `observability`.

```text
ops            = inspección operativa de pagos concretos
observability  = métricas, timings y agregados del sistema
```

## 1. Panel operativo

El panel está implementado en Next.js dentro de:

```text
apps/ops-panel
```

Se ejecuta por defecto en:

```text
http://localhost:3001
```

Rutas principales:

| Ruta | Uso |
|---|---|
| `/` | Página principal con pagos recientes. |
| `/payments/new` | Creación de pago simulado. |
| `/payments/:paymentId` | Detalle operativo del pago. |
| `/metrics` | Métricas agregadas de observabilidad. |

El panel se comunica con el backend NestJS, que por defecto escucha en:

```text
http://localhost:3000
```

La variable principal para configurar el backend desde el panel es:

```text
NEXT_PUBLIC_API_BASE_URL=http://localhost:3000
```

## 2. Módulo `ops`

El módulo `ops` está pensado para responder a:

```text
¿Qué ha pasado con este pago concreto?
```

Endpoints:

| Endpoint | Uso |
|---|---|
| `GET /ops/payments/recent?limit=10` | Lista pagos recientes. |
| `GET /ops/payments/:paymentId` | Detalle completo de un pago. |
| `GET /ops/payments/by-correlation/:correlationId` | Búsqueda por `correlationId`. |

El detalle operativo incluye:

- datos principales del pago;
- estado actual;
- timeline de eventos;
- mensajes ISO/ACK;
- estado de outbox;
- resultado XRPL;
- ledger interno;
- contadores de eventos, mensajes y transacciones;
- información útil para auditoría manual.

Ejemplo de preguntas que responde `ops`:

```text
¿El pago llegó a SETTLED?
¿Qué mensajes ISO se generaron?
¿Se recibió ACK técnico?
¿Qué pasó en XRPL?
¿Hay asiento contable POSTED?
¿Qué eventos componen el timeline?
```

## 3. Módulo `observability`

El módulo `observability` está pensado para responder a:

```text
¿Cuánto tarda el sistema y cómo se comporta agregadamente?
```

Endpoints:

| Endpoint | Uso |
|---|---|
| `GET /observability/payments/:paymentId/timings` | Timings de un pago concreto. |
| `GET /observability/metrics/summary` | Métricas agregadas del sistema. |

Métricas y timings principales:

- tiempo desde creación hasta ACK;
- latencia ISO/ACK;
- tiempo desde ACK hasta solicitud XRPL;
- latencia de liquidación XRPL;
- tiempo de posteo del ledger;
- latencia end-to-end;
- número de pagos completados, fallidos o en progreso;
- tasa de éxito;
- estados de outbox;
- estados del ledger;
- intentos de outbox.

## 4. Diferencia entre `ops` y `observability`

| Capa | Pregunta principal | Ejemplo |
|---|---|---|
| `ops` | ¿Qué ocurrió en este pago? | Ver mensajes, eventos, outbox, XRPL y ledger de un `paymentId`. |
| `observability` | ¿Cómo se comporta el sistema? | Calcular latencias, tasa de éxito y métricas agregadas. |

Ambas capas se complementan. `ops` permite reconstruir un caso concreto. `observability` permite ver tiempos y agregados.

## 5. Creación de pagos desde el panel

La vista `/payments/new` permite crear un pago simulado. El formulario genera por defecto:

- `instructionId`;
- `endToEndId`;
- `correlationId`;
- `Idempotency-Key`;
- importe;
- moneda `USD_A`;
- deudor y acreedor simulados;
- BICs simulados;
- información de remesa.

El panel llama a:

```text
POST /issuer-a/payments/simulate
```

con cabeceras:

```text
Idempotency-Key
X-Correlation-Id
```

La creación del pago genera el `pacs.009`, encola outbox y recibe el ACK técnico.

## 6. Liquidación desde el panel

El detalle del pago permite lanzar la liquidación técnica XRPL. El panel usa una ruta API interna de Next.js:

```text
POST /api/payments/:paymentId/settle-xrpl
```

Esa ruta actúa como proxy hacia el backend:

```text
POST /orchestration/payments/:paymentId/settle-xrpl
```

El backend coordina:

```text
Payment state machine
XRPL settlement
Internal ledger
Payment events
```

## 7. Evidencia visual

El panel permite observar:

- pago en estado `SETTLED`;
- identificadores (`paymentId`, `correlationId`, `instructionId`, `endToEndId`);
- mensajes ISO/ACK persistidos;
- outbox entregada;
- resultado XRPL (`tesSUCCESS`, `validated`, `txHash`, `ledgerIndex`);
- ledger interno `POSTED` y balanceado;
- timeline de eventos;
- métricas de latencia.

Esta evidencia es útil para validar manualmente que el sistema funciona de extremo a extremo.

## 8. Búsqueda por correlación

El panel incluye búsqueda por `correlationId`.

La ruta de Next.js:

```text
GET /api/payments/by-correlation/:correlationId
```

hace proxy al backend:

```text
GET /ops/payments/by-correlation/:correlationId
```

Esto permite localizar un pago sin conocer su identificador interno de base de datos.

## 9. Limitaciones

- El panel no implementa autenticación de usuarios ni roles.
- El panel no contiene lógica crítica; delega en el backend.
- Las métricas se calculan a partir de eventos persistidos, no de un stack externo de observabilidad.
- No se integra Prometheus, Grafana, tracing distribuido productivo ni alertas.
- Es una herramienta de operación y validación para el prototipo.
