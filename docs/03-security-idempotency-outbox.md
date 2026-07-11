# Seguridad, idempotencia y outbox

Este documento describe los controles de seguridad operativa aplicados al intercambio entre emisores simulados. El objetivo no es implementar una infraestructura bancaria productiva, sino proteger el flujo experimental frente a alteración de mensajes, replay, duplicados y fallos temporales de entrega.

## 1. Dónde se aplica

La seguridad principal se aplica en el tramo de mensajería inter-emisor:

```text
Issuer A -> pacs.009 -> Issuer B
Issuer B -> ACK técnico -> Issuer A
```

La creación del pago desde el panel también usa idempotencia para evitar duplicados. La liquidación XRPL utiliza controles distintos: máquina de estados, eventos ya confirmados, ledger provisional y restricción única por pago y tipo de transacción.

## 2. Cabeceras del intercambio

Cuando la outbox envía el `pacs.009` a Issuer B, incluye:

| Cabecera | Función |
|---|---|
| `Idempotency-Key` | Identifica la operación lógica del mensaje `pacs.009`. |
| `X-Issuer-Id` | Identifica el emisor que envía el mensaje. |
| `X-Timestamp` | Marca temporal usada para limitar la ventana de validez. |
| `X-Nonce` | Valor único por intento, usado como control anti-replay. |
| `X-Signature` | Código HMAC calculado sobre la cadena canónica. |

El nombre `X-Signature` se mantiene como cabecera técnica, pero el valor no es una firma digital. Es un código HMAC basado en secreto compartido.

## 3. HMAC

El prototipo usa HMAC-SHA256 para autenticar la solicitud y detectar alteraciones en el mensaje o en sus metadatos críticos.

El emisor A calcula:

```text
HMAC-SHA256(secret, canonicalString)
```

El receptor B reconstruye la misma cadena canónica y calcula localmente el HMAC esperado. Si el valor esperado no coincide con `X-Signature`, la solicitud se rechaza.

HMAC aporta:

- autenticación basada en secreto compartido;
- integridad del cuerpo del mensaje;
- integridad de metadatos críticos como método, ruta, `timestamp` y `nonce`.

HMAC no aporta:

- no repudio;
- validación mediante clave pública;
- propiedades propias de una firma digital asimétrica.

## 4. Cadena canónica

Una cadena canónica es una representación determinista de los datos que se van a autenticar. Sirve para que emisor y receptor calculen el HMAC sobre exactamente el mismo contenido.

En el proyecto se construye con:

```text
issuerId
idempotencyKey
timestamp
nonce
HTTP method
path
sha256(body)
```

En código, el orden es equivalente a:

```ts
[
  issuerId,
  idempotencyKey,
  timestamp,
  nonce,
  method.toUpperCase(),
  path,
  sha256Hex(body),
].join('\n')
```

Cualquier cambio en el XML, el método, la ruta, el `timestamp`, el `nonce` o el emisor hace que el HMAC calculado por el receptor no coincida.

## 5. Timestamp

El dispatcher genera el `timestamp` en cada intento de envío:

```ts
const timestamp = Date.now().toString();
```

Issuer B valida que el mensaje esté dentro de la ventana temporal permitida:

```text
abs(Date.now() - Number(timestamp)) <= HMAC_MAX_CLOCK_SKEW_SECONDS
```

La variable de entorno es:

```text
HMAC_MAX_CLOCK_SKEW_SECONDS=300
```

El valor por defecto en el código también es `300`, es decir, 5 minutos.

El `timestamp` limita la reutilización de mensajes antiguos. Además, al formar parte de la cadena canónica, no puede modificarse sin invalidar el HMAC.

## 6. Nonce

El `nonce` se genera en cada intento de entrega de la outbox:

```ts
const nonce = randomUUID();
```

Se envía en:

```text
X-Nonce
```

Issuer B lo registra en la tabla `ReplayNonce` junto con:

```text
issuer
nonce
idempotencyKey
requestHash
signatureTimestamp
```

La tabla tiene restricción única sobre:

```text
issuer + nonce
```

El `nonce` permite detectar reutilización de una petición autenticada. HMAC detecta alteraciones, pero si una petición se reenvía exactamente igual, el HMAC seguiría siendo válido. El `nonce`, junto con el `timestamp`, permite reducir ese riesgo de replay.

## 7. Idempotencia

La idempotencia se usa en dos puntos principales.

### 7.1. Creación del pago desde el panel

Endpoint:

```text
POST /issuer-a/payments/simulate
```

Scope:

```text
ISSUER_A_SIMULATE_PAYMENT
```

El panel genera una `Idempotency-Key` con forma:

```text
IDEMP-<correlationId>-<shortId>
```

El backend calcula:

```text
requestHash = sha256(stableJson(body))
```

Y registra o consulta `IdempotencyRecord`.

Comportamiento:

| Caso | Resultado |
|---|---|
| Key nueva | Se registra como `PROCESSING` y se crea el pago. |
| Misma key + mismo body + `COMPLETED` | Se devuelve la respuesta previa. |
| Misma key + body distinto | Se rechaza como conflicto. |
| Misma key todavía `PROCESSING` | Se rechaza como operación en curso. |

### 7.2. Recepción del `pacs.009` en Issuer B

Endpoint:

```text
POST /issuer-b/iso/pacs009
```

Scope:

```text
ISSUER_B_INBOUND_PACS009
```

La key usada aquí es generada por la outbox:

```text
PACS009:<messageId>
```

El `requestHash` se calcula sobre el XML recibido:

```text
requestHash = sha256(xml)
```

Si el mismo mensaje llega de nuevo con la misma key y el mismo contenido, se devuelve la respuesta anterior sin reprocesar efectos. Si la key se reutiliza con otro XML, se rechaza.

## 8. Diferencia entre `Idempotency-Key`, `requestHash` y `nonce`

| Elemento | Qué representa | Para qué sirve |
|---|---|---|
| `Idempotency-Key` | Identidad lógica de una operación. | Evitar efectos duplicados. |
| `requestHash` | Huella del contenido asociado a esa key. | Detectar reutilización de key con contenido distinto. |
| `nonce` | Valor único por intento autenticado. | Detectar reutilización de una petición autenticada. |

La idempotencia protege la operación lógica. El `nonce` protege el intento autenticado concreto. Hay solapamiento, pero es una defensa en profundidad.

## 9. Outbox

El patrón `outbox` desacopla la creación del mensaje de su entrega efectiva.

Cuando Issuer A genera el `pacs.009`, también crea un `OutboxMessage`:

```text
status = PENDING
attemptCount = 0
maxAttempts = OUTBOX_MAX_ATTEMPTS
nextAttemptAt = now
```

El dispatcher:

1. busca mensajes `PENDING` vencidos;
2. reclama el mensaje y lo marca como `PROCESSING`;
3. genera `timestamp`, `nonce` y HMAC;
4. envía el mensaje a Issuer B;
5. si recibe ACK correcto, marca `DELIVERED`;
6. si falla de forma reintentable, vuelve a `PENDING` con `nextAttemptAt` futuro;
7. si agota intentos o recibe error final, marca `FAILED`.

Estados:

| Estado | Significado |
|---|---|
| `PENDING` | Pendiente de entrega o reintento. |
| `PROCESSING` | Reclamado por el dispatcher. |
| `DELIVERED` | Entregado correctamente y ACK recibido. |
| `FAILED` | No se entregó tras agotar intentos o error final. |

Variables relevantes:

```text
OUTBOX_POLLING_ENABLED=true
OUTBOX_POLL_INTERVAL_MS=2000
OUTBOX_RETRY_BASE_DELAY_MS=2000
OUTBOX_MAX_ATTEMPTS=5
OUTBOX_PROCESSING_TIMEOUT_MS=15000
```

## 10. Qué se persiste y qué no

Se persiste:

- pagos (`Payment`);
- mensajes ISO/ACK (`IsoMessage`);
- eventos (`PaymentEvent`);
- registros de idempotencia (`IdempotencyRecord`);
- nonces usados (`ReplayNonce`);
- mensajes pendientes y resultados de outbox (`OutboxMessage`).

No se persiste como entidad principal:

- el HMAC esperado;
- el HMAC recalculado;
- una firma digital.

El código HMAC es un control transitorio del canal: se calcula, se envía en cabecera, se verifica y se descarta.

## 11. Orden de validación en Issuer B

La recepción del `pacs.009` sigue este orden lógico:

1. Validar body XML no vacío.
2. Validar cabeceras obligatorias.
3. Comprobar `X-Issuer-Id` contra emisores conocidos.
4. Validar ventana temporal del `timestamp`.
5. Recalcular y comparar HMAC.
6. Calcular `requestHash` del XML.
7. Aplicar idempotencia del mensaje entrante.
8. Registrar `nonce`.
9. Parsear y persistir `pacs.009`.
10. Generar y devolver ACK técnico.

En el prototipo los emisores conocidos están definidos como constantes, principalmente `ISSUER_A` e `ISSUER_B`; no hay un registro dinámico de instituciones.
