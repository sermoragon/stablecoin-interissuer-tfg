# Limitaciones y líneas futuras

Este documento recoge el alcance del prototipo, sus principales limitaciones y posibles extensiones.

## 1. Naturaleza del proyecto

El sistema es un prototipo académico desarrollado como Trabajo de Fin de Grado. Su finalidad es validar una arquitectura técnica de pagos inter-emisor, no construir una infraestructura financiera productiva.

El prototipo integra:

- mensajería inspirada en ISO 20022;
- ACK técnico;
- seguridad operativa;
- outbox e idempotencia;
- liquidación técnica en XRPL Testnet;
- ledger interno de doble entrada;
- panel operativo;
- observabilidad básica mediante eventos y métricas.

## 2. Limitaciones principales

### No procesa dinero real

El sistema usa XRPL Testnet y activos emitidos hipotéticos. No mueve dinero real ni activos con valor económico real.

### No representa liquidación legal final

La liquidación descrita es técnica y ocurre en XRPL Testnet. No equivale a liquidación bancaria final ni a liquidación en dinero de banco central.

### No usa instituciones financieras reales

Los emisores son simulados:

```text
ISSUER_A
ISSUER_B
```

No hay onboarding de bancos, clientes reales, cuentas reales ni compliance operativo.

### No implementa ISO 20022 completo

El sistema usa `pacs.009` como referencia, pero no implementa el estándar completo.

No incluye:

- validación XSD oficial;
- ciclo completo ISO 20022;
- `pacs.002` completo;
- reglas de esquema bancario;
- conectividad a redes financieras reales.

### No implementa pathfinding automático

La ruta XRPL está definida explícitamente:

```text
USD_A -> XRP -> USD_B
```

El `pathfinding` automático queda como línea futura.

### No implementa seguridad productiva completa

El prototipo incluye HMAC, `timestamp`, `nonce`, anti-replay, idempotencia y outbox, pero no incluye:

- mTLS;
- PKI productiva;
- rotación de secretos;
- gestión avanzada de claves;
- HSM;
- RBAC;
- auditoría de usuarios;
- segregación real de servicios por institución.

### No implementa contabilidad bancaria completa

El ledger interno demuestra doble entrada y trazabilidad, pero no implementa un plan contable completo.

No incluye:

- clasificación formal de todas las cuentas;
- patrimonio, ingresos, gastos, reservas o provisiones;
- conciliación bancaria real;
- cierre contable productivo;
- integración con core bancario.

### No incluye observabilidad productiva

La observabilidad se basa en eventos persistidos, métricas calculadas y panel operativo.

No incluye:

- Prometheus;
- Grafana;
- tracing distribuido productivo;
- alertas;
- SLO/SLA;
- centralización externa de logs.

## 3. Limitaciones de despliegue

El prototipo se ejecuta localmente como monorepo:

```text
apps/api
apps/ops-panel
postgresql
```

Aunque simula dos emisores, ambos viven dentro del mismo backend. En un escenario más realista deberían separarse procesos, bases de datos, claves, dominios y canales de comunicación.

## 4. Limitaciones XRPL

- Uso de Testnet.
- Liquidez preparada mediante scripts.
- Market maker simulado.
- No hay análisis profundo de liquidez real.
- No hay evaluación productiva de fees, slippage, estabilidad de rutas o disponibilidad.
- Las seeds usadas son de desarrollo y no deben publicarse.

## 5. Líneas futuras

### Pathfinding automático

Integrar búsqueda automática de rutas en XRPL para comparar con la ruta explícita `USD_A -> XRP -> USD_B`.

### Análisis de liquidez y slippage

Medir impacto de profundidad de mercado, tamaño de orden, spread, slippage y disponibilidad de rutas.

### Más emisores

Extender el modelo de dos emisores a múltiples emisores, con más activos y más combinaciones de rutas.

### Separación real de emisores

Separar Issuer A e Issuer B en servicios independientes, con bases de datos, secretos y despliegues separados.

### Seguridad productiva

Añadir:

- mTLS;
- rotación de secretos;
- gestión segura de claves;
- HSM o gestor de secretos;
- roles y permisos;
- auditoría de usuarios;
- políticas de acceso al panel.

### Ciclo ISO 20022 más completo

Incorporar:

- validación XSD;
- mensajes adicionales;
- ACK funcional más completo;
- rechazos estructurados;
- estados de ciclo de vida más cercanos a un flujo FI-to-FI real.

### Observabilidad productiva

Integrar:

- métricas Prometheus;
- dashboards Grafana;
- trazas distribuidas;
- alertas;
- logs centralizados;
- seguimiento de SLOs.

### Ledger más completo

Ampliar el ledger interno con:

- catálogo de cuentas;
- tipos contables formales;
- cuentas de tesorería;
- cuentas por cobrar/pagar;
- comisiones;
- conciliación;
- reportes contables.

### Despliegue reproducible

Añadir contenedores para API y panel, junto con configuración Docker Compose completa para levantar todo el stack con un solo comando.

## 6. Conclusión

El valor del prototipo está en demostrar la integración de capas:

```text
ISO/ACK + seguridad + outbox + XRPL Testnet + ledger interno + panel + observabilidad
```

El sistema no pretende ser productivo, pero proporciona una base experimental para analizar pagos inter-emisor, activos emitidos, liquidación técnica y trazabilidad contable.
