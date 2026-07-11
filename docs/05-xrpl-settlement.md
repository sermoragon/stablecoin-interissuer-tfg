# Liquidación técnica en XRPL Testnet

Este documento describe cómo se implementa la liquidación técnica del prototipo en XRPL Testnet. La liquidación se realiza en un entorno de pruebas, con activos emitidos hipotéticos y sin valor económico real.

## 1. Por qué XRPL encaja con el prototipo

XRPL se utiliza porque proporciona varias primitivas útiles para este caso:

- activos emitidos por terceros;
- `trust lines`;
- DEX nativo;
- pagos entre activos distintos;
- XRP como posible activo puente;
- Testnet pública para pruebas sin dinero real;
- evidencia técnica de la transacción mediante `txHash`, `ledgerIndex`, `engineResult` y `validated`.

El proyecto no afirma que XRPL sea la mejor red en términos generales. Se usa porque encaja con el escenario experimental de activos emitidos por distintos emisores y conversión explícita entre ellos.

## 2. Actores XRPL del prototipo

El entorno XRPL se modela con varias wallets:

| Wallet | Función |
|---|---|
| Issuer A cold wallet | Cuenta emisora de `USD_A`. |
| Issuer A treasury wallet | Cuenta operativa que inicia el pago. |
| Issuer B cold wallet | Cuenta emisora de `USD_B`. |
| Issuer B treasury wallet | Cuenta operativa que recibe el resultado. |
| Market maker wallet | Cuenta usada para aportar liquidez en el DEX. |

La cold wallet representa la cuenta emisora del activo. La treasury wallet representa una cuenta operativa usada por cada emisor en el flujo.

## 3. IOUs y activos emitidos

En XRPL, un activo emitido se identifica conceptualmente por:

```text
currency + issuer
```

En el prototipo:

```text
USD_A = USD emitido por Issuer A
USD_B = USD emitido por Issuer B
```

Aunque ambos estén denominados como USD, no son automáticamente el mismo activo. Representan pasivos de emisores distintos.

Desde el punto de vista del holder, mantener `USD_A` es tener un derecho frente al Emisor A. Desde el punto de vista del Emisor A, los `USD_A` emitidos representan una obligación o pasivo.

## 4. Trust lines

Las `trust lines` permiten que una cuenta acepte mantener activos emitidos por un emisor concreto.

En el prototipo se configuran para que las wallets operativas puedan mantener y transferir los activos emitidos necesarios:

```text
Issuer A Treasury <-> USD_A
Issuer B Treasury <-> USD_B
Market Maker <-> USD_A
Market Maker <-> USD_B
```

Las `trust lines` son necesarias porque los activos emitidos no se reciben de forma automática por cualquier cuenta.

## 5. Liquidez y DEX

El market maker aporta liquidez para que exista conversión entre los activos del flujo.

Los scripts relacionados permiten:

- financiar wallets de Testnet;
- emitir saldos iniciales;
- configurar `trust lines`;
- configurar rippling de emisores;
- crear ofertas en el DEX;
- consultar libros de órdenes;
- consultar balances XRP e IOU.

Scripts principales:

```bash
npm run xrpl:fund -w apps/api
npm run xrpl:fund:issuers -w apps/api
npm run xrpl:setup:ious -w apps/api
npm run xrpl:issuers:rippling -w apps/api
npm run xrpl:fund:market-maker -w apps/api
npm run xrpl:setup:market-maker -w apps/api
npm run xrpl:dex:create-offers -w apps/api
npm run xrpl:dex:books -w apps/api
```

## 6. Ruta explícita

La ruta de liquidación técnica implementada es:

```text
USD_A -> XRP -> USD_B
```

XRP actúa como activo puente.

La implementación final no usa `pathfinding` automático. La ruta se define explícitamente en la transacción XRPL mediante `Paths`. Esto hace que el experimento sea más controlado y reproducible.

## 7. Operación `cross-currency`

El pago se construye como una transacción XRPL de tipo `Payment`.

Campos principales:

| Campo | Uso |
|---|---|
| `Account` | Issuer A treasury wallet. |
| `Destination` | Issuer B treasury wallet. |
| `Amount` | Cantidad y activo que debe recibir el destinatario: `USD_B`. |
| `SendMax` | Máximo que el origen está dispuesto a gastar en `USD_A`. |
| `Paths` | Ruta explícita `USD_A -> XRP -> USD_B`. |

Conceptualmente:

```text
Account: Issuer A Treasury
Destination: Issuer B Treasury
Amount: { currency: USD, issuer: Issuer B cold, value: destinationAmount }
SendMax: { currency: USD, issuer: Issuer A cold, value: sendMax }
Paths: [[ XRP, USD issued by Issuer B ]]
```

## 8. Confirmación técnica

El backend no considera liquidado el pago simplemente por enviar la transacción. La transacción debe ser confirmada por XRPL con:

```text
validated = true
engineResult = tesSUCCESS
```

El servicio extrae esos datos del resultado de XRPL:

```text
txHash
ledgerIndex
engineResult
validated
from
to
sourceAmount
destinationAmount
sendMax
deliveredAmount
paths
```

Si `validated` no es `true` o `engineResult` no es `tesSUCCESS`, el backend lanza un error y el orquestador trata la liquidación como fallida.

## 9. Integración con la orquestación

La liquidación XRPL se ejecuta normalmente desde:

```text
POST /orchestration/payments/:paymentId/settle-xrpl
```

El orquestador controla el estado del pago:

```text
ISO_ACK_ACCEPTED
-> XRPL_SETTLEMENT_REQUESTED
-> XRPL_SETTLEMENT_CONFIRMED
-> SETTLED
```

En caso de error:

```text
ISO_ACK_ACCEPTED
-> XRPL_SETTLEMENT_REQUESTED
-> XRPL_SETTLEMENT_FAILED
-> FAILED
```

## 10. Relación con el ledger interno

Antes de ejecutar XRPL, el orquestador crea una transacción contable provisional:

```text
LedgerTransaction status = PROVISIONAL
```

Si XRPL confirma correctamente:

```text
PROVISIONAL -> POSTED
Payment -> SETTLED
```

Si XRPL falla:

```text
PROVISIONAL -> REVERSED
Payment -> FAILED
```

XRPL y el ledger interno son capas distintas. XRPL aporta evidencia técnica `on-ledger`, mientras que el ledger interno representa el resultado contable dentro del backend.

## 11. Endpoints relacionados

Health XRPL:

```text
GET /xrpl/health
```

Liquidación XRP directa, usada como funcionalidad técnica auxiliar:

```text
POST /xrpl/settlements/xrp
```

Liquidación `cross-currency` directa:

```text
POST /xrpl/settlements/cross-currency
```

Liquidación integrada con orquestación y ledger:

```text
POST /orchestration/payments/:paymentId/settle-xrpl
```

Para el flujo principal del prototipo debe usarse el endpoint de orquestación, porque coordina XRPL con máquina de estados y ledger interno.

## 12. Limitaciones

- Se usa XRPL Testnet.
- No se procesa dinero real.
- No hay liquidación legal final.
- No se implementa `pathfinding` automático.
- La liquidez se prepara mediante scripts y market maker simulado.
- Las seeds de wallets son configuración de desarrollo y no deben publicarse.
- No se implementa gestión productiva de claves.
