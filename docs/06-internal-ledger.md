# Ledger interno de doble entrada

El prototipo mantiene un ledger interno para registrar contablemente el resultado de la liquidación técnica. Este ledger no sustituye a XRPL ni replica una contabilidad bancaria completa. Su objetivo es demostrar trazabilidad interna e invariante de doble entrada.

## 1. Por qué existe un ledger interno

XRPL proporciona evidencia técnica `on-ledger` de una transacción validada en Testnet. Sin embargo, una transacción XRPL no sustituye automáticamente el registro contable interno de una entidad.

El prototipo separa:

```text
Transacción XRPL  !=  asiento contable interno
```

XRPL responde a:

```text
¿La operación técnica se confirmó en XRPL Testnet?
```

El ledger interno responde a:

```text
¿Cómo se registra internamente el efecto contable de esa operación?
```

## 2. Entidades principales

### `LedgerTransaction`

Representa una transacción contable asociada a un pago.

Campos relevantes:

| Campo | Uso |
|---|---|
| `paymentId` | Pago asociado. |
| `type` | Tipo de transacción; actualmente `XRPL_SETTLEMENT`. |
| `status` | `PROVISIONAL`, `POSTED` o `REVERSED`. |
| `amount` | Importe. |
| `currency` | Moneda interna, por ejemplo `USD_A`. |
| `reference` | Referencia, normalmente `correlationId`. |
| `postedAt` | Fecha de posteo. |
| `reversedAt` | Fecha de reversión. |

Restricción importante:

```prisma
@@unique([paymentId, type])
```

Esto impide crear dos transacciones contables del mismo tipo para el mismo pago.

### `LedgerEntry`

Representa cada línea contable de una transacción.

Campos relevantes:

| Campo | Uso |
|---|---|
| `ledgerTransactionId` | Transacción contable asociada. |
| `accountCode` | Código de cuenta. |
| `accountName` | Nombre descriptivo. |
| `side` | `DEBIT` o `CREDIT`. |
| `amount` | Importe. |
| `currency` | Moneda. |

## 3. Estados del ledger

| Estado | Significado |
|---|---|
| `PROVISIONAL` | Asiento creado antes de confirmar XRPL. |
| `POSTED` | Asiento definitivo tras confirmación XRPL. |
| `REVERSED` | Asiento revertido tras fallo de liquidación. |

Flujo normal:

```text
PROVISIONAL -> POSTED
```

Flujo de fallo:

```text
PROVISIONAL -> REVERSED
```

No se permite postear una transacción revertida ni revertir una transacción ya posteada.

## 4. Invariante de doble entrada

Cada transacción debe contener al menos dos entradas y estar balanceada por moneda:

```text
sum(DEBIT) = sum(CREDIT)
```

El servicio `LedgerService` comprueba esta invariante antes de crear, postear o revertir transacciones.

Ejemplo:

```text
DEBIT   ISSUER_A_STABLECOIN_LIABILITY   3 USD_A
CREDIT  XRPL_SETTLEMENT_CLEARING        3 USD_A
```

Resultado:

```text
DEBIT = CREDIT = 3 USD_A
BALANCED = true
```

## 5. Cuentas usadas

El prototipo define dos cuentas internas principales para el settlement XRPL.

### `ISSUER_A_STABLECOIN_LIABILITY`

```text
code = ISSUER_A_STABLECOIN_LIABILITY
name = Issuer A stablecoin liability
```

Representa de forma simplificada la obligación del Emisor A asociada al activo emitido `USD_A`.

En contabilidad, una cuenta de pasivo aumenta con crédito y disminuye con débito:

```text
Crédito en pasivo -> aumenta el pasivo
Débito en pasivo  -> reduce el pasivo
```

En el asiento de settlement se registra como débito:

```text
DEBIT ISSUER_A_STABLECOIN_LIABILITY
```

Esto representa una reducción o ajuste de la obligación interna asociada a la liquidación.

### `XRPL_SETTLEMENT_CLEARING`

```text
code = XRPL_SETTLEMENT_CLEARING
name = XRPL settlement clearing
```

Es una cuenta interna de clearing. No es una wallet XRPL, no es una cuenta bancaria real y no es un activo tokenizado.

Su función es actuar como contrapartida contable del asiento de liquidación técnica XRPL.

## 6. Asiento de settlement

Para un pago de `3 USD_A`, el asiento generado por el prototipo es:

```text
DEBIT   ISSUER_A_STABLECOIN_LIABILITY   3 USD_A
CREDIT  XRPL_SETTLEMENT_CLEARING        3 USD_A
```

Este asiento permite mantener la invariante de doble entrada y vincular el resultado de XRPL con un registro interno.

## 7. Flujo con la orquestación

Cuando se lanza la liquidación XRPL:

1. El pago debe estar en `ISO_ACK_ACCEPTED`.
2. El orquestador cambia el estado a `XRPL_SETTLEMENT_REQUESTED`.
3. Se crea o reutiliza una `LedgerTransaction` provisional.
4. Se ejecuta la liquidación técnica en XRPL Testnet.
5. Si XRPL devuelve `validated = true` y `engineResult = tesSUCCESS`, el pago pasa a `XRPL_SETTLEMENT_CONFIRMED`.
6. El ledger pasa a `POSTED`.
7. El pago pasa a `SETTLED`.

En caso de fallo XRPL:

1. El pago pasa a `XRPL_SETTLEMENT_FAILED`.
2. El ledger provisional pasa a `REVERSED`.
3. El pago pasa a `FAILED`.

## 8. Eventos del ledger

| Evento | Descripción |
|---|---|
| `LEDGER_SETTLEMENT_PROVISIONAL_CREATED` | Se creó el asiento provisional. |
| `LEDGER_SETTLEMENT_POSTED` | Se posteó el asiento tras confirmación XRPL. |
| `LEDGER_SETTLEMENT_REVERSED` | Se revirtió el asiento tras fallo XRPL. |

## 9. Auditoría

El backend expone:

```text
GET /ledger/payments/:paymentId/audit
```

Este endpoint devuelve:

- datos principales del pago;
- transacciones ledger asociadas;
- entradas de débito y crédito;
- balance por moneda;
- eventos asociados.

El panel operativo también muestra esta información en el detalle del pago.

## 10. Limitaciones del ledger

El ledger interno es deliberadamente acotado:

- no implementa un plan contable completo;
- no clasifica formalmente cuentas como activo, pasivo, patrimonio, ingreso o gasto;
- no modela reservas, cuentas bancarias reales ni clientes reales;
- no sustituye un core bancario;
- no representa liquidación legal final.

Su finalidad es demostrar separación de capas, trazabilidad y doble entrada dentro del prototipo.
