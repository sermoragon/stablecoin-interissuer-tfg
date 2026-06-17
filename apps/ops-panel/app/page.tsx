import Link from 'next/link';
import { CorrelationSearchForm } from '../components/correlation-search-form';
import {
  API_BASE_URL,
  formatDateTime,
  getPaymentDetailPanelPath,
  getRecentPayments
} from '../lib/api';
import type { RecentPaymentItem } from '../types/ops';

function getStatusClass(status: string) {
  if (status === 'SETTLED') {
    return 'status status-settled';
  }

  if (status === 'FAILED' || status.includes('FAILED')) {
    return 'status status-failed';
  }

  if (
    status.includes('REQUESTED') ||
    status.includes('PROCESSING') ||
    status.includes('CONFIRMED') ||
    status.includes('ISO') ||
    status.includes('ACK')
  ) {
    return 'status status-processing';
  }

  return 'status status-default';
}

function calculateSettledCount(payments: RecentPaymentItem[]) {
  return payments.filter((payment) => payment.status === 'SETTLED').length;
}

function calculateFailedCount(payments: RecentPaymentItem[]) {
  return payments.filter((payment) => payment.status.includes('FAILED')).length;
}

export default async function HomePage() {
  const { data, error } = await getRecentPayments(10);
  const payments = data?.items ?? [];

  const settledCount = calculateSettledCount(payments);
  const failedCount = calculateFailedCount(payments);
  const inProgressCount = payments.length - settledCount - failedCount;

  return (
    <main className="page">
      <header className="header">
        <div>
          <h1>Panel operativo inter-emisor</h1>
          <p>
            Vista mínima para observar pagos ISO 20022, eventos de orquestación,
            liquidación cross-currency mediante path explícito sobre XRPL DEX y
            auditoría contable.
          </p>
        </div>

        <div className="header-actions">
          <Link className="button button-primary" href="/payments/new">
            Crear pago ISO
          </Link>

          <Link className="button button-secondary" href="/metrics">
            Ver métricas
          </Link>

          <div className="api-badge">
            API backend:{' '}
            <span className="code">
              {API_BASE_URL}
            </span>
          </div>
        </div>
      </header>

      {error ? (
        <div className="error-box">
          No se pudo conectar con el backend: <strong>{error}</strong>
        </div>
      ) : null}

      <CorrelationSearchForm />

      <section className="grid" aria-label="Resumen operativo">
        <article className="card">
          <p className="card-title">Pagos cargados</p>
          <p className="card-value">{payments.length}</p>
        </article>

        <article className="card">
          <p className="card-title">SETTLED</p>
          <p className="card-value">{settledCount}</p>
        </article>

        <article className="card">
          <p className="card-title">En proceso</p>
          <p className="card-value">{inProgressCount}</p>
        </article>

        <article className="card">
          <p className="card-title">Fallidos</p>
          <p className="card-value">{failedCount}</p>
        </article>
      </section>

      <section className="section">
        <div className="section-header">
          <h2>Pagos recientes</h2>
          <p>
            Datos obtenidos desde <span className="code">GET /ops/payments/recent</span>.
            Desde este panel se puede crear un pago ISO simulado, consultar su
            detalle operativo, buscar por correlationId, lanzar la liquidación
            XRPL y abrir métricas agregadas de observabilidad.
          </p>
        </div>

        {payments.length === 0 ? (
          <div className="empty-state">
            No hay pagos recientes o el backend no tiene datos cargados.
          </div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Estado</th>
                  <th>Correlation ID</th>
                  <th>Instruction ID</th>
                  <th>Importe</th>
                  <th>Eventos</th>
                  <th>ISO</th>
                  <th>Ledger</th>
                  <th>Actualizado</th>
                  <th>Acción</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => (
                  <tr key={payment.id}>
                    <td>
                      <span className={getStatusClass(payment.status)}>
                        {payment.status}
                      </span>
                    </td>
                    <td className="code">{payment.correlationId}</td>
                    <td className="code">{payment.instructionId}</td>
                    <td>
                      {payment.amount} {payment.currency}
                    </td>
                    <td>{payment.counts.events}</td>
                    <td>{payment.counts.isoMessages}</td>
                    <td>{payment.counts.ledgerTransactions}</td>
                    <td>{formatDateTime(payment.updatedAt)}</td>
                    <td>
                      <Link
                        className="table-link"
                        href={getPaymentDetailPanelPath(payment.id)}
                      >
                        Detalle
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="next-steps">
        Punto 8 en curso: el backend ya calcula timings por pago y métricas
        agregadas. La página de métricas permite observar latencia E2E, latencia
        XRPL, posting contable, tasa de éxito/fallo y resiliencia outbox.
      </p>
    </main>
  );
}