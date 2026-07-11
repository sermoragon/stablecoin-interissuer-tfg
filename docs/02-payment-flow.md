# Flujo de pago

Este documento describe el flujo principal del prototipo, desde la creación de un pago simulado hasta su liquidación técnica en XRPL Testnet y su registro en el ledger interno.

## 1. Idea general

El sistema separa tres capas que no deben confundirse:

```text
Mensaje financiero  !=  liquidación técnica  !=  registro contable interno
```

El ACK técnico confirma recepción y aceptación técnica del mensaje, pero no liquida el pago. La liquidación técnica se produce posteriormente en XRPL Testnet. El ledger interno registra después una representación contable de doble entrada.

## 2. Secuencia resumida

```mermaid
sequenceDiagram
    participant Panel as Ops panel
    participant A as Backend / Issuer A
    participant DB as PostgreSQL
    participant OB as Outbox dispatcher
    participant B as Issuer B
    participant XRPL as XRPL Testnet
    participant L as Ledger interno

    Panel->>A: Crear pago simulado + Idempotency-Key
    A->>DB: Registrar IdempotencyRecord
    A->>DB: Crear Payment
    A->>DB: Guardar IsoMessage OUTBOUND pacs.009
    A->>DB: Encolar OutboxMessage
    OB->>B: Enviar pacs.009 + cabeceras de seguridad
    B->>B: Validar issuer, timestamp, HMAC, idempotencia y nonce
    B->>DB: Guardar pacs.009 INBOUND
    B->>DB: Guardar ACK técnico OUTBOUND
    B-->>OB: Devolver ACK técnico
    OB->>DB: Guardar ACK técnico INBOUND y marcar outbox DELIVERED
    Panel->>A: Solicitar liquidación XRPL
    A->>L: Crear ledger PROVISIONAL
    A->>XRPL: Ejecutar USD_A -> XRP -> USD_B
    XRPL-->>A: tesSUCCESS + validated
    A->>L: Marcar ledger POSTED
    A->>DB: Marcar Payment SETTLED
```

## 3. Creación del pago

La creación se realiza desde el panel o directamente mediante:

```text
POST /issuer-a/payments/simulate
```

La petición debe incluir:

```text
Idempotency-Key: <clave-generada-por-el-cliente>
```

El panel genera una clave con forma similar a:

```text
IDEMP-CORR-UI-20260622161906-D190DDDD-ABCD1234
```

El backend calcula un `requestHash` estable del cuerpo de la petición y llama a `IdempotencyService.begin()` con el scope:

```text
ISSUER_A_SIMULATE_PAYMENT
```

Si la clave no existe, se crea un `IdempotencyRecord` en estado `PROCESSING` y continúa el flujo. Si la misma clave ya estaba completada con el mismo contenido, se devuelve la respuesta anterior. Si la misma clave se reutiliza con otro contenido, se rechaza como conflicto.

## 4. Generación del `pacs.009`

Con los datos de entrada se construye un mensaje inspirado en `pacs.009`. El mensaje se persiste en `IsoMessage` como:

```text
direction = OUTBOUND
messageType = pacs.009
sender = ISSUER_A
receiver = ISSUER_B
```

También se registra el evento:

```text
ISO_PACS009_BUILT
```

El pago queda inicialmente con estado:

```text
ISO_OUTBOUND_BUILT
```

## 5. Encolado en outbox

Después de construir el mensaje, se crea un `OutboxMessage` con información como:

```text
messageType = pacs.009
httpMethod = POST
targetPath = /issuer-b/iso/pacs009
contentType = application/xml
issuerId = ISSUER_A
idempotencyKey = PACS009:<messageId>
payload = <XML pacs.009>
status = PENDING
```

La clave `PACS009:<messageId>` es distinta de la clave usada en la creación inicial del pago. Sirve para controlar la recepción idempotente del mensaje inter-emisor en Issuer B.

## 6. Entrega hacia Issuer B

El `OutboxDispatcherService` reclama mensajes `PENDING`, los pasa a `PROCESSING` e intenta entregarlos. En cada intento genera:

```text
timestamp = Date.now().toString()
nonce = randomUUID()
HMAC = HMAC-SHA256(secret, canonicalString)
```

El envío incluye estas cabeceras:

```text
Idempotency-Key
X-Issuer-Id
X-Timestamp
X-Nonce
X-Signature
```

`X-Signature` contiene un código HMAC. El nombre de la cabecera es `X-Signature`, pero en el prototipo no se trata de una firma digital.

## 7. Recepción en Issuer B

El endpoint receptor es:

```text
POST /issuer-b/iso/pacs009
```

El controlador valida que el XML no esté vacío y que existan las cabeceras obligatorias. Después, `IssuerBIsoService` aplica las comprobaciones principales:

1. El emisor debe ser conocido: `ISSUER_A`.
2. El `timestamp` debe estar dentro de la ventana temporal configurada.
3. El código HMAC debe coincidir con el cálculo local.
4. La `Idempotency-Key` del mensaje debe ser válida para el contenido recibido.
5. El `nonce` no debe haberse usado antes para el mismo emisor.

Si todo es correcto, se parsea el `pacs.009` y se actualiza o crea el `Payment` asociado al `correlationId`.

## 8. ACK técnico

Issuer B genera un ACK técnico con estado `ACCEPTED`. Ese ACK se guarda en `IsoMessage` como:

```text
direction = OUTBOUND
messageType = tech_ack
sender = ISSUER_B
receiver = ISSUER_A
```

También se registra:

```text
ISO_TECH_ACK_SENT
```

La respuesta del endpoint es el XML del ACK técnico. Cuando Issuer A lo recibe a través del dispatcher, lo guarda como mensaje entrante:

```text
direction = INBOUND
messageType = tech_ack
sender = ISSUER_B
receiver = ISSUER_A
```

Y registra:

```text
ISO_TECH_ACK_RECEIVED
```

Si el ACK es aceptado, el pago pasa a:

```text
ISO_ACK_ACCEPTED
```

## 9. Liquidación técnica XRPL

La liquidación se lanza desde el panel o mediante:

```text
POST /orchestration/payments/:paymentId/settle-xrpl
```

El orquestador solo permite continuar desde estados válidos. En el flujo normal:

```text
ISO_ACK_ACCEPTED
-> XRPL_SETTLEMENT_REQUESTED
-> XRPL_SETTLEMENT_CONFIRMED
-> SETTLED
```

Antes de ejecutar XRPL, se crea una transacción contable provisional en el ledger interno. Después se ejecuta una operación `cross-currency` en XRPL Testnet con ruta explícita:

```text
USD_A -> XRP -> USD_B
```

La liquidación técnica se considera confirmada únicamente si XRPL devuelve:

```text
validated = true
engineResult = tesSUCCESS
```

## 10. Ledger interno

Si XRPL confirma correctamente, el ledger interno pasa de:

```text
PROVISIONAL -> POSTED
```

El pago pasa a:

```text
SETTLED
```

Si XRPL falla, el ledger provisional pasa a:

```text
PROVISIONAL -> REVERSED
```

Y el pago termina como:

```text
FAILED
```

## 11. Estados principales

| Estado | Significado |
|---|---|
| `ISO_OUTBOUND_BUILT` | Se ha construido el mensaje `pacs.009` saliente. |
| `ISO_INBOUND_RECEIVED` | Issuer B ha recibido y parseado el `pacs.009`. |
| `ISO_ACK_ACCEPTED` | El ACK técnico fue aceptado. |
| `XRPL_SETTLEMENT_REQUESTED` | Se solicitó liquidación técnica XRPL. |
| `XRPL_SETTLEMENT_CONFIRMED` | XRPL confirmó la transacción técnica. |
| `XRPL_SETTLEMENT_FAILED` | Falló la liquidación XRPL. |
| `SETTLED` | El pago queda liquidado técnicamente y posteado en ledger. |
| `FAILED` | El flujo terminó en fallo. |

## 12. Eventos relevantes

| Evento | Uso |
|---|---|
| `ISO_PACS009_BUILT` | Mensaje `pacs.009` construido. |
| `ISO_PACS009_RECEIVED` | Mensaje `pacs.009` recibido por Issuer B. |
| `ISO_TECH_ACK_SENT` | ACK técnico generado por Issuer B. |
| `ISO_TECH_ACK_RECEIVED` | ACK técnico recibido por Issuer A. |
| `PAYMENT_STATUS_CHANGED` | Cambio de estado controlado por el orquestador. |
| `XRPL_CROSS_CURRENCY_PAYMENT_REQUESTED` | Solicitud de pago `cross-currency` en XRPL. |
| `XRPL_CROSS_CURRENCY_PAYMENT_CONFIRMED` | Confirmación XRPL con resultado exitoso. |
| `XRPL_CROSS_CURRENCY_PAYMENT_FAILED` | Fallo en la liquidación XRPL. |
| `LEDGER_SETTLEMENT_PROVISIONAL_CREATED` | Ledger provisional creado. |
| `LEDGER_SETTLEMENT_POSTED` | Ledger posteado. |
| `LEDGER_SETTLEMENT_REVERSED` | Ledger revertido. |
