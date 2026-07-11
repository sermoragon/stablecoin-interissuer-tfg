# Pruebas

El proyecto incluye pruebas unitarias, de integración y E2E para validar las piezas principales del prototipo.

## 1. Comandos principales

Desde la raíz del repositorio:

```bash
npm run test -w apps/api
npm run test:e2e -w apps/api
npm run build -w apps/api
npm run lint -w apps/api
```

También se pueden usar los aliases de la raíz para backend:

```bash
npm run test
npm run build
npm run lint
```

## 2. Pruebas unitarias

Las pruebas unitarias se encuentran principalmente en:

```text
apps/api/src/modules/**/__tests__/*.spec.ts
```

Áreas cubiertas:

| Módulo | Pruebas |
|---|---|
| `health` | Controlador y servicio básico de salud. |
| `idempotency` | Reutilización de claves, conflictos y respuestas completadas. |
| `iso20022` | Builder, parser, mapper y ACK técnico. |
| `security` | HMAC y protección anti-replay mediante nonce. |
| `outbox` | Dispatcher, reintentos y cálculo de delays. |
| `ledger` | Auditoría, doble entrada, posteo y reversión. |
| `orchestration` | Máquina de estados y orquestador de settlement. |
| `xrpl` | Servicio de settlement XRPL con mocks. |
| `ops` | Construcción del detalle operativo. |
| `observability` | Timings y métricas agregadas. |

Ejecutar:

```bash
npm run test -w apps/api
```

## 3. Pruebas E2E

Las pruebas E2E están en:

```text
apps/api/test/*.e2e-spec.ts
```

Ficheros principales:

```text
app.e2e-spec.ts
iso-flow.e2e-spec.ts
ledger-audit.e2e-spec.ts
orchestration.e2e-spec.ts
orchestration-flow.e2e-spec.ts
point-3-security-idempotency.e2e-spec.ts
point-3-outbox-retries.e2e-spec.ts
```

Ejecutar:

```bash
npm run test:e2e -w apps/api
```

## 4. Qué se valida

### Mensajería ISO/ACK

- Construcción de `pacs.009`.
- Parseo de `pacs.009`.
- Mapeo de mensaje a modelo interno.
- Construcción y parseo de ACK técnico.
- Persistencia de mensajes en `IsoMessage`.

### Seguridad

- Cálculo y verificación de HMAC.
- Rechazo de código HMAC inválido.
- Rechazo por `timestamp` fuera de ventana.
- Registro y detección de nonces repetidos.
- Idempotencia con mismo payload.
- Conflicto por reutilización de key con payload distinto.

### Outbox

- Encolado de mensajes salientes.
- Entrega hacia Issuer B.
- Cabeceras de seguridad en cada intento.
- Reintentos ante fallos temporales.
- Estados `PENDING`, `PROCESSING`, `DELIVERED` y `FAILED`.

### Orquestación

- Transiciones válidas de estado.
- Rechazo de transiciones inválidas.
- Control de pagos ya `SETTLED`.
- Gestión de fallo XRPL.
- Paso final a `SETTLED` cuando XRPL y ledger son correctos.

### Ledger

- Creación de transacción provisional.
- Invariante `DEBIT = CREDIT`.
- Posteo de settlement.
- Reversión en caso de fallo.
- Auditoría por pago.
- Restricción única por `paymentId` y `type`.

### XRPL

- Servicio de settlement con resultado exitoso.
- Tratamiento de errores.
- Comprobación de `validated` y `tesSUCCESS`.
- Persistencia de eventos de settlement.

### Ops y observability

- Detalle operativo del pago.
- Timeline de eventos.
- Mensajes, outbox, XRPL y ledger en la respuesta de ops.
- Timings por pago.
- Métricas agregadas.

## 5. Validación manual recomendada

Además de las pruebas automatizadas, se recomienda ejecutar el flujo completo desde el panel:

1. Levantar base de datos, API y panel.
2. Preparar XRPL Testnet con los scripts necesarios.
3. Crear un pago desde `/payments/new`.
4. Abrir el detalle del pago.
5. Comprobar mensajes ISO/ACK.
6. Ejecutar liquidación XRPL.
7. Confirmar estado `SETTLED`.
8. Revisar resultado XRPL: `tesSUCCESS`, `validated`, `txHash`, `ledgerIndex`.
9. Revisar ledger: `POSTED`, `DEBIT`, `CREDIT`, `BALANCED`.
10. Revisar métricas y timings.

## 6. Consideraciones

- Algunas pruebas XRPL usan mocks y no requieren red real.
- Los scripts XRPL sí requieren conexión a Testnet y seeds configuradas.
- Los tests E2E validan el comportamiento del backend, no la interfaz visual completa del panel.
- La validación manual del panel complementa las pruebas automatizadas.
