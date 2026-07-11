# Stablecoin Inter-Issuer TFG

Prototipo académico de pagos inter-emisor desarrollado como Trabajo de Fin de Grado. El sistema combina mensajería financiera inspirada en ISO 20022, ACK técnico, seguridad operativa mediante HMAC, `timestamp`, `nonce`, protección anti-replay, idempotencia y patrón `outbox`, liquidación técnica en XRPL Testnet, ledger interno de doble entrada y panel operativo en Next.js.

El prototipo modela dos emisores simulados, `ISSUER_A` e `ISSUER_B`, y dos activos emitidos hipotéticos: `USD_A` y `USD_B`. La liquidación técnica se realiza mediante una ruta explícita:

```text
USD_A -> XRP -> USD_B
```

XRP se utiliza como activo puente dentro de XRPL Testnet. El sistema no procesa dinero real, no utiliza clientes reales ni instituciones financieras reales, y no representa liquidación legal final en dinero de banco central.

## Qué implementa

- Generación y persistencia de mensajes inspirados en `pacs.009`.
- ACK técnico entre emisores simulados.
- Canal inter-emisor protegido con HMAC-SHA256, `timestamp`, `nonce`, anti-replay e idempotencia.
- Patrón `outbox` para entrega reintentable de mensajes.
- Liquidación técnica en XRPL Testnet mediante pago `cross-currency`.
- Ruta explícita `USD_A -> XRP -> USD_B`; no se implementa `pathfinding` automático.
- Activos emitidos por dos emisores simulados mediante wallets y `trust lines` de XRPL.
- Ledger interno de doble entrada con transacciones `PROVISIONAL`, `POSTED` y `REVERSED`.
- Panel operativo en Next.js para crear pagos, lanzar liquidación, consultar mensajes, eventos, XRPL, ledger y métricas.
- Pruebas unitarias, de integración, E2E y validación manual.

## Alcance

Este repositorio contiene un prototipo técnico y académico. Por diseño:

- usa XRPL Testnet;
- usa activos emitidos hipotéticos;
- no procesa dinero real;
- no representa una infraestructura bancaria productiva;
- no proporciona liquidación legal final en dinero de banco central;
- no implementa el ciclo ISO 20022 completo ni validación XSD oficial;
- no incluye gestión productiva de claves, mTLS ni control avanzado de roles.

## Arquitectura resumida

```text
apps/api
  Backend NestJS
  Pagos, ISO/ACK, seguridad, outbox, XRPL, ledger, ops y observability

apps/ops-panel
  Panel operativo Next.js
  Creación de pagos, consulta de detalle, liquidación XRPL y métricas

prisma
  Esquema de base de datos y migraciones

docs
  Documentación técnica del prototipo
```

El backend concentra la lógica crítica. El panel operativo actúa como interfaz de operación y observación del flujo.

## Requisitos

- Node.js compatible con el proyecto.
- npm con soporte de workspaces.
- Docker y Docker Compose para PostgreSQL.
- Acceso a XRPL Testnet si se quiere ejecutar la liquidación técnica real.

## Configuración rápida

Instalar dependencias:

```bash
npm install
```

Levantar PostgreSQL:

```bash
docker compose up -d
```

Crear los ficheros de entorno a partir del ejemplo:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/api/.env.example .env
```

Revisar especialmente `DATABASE_URL`. El `docker-compose.yml` incluido usa:

```text
POSTGRES_USER=tfg_user
POSTGRES_PASSWORD=tfg_pass
POSTGRES_DB=tfg_db
```

Por tanto, una URL coherente para el entorno local sería:

```text
DATABASE_URL=postgresql://tfg_user:tfg_pass@localhost:5432/tfg_db?schema=public
```

No se deben subir ficheros `.env` reales al repositorio.

Ejecutar migraciones y generar Prisma Client:

```bash
npx prisma migrate dev --schema prisma/schema.prisma
npx prisma generate --schema prisma/schema.prisma
```

Arrancar la API:

```bash
npm run dev
```

Arrancar el panel operativo en otra terminal:

```bash
npm run dev -w apps/ops-panel
```

URLs principales:

```text
API:        http://localhost:3000
Health:     http://localhost:3000/health
Ops panel:  http://localhost:3001
Métricas:   http://localhost:3001/metrics
```

## Preparación XRPL Testnet

Para ejecutar la liquidación técnica en XRPL Testnet es necesario configurar wallets, activos emitidos, `trust lines` y liquidez en el DEX. Los scripts principales están en `apps/api/src/modules/xrpl/scripts` y se ejecutan desde el workspace de la API.

Ejemplo de secuencia orientativa:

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

La configuración XRPL depende de las seeds definidas en `.env`. Aunque sean de Testnet, no deben publicarse.

## Comandos útiles

Backend:

```bash
npm run dev
npm run build
npm run test
npm run lint
npm run test:e2e -w apps/api
```

Panel:

```bash
npm run dev -w apps/ops-panel
npm run build -w apps/ops-panel
```

XRPL:

```bash
npm run xrpl:balances -w apps/api
npm run xrpl:ious:balances -w apps/api
npm run xrpl:dex:books -w apps/api
npm run xrpl:pay:cross-currency -w apps/api
```

## Documentación técnica

- [Ejecución local](docs/01-running-locally.md)
- [Flujo de pago](docs/02-payment-flow.md)
- [Seguridad, idempotencia y outbox](docs/03-security-idempotency-outbox.md)
- [Mensajería ISO 20022 y ACK técnico](docs/04-iso20022-ack.md)
- [Liquidación técnica en XRPL Testnet](docs/05-xrpl-settlement.md)
- [Ledger interno de doble entrada](docs/06-internal-ledger.md)
- [Ops panel y observabilidad](docs/07-observability-and-ops-panel.md)
- [Pruebas](docs/08-testing.md)
- [Limitaciones y líneas futuras](docs/09-limitations-and-future-work.md)

## Contexto académico

Proyecto desarrollado como Trabajo de Fin de Grado en Ingeniería Informática. El objetivo es validar un prototipo técnico de pagos inter-emisor, no desplegar una solución financiera productiva.
