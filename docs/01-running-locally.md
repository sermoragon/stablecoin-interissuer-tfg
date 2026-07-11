# Ejecución local

Este documento resume cómo levantar el prototipo en local. La ejecución completa utiliza:

- PostgreSQL mediante Docker Compose;
- API NestJS en `apps/api`;
- panel operativo Next.js en `apps/ops-panel`;
- XRPL Testnet para la liquidación técnica.

## 1. Requisitos

- Node.js y npm.
- Docker y Docker Compose.
- Acceso a Internet para usar XRPL Testnet.
- Seeds de wallets XRPL Testnet si se quiere ejecutar la parte de liquidación real.

## 2. Instalación

Desde la raíz del repositorio:

```bash
npm install
```

## 3. Base de datos

Levantar PostgreSQL:

```bash
docker compose up -d
```

El `docker-compose.yml` incluido configura PostgreSQL con estos valores:

```text
POSTGRES_USER=tfg_user
POSTGRES_PASSWORD=tfg_pass
POSTGRES_DB=tfg_db
```

Por tanto, la URL local recomendada es:

```text
DATABASE_URL=postgresql://tfg_user:tfg_pass@localhost:5432/tfg_db?schema=public
```

## 4. Variables de entorno

Crear ficheros de entorno desde el ejemplo:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/api/.env.example .env
```

El fichero `apps/api/.env` es usado por la API cuando se ejecuta el backend. El fichero `.env` en la raíz facilita el uso de Prisma CLI desde la raíz del repositorio.

Ajustar al menos:

```text
DATABASE_URL=postgresql://tfg_user:tfg_pass@localhost:5432/tfg_db?schema=public
ISSUER_B_BASE_URL=http://localhost:3000
ISSUER_A_TO_ISSUER_B_HMAC_SECRET=dev-only-issuer-a-to-b-secret
HMAC_MAX_CLOCK_SKEW_SECONDS=300
```

Para XRPL Testnet, completar cuando corresponda:

```text
XRPL_ISSUER_A_TREASURY_SEED=
XRPL_ISSUER_B_TREASURY_SEED=
XRPL_ISSUER_A_COLD_SEED=
XRPL_ISSUER_B_COLD_SEED=
XRPL_MARKET_MAKER_SEED=
```

No subir `.env` reales al repositorio.

## 5. Prisma

Ejecutar migraciones y generar el cliente de Prisma:

```bash
npx prisma migrate dev --schema prisma/schema.prisma
npx prisma generate --schema prisma/schema.prisma
```

## 6. Arrancar la API

Desde la raíz:

```bash
npm run dev
```

La API queda disponible en:

```text
http://localhost:3000
```

Endpoint básico de salud:

```bash
curl http://localhost:3000/health
```

## 7. Arrancar el panel operativo

En otra terminal:

```bash
npm run dev -w apps/ops-panel
```

El panel queda disponible en:

```text
http://localhost:3001
```

Rutas principales:

```text
/                   Panel principal y pagos recientes
/payments/new       Creación de pago simulado
/payments/:id       Detalle operativo del pago
/metrics            Métricas de observabilidad
```

## 8. Preparación XRPL Testnet

La liquidación técnica requiere wallets financiadas, activos emitidos, `trust lines` y liquidez en el DEX. Los scripts se ejecutan desde el workspace de la API.

Secuencia orientativa:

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

Scripts de consulta:

```bash
npm run xrpl:balances -w apps/api
npm run xrpl:ious:balances -w apps/api
npm run xrpl:dex:books -w apps/api
```

Script de prueba directa de pago `cross-currency`:

```bash
npm run xrpl:pay:cross-currency -w apps/api
```

## 9. Flujo manual mínimo

1. Levantar PostgreSQL.
2. Ejecutar migraciones Prisma.
3. Arrancar la API.
4. Arrancar el panel.
5. Abrir `http://localhost:3001/payments/new`.
6. Crear un pago simulado.
7. Abrir el detalle del pago.
8. Ejecutar la liquidación XRPL desde el panel.
9. Revisar estado `SETTLED`, resultado XRPL, ledger interno y métricas.

## 10. Comandos de pruebas

```bash
npm run test -w apps/api
npm run test:e2e -w apps/api
npm run build -w apps/api
npm run lint -w apps/api
```

## 11. Problemas frecuentes

### Error de conexión a PostgreSQL

Comprobar que Docker está levantado:

```bash
docker ps
```

Comprobar que `DATABASE_URL` coincide con las credenciales del `docker-compose.yml`.

### Prisma no encuentra `DATABASE_URL`

Si se ejecutan comandos Prisma desde la raíz, crear también `.env` en la raíz con la misma `DATABASE_URL`.

### XRPL indica que falta una seed

Completar las variables `XRPL_*_SEED` necesarias en `apps/api/.env`.

### La outbox no entrega mensajes

Revisar:

```text
OUTBOX_POLLING_ENABLED=true
ISSUER_B_BASE_URL=http://localhost:3000
```

También se puede consultar el detalle del pago desde el panel, donde se muestra el estado de la outbox.
