import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  API_BASE_URL,
  formatDateTime,
  formatDurationMs,
  getObservabilityMetricsSummary,
  getObservabilityMetricsSummaryApiUrl
} from '../../lib/api';
import type { ObservabilityMetricsSummary } from '../../types/ops';

export const dynamic = 'force-dynamic';

function formatPercent(value: number) {
  return `${new Intl.NumberFormat('es-ES', {
    maximumFractionDigits: 2
  }).format(value)} %`;
}

function formatNumber(value: number | null | undefined) {
  if (value === null || typeof value === 'undefined') {
    return '—';
  }

  return new Intl.NumberFormat('es-ES', {
    maximumFractionDigits: 2
  }).format(value);
}

function getStatusClass(status: string) {
  if (
    status === 'SETTLED' ||
    status === 'POSTED' ||
    status === 'DELIVERED'
  ) {
    return 'status status-settled';
  }

  if (
    status === 'FAILED' ||
    status === 'REVERSED' ||
    status.includes('FAILED')
  ) {
    return 'status status-failed';
  }

  if (
    status.includes('REQUESTED') ||
    status.includes('PROCESSING') ||
    status.includes('CONFIRMED') ||
    status.includes('ISO') ||
    status.includes('ACK') ||
    status === 'PROVISIONAL' ||
    status === 'PENDING'
  ) {
    return 'status status-processing';
  }

  return 'status status-default';
}

function StatusBadge({ status }: { status: string }) {
  return <span className={getStatusClass(status)}>{status}</span>;
}

function Section({
  title,
  description,
  children
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="section detail-section">
      <div className="section-header">
        <h2>{title}</h2>
        {description ? <p>{description}</p> : null}
      </div>
      <div className="section-body">{children}</div>
    </section>
  );
}

function MetricCard({
  title,
  value,
  description
}: {
  title: string;
  value: ReactNode;
  description?: string;
}) {
  return (
    <article className="card">
      <p className="card-title">{title}</p>
      <p className="card-value small-card-value">{value}</p>
      {description ? <p>{description}</p> : null}
    </article>
  );
}

function LatencyTable({ summary }: { summary: ObservabilityMetricsSummary }) {
  const rows = [
    {
      name: 'Pago → ACK',
      description: 'Desde creación del pago hasta ACK técnico recibido.',
      samples: summary.paymentToAckLatencySampleCount,
      average: summary.averagePaymentToAckLatencyMs,
      min: null,
      max: null
    },
    {
      name: 'ISO ACK',
      description: 'Desde XML pacs.009 construido hasta ACK técnico recibido.',
      samples: summary.isoAckLatencySampleCount,
      average: summary.averageIsoAckLatencyMs,
      min: null,
      max: null
    },
    {
      name: 'Espera ACK → solicitud XRPL',
      description:
        'Tiempo operativo entre ACK aceptado y pulsación/solicitud de settlement.',
      samples: summary.postAckToSettlementRequestLatencySampleCount,
      average: summary.averagePostAckToSettlementRequestLatencyMs,
      min: null,
      max: null
    },
    {
      name: 'Settlement XRPL',
      description:
        'Desde solicitud XRPL hasta confirmación o fallo persistido.',
      samples: summary.xrplSettlementLatencySampleCount,
      average: summary.averageXrplSettlementLatencyMs,
      min: summary.minXrplSettlementLatencyMs,
      max: summary.maxXrplSettlementLatencyMs
    },
    {
      name: 'Posting ledger',
      description:
        'Desde asiento provisional hasta asiento contable definitivo.',
      samples: summary.ledgerPostingLatencySampleCount,
      average: summary.averageLedgerPostingLatencyMs,
      min: null,
      max: null
    },
    {
      name: 'Reverso ledger',
      description:
        'Desde asiento provisional hasta reverso contable en flujo fallido.',
      samples: summary.ledgerReversalLatencySampleCount,
      average: summary.averageLedgerReversalLatencyMs,
      min: null,
      max: null
    },
    {
      name: 'Cierre settlement',
      description:
        'Desde solicitud XRPL hasta estado final SETTLED o FAILED.',
      samples: summary.settlementCompletionLatencySampleCount,
      average: summary.averageSettlementCompletionLatencyMs,
      min: null,
      max: null
    },
    {
      name: 'E2E total',
      description:
        'Desde creación del pago hasta estado final. Incluye espera operativa manual.',
      samples: summary.completedPaymentsMeasured,
      average: summary.averageEndToEndLatencyMs,
      min: summary.minEndToEndLatencyMs,
      max: summary.maxEndToEndLatencyMs
    }
  ];

  return (
    <div className="table-wrapper compact-table">
      <table>
        <thead>
          <tr>
            <th>Métrica</th>
            <th>Descripción</th>
            <th>Muestras</th>
            <th>Media</th>
            <th>Mín</th>
            <th>Máx</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}>
              <td>{row.name}</td>
              <td>{row.description}</td>
              <td>{row.samples}</td>
              <td>{formatDurationMs(row.average)}</td>
              <td>{formatDurationMs(row.min)}</td>
              <td>{formatDurationMs(row.max)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PaymentStatusTable({
  summary
}: {
  summary: ObservabilityMetricsSummary;
}) {
  const entries = Object.entries(summary.paymentStatusCounts);

  return (
    <div className="table-wrapper compact-table">
      <table>
        <thead>
          <tr>
            <th>Estado</th>
            <th>Pagos</th>
          </tr>
        </thead>
        <tbody>
          {entries.map(([status, count]) => (
            <tr key={status}>
              <td>
                <StatusBadge status={status} />
              </td>
              <td>{count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MetricsContent({
  summary
}: {
  summary: ObservabilityMetricsSummary;
}) {
  return (
    <>
      <section className="grid" aria-label="Resumen de pagos">
        <MetricCard
          title="Pagos totales"
          value={summary.totalPayments}
          description="Pagos registrados en PostgreSQL."
        />

        <MetricCard
          title="SETTLED"
          value={summary.settledPayments}
          description="Pagos liquidados correctamente."
        />

        <MetricCard
          title="En proceso"
          value={summary.inProgressPayments}
          description="Pagos aún no finalizados."
        />

        <MetricCard
          title="FAILED"
          value={summary.failedPayments}
          description="Pagos terminados en fallo."
        />
      </section>

      <section className="grid" aria-label="Tasas de éxito y fallo">
        <MetricCard
          title="Success rate global"
          value={formatPercent(summary.successRate)}
          description="SETTLED sobre pagos totales."
        />

        <MetricCard
          title="Failure rate global"
          value={formatPercent(summary.failureRate)}
          description="FAILED sobre pagos totales."
        />

        <MetricCard
          title="Success rate completados"
          value={formatPercent(summary.completedSuccessRate)}
          description="SETTLED sobre pagos finalizados."
        />

        <MetricCard
          title="Failure rate completados"
          value={formatPercent(summary.completedFailureRate)}
          description="FAILED sobre pagos finalizados."
        />
      </section>

      <div className="detail-stack">
        <Section
          title="Latencias de desempeño"
          description="Métricas calculadas desde Payment.createdAt y PaymentEvent."
        >
          <div className="warning-box compact">
            La latencia E2E total incluye la espera operativa manual entre el ACK
            ISO y la pulsación de liquidación XRPL. Para medir el tramo técnico
            de settlement, usa principalmente “Settlement XRPL” y “Cierre
            settlement”.
          </div>

          <LatencyTable summary={summary} />
        </Section>

        <Section
          title="Resiliencia outbox"
          description="Estado de entrega persistente y número de intentos."
        >
          <section className="grid" aria-label="Métricas outbox">
            <MetricCard
              title="Outbox total"
              value={summary.totalOutboxMessages}
            />

            <MetricCard
              title="DELIVERED"
              value={summary.outboxDeliveredCount}
            />

            <MetricCard
              title="FAILED"
              value={summary.outboxFailedCount}
            />

            <MetricCard
              title="Attempts media"
              value={formatNumber(summary.averageOutboxAttempts)}
              description={`Intentos totales: ${summary.totalOutboxAttempts}`}
            />
          </section>

          <div className="table-wrapper compact-table">
            <table>
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Mensajes</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <StatusBadge status="DELIVERED" />
                  </td>
                  <td>{summary.outboxDeliveredCount}</td>
                </tr>
                <tr>
                  <td>
                    <StatusBadge status="FAILED" />
                  </td>
                  <td>{summary.outboxFailedCount}</td>
                </tr>
                <tr>
                  <td>
                    <StatusBadge status="PENDING" />
                  </td>
                  <td>{summary.outboxPendingCount}</td>
                </tr>
                <tr>
                  <td>
                    <StatusBadge status="PROCESSING" />
                  </td>
                  <td>{summary.outboxProcessingCount}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Section>

        <Section
          title="Ledger"
          description="Estado agregado de transacciones contables."
        >
          <section className="grid" aria-label="Métricas ledger">
            <MetricCard
              title="Ledger TX total"
              value={summary.totalLedgerTransactions}
            />

            <MetricCard
              title="POSTED"
              value={summary.ledgerPostedCount}
            />

            <MetricCard
              title="PROVISIONAL"
              value={summary.ledgerProvisionalCount}
            />

            <MetricCard
              title="REVERSED"
              value={summary.ledgerReversedCount}
            />
          </section>
        </Section>

        <Section
          title="Pagos por estado"
          description="Distribución completa de estados de Payment."
        >
          <PaymentStatusTable summary={summary} />
        </Section>
      </div>
    </>
  );
}

export default async function MetricsPage() {
  const { data, error } = await getObservabilityMetricsSummary();

  return (
    <main className="page">
      <header className="header">
        <div>
          <h1>Observabilidad y métricas</h1>
          <p>
            Métricas agregadas de latencia E2E, settlement XRPL, ledger,
            éxito/fallo y resiliencia outbox.
          </p>
          <p>
            API backend:{' '}
            <span className="code">
              {API_BASE_URL}
            </span>
          </p>
        </div>

        <div className="header-actions">
          <Link className="button button-secondary" href="/">
            Volver al panel
          </Link>

          <a
            className="button button-secondary"
            href={getObservabilityMetricsSummaryApiUrl()}
            target="_blank"
            rel="noreferrer"
          >
            Ver JSON API
          </a>
        </div>
      </header>

      {error || !data ? (
        <div className="error-box">
          No se pudieron cargar las métricas:{' '}
          <strong>{error ?? 'respuesta vacía del backend'}</strong>
        </div>
      ) : (
        <>
          <div className="api-target">
            Datos obtenidos desde{' '}
            <span className="code">
              GET /observability/metrics/summary
            </span>
            . Generado en backend:{' '}
            <span className="code">
              {formatDateTime(data.generatedAt)}
            </span>
          </div>

          <MetricsContent summary={data} />
        </>
      )}
    </main>
  );
}