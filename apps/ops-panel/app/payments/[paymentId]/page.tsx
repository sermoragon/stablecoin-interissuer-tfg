import Link from 'next/link';
import type { ReactNode } from 'react';
import { SettlementActionPanel } from '../../../components/settlement-action-panel';
import {
  formatDateTime,
  formatDurationMs,
  getPaymentDetail,
  getPaymentDetailApiUrl
} from '../../../lib/api';
import {
  getPaymentTimings,
  getPaymentTimingsApiUrl
} from '../../../lib/observability-api';
import type {
  IsoMessage,
  LedgerBalance,
  LedgerTransaction,
  OutboxMessage,
  PaymentDetailResponse,
  TimelineEvent
} from '../../../types/ops';
import type { PaymentTimings } from '../../../types/observability';

export const dynamic = 'force-dynamic';

interface PaymentDetailPageProps {
  params: Promise<{
    paymentId: string;
  }>;
}

function getStatusClass(status: string) {
  if (status === 'SETTLED' || status === 'POSTED' || status === 'CONFIRMED') {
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
    status === 'PROVISIONAL'
  ) {
    return 'status status-processing';
  }

  return 'status status-default';
}

function formatOptionalDateTime(value: string | null | undefined) {
  return value ? formatDateTime(value) : '—';
}

function formatScalar(value: unknown) {
  if (value === null || typeof value === 'undefined') {
    return '—';
  }

  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }

  if (typeof value === 'string' || typeof value === 'number') {
    return String(value);
  }

  return JSON.stringify(value);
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

function InfoGrid({ children }: { children: ReactNode }) {
  return <dl className="info-grid">{children}</dl>;
}

function InfoItem({
  label,
  value,
  code = false
}: {
  label: string;
  value: ReactNode;
  code?: boolean;
}) {
  return (
    <div className="info-item">
      <dt>{label}</dt>
      <dd className={code ? 'code' : undefined}>{value}</dd>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  return <span className={getStatusClass(status)}>{status}</span>;
}

function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre className="data-block">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

function XmlBlock({ value }: { value: string }) {
  return <pre className="data-block xml-block">{value}</pre>;
}

function LatencyTable({ timings }: { timings: PaymentTimings }) {
  const rows = [
    {
      name: 'Pago → ACK',
      value: timings.paymentToAckLatencyMs,
      description:
        'Desde creación del pago hasta recepción del ACK técnico.'
    },
    {
      name: 'ISO ACK',
      value: timings.isoAckLatencyMs,
      description:
        'Desde construcción del pacs.009 hasta recepción del ACK técnico.'
    },
    {
      name: 'Espera ACK → XRPL',
      value: timings.postAckToSettlementRequestLatencyMs,
      description:
        'Tiempo operativo entre ACK aceptado y solicitud de settlement XRPL.'
    },
    {
      name: 'Settlement XRPL',
      value: timings.xrplSettlementLatencyMs,
      description:
        'Desde solicitud XRPL hasta confirmación o fallo de la transacción.'
    },
    {
      name: 'Posting ledger',
      value: timings.ledgerPostingLatencyMs,
      description:
        'Desde asiento provisional hasta asiento contable definitivo.'
    },
    {
      name: 'Reversal ledger',
      value: timings.ledgerReversalLatencyMs,
      description:
        'Desde asiento provisional hasta reverso contable en flujo fallido.'
    },
    {
      name: 'Cierre settlement',
      value: timings.settlementCompletionLatencyMs,
      description:
        'Desde solicitud XRPL hasta estado final SETTLED o FAILED.'
    },
    {
      name: 'E2E total',
      value: timings.endToEndLatencyMs,
      description:
        'Desde creación del pago hasta estado final. Incluye espera manual.'
    }
  ];

  return (
    <div className="table-wrapper compact-table">
      <table>
        <thead>
          <tr>
            <th>Métrica</th>
            <th>Valor</th>
            <th>Interpretación</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}>
              <td>{row.name}</td>
              <td>{formatDurationMs(row.value)}</td>
              <td>{row.description}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TimingsSection({
  timings,
  error
}: {
  timings: PaymentTimings | null;
  error: string | null;
}) {
  return (
    <Section
      title="Timings y observabilidad del pago"
      description="Latencias calculadas desde eventos persistidos del pago."
    >
      {error || !timings ? (
        <div className="warning-box">
          No se pudieron cargar los timings de observabilidad:{' '}
          <strong>{error ?? 'respuesta vacía del backend'}</strong>
        </div>
      ) : (
        <div className="stack">
          <div className="warning-box compact">
            La latencia E2E total incluye la espera operativa manual entre el ACK
            ISO y la solicitud de liquidación XRPL. Para analizar el tramo
            técnico de settlement, usa principalmente “Settlement XRPL” y
            “Cierre settlement”.
          </div>

          <InfoGrid>
            <InfoItem
              label="Payment ID"
              value={timings.paymentId}
              code
            />
            <InfoItem
              label="Correlation ID"
              value={timings.correlationId}
              code
            />
            <InfoItem
              label="Estado"
              value={<StatusBadge status={timings.status} />}
            />
            <InfoItem
              label="Eventos medidos"
              value={timings.eventCount}
            />
            <InfoItem
              label="Creado"
              value={formatOptionalDateTime(timings.paymentCreatedAt)}
            />
            <InfoItem
              label="ACK recibido"
              value={formatOptionalDateTime(timings.ackReceivedAt)}
            />
            <InfoItem
              label="XRPL solicitado"
              value={formatOptionalDateTime(timings.xrplRequestedAt)}
            />
            <InfoItem
              label="XRPL confirmado"
              value={formatOptionalDateTime(timings.xrplConfirmedAt)}
            />
            <InfoItem
              label="XRPL fallido"
              value={formatOptionalDateTime(timings.xrplFailedAt)}
            />
            <InfoItem
              label="Ledger provisional"
              value={formatOptionalDateTime(timings.ledgerProvisionalAt)}
            />
            <InfoItem
              label="Ledger posted"
              value={formatOptionalDateTime(timings.ledgerPostedAt)}
            />
            <InfoItem
              label="Ledger reversed"
              value={formatOptionalDateTime(timings.ledgerReversedAt)}
            />
            <InfoItem
              label="Estado final"
              value={formatOptionalDateTime(timings.finalStateAt)}
            />
          </InfoGrid>

          <LatencyTable timings={timings} />
        </div>
      )}
    </Section>
  );
}

function TimelineSection({ events }: { events: TimelineEvent[] }) {
  return (
    <Section
      title="Timeline de estados y eventos"
      description="Secuencia completa de eventos persistidos para el pago."
    >
      {events.length === 0 ? (
        <div className="empty-state compact">No hay eventos registrados.</div>
      ) : (
        <ol className="timeline-list">
          {events.map((event, index) => (
            <li key={event.id} className="timeline-item">
              <div className="timeline-marker">{index + 1}</div>

              <div className="timeline-content">
                <div className="timeline-heading">
                  <span className="code">{event.type}</span>
                  <span>{formatDateTime(event.createdAt)}</span>
                </div>

                <JsonBlock value={event.payload} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}

function IsoMessagesSection({ messages }: { messages: IsoMessage[] }) {
  return (
    <Section
      title="Mensajes ISO"
      description="Mensajes pacs.009 y ACK técnico persistidos durante el flujo."
    >
      {messages.length === 0 ? (
        <div className="empty-state compact">
          No hay mensajes ISO asociados a este pago.
        </div>
      ) : (
        <div className="stack">
          {messages.map((message) => (
            <article className="sub-card" key={message.id}>
              <div className="sub-card-header">
                <div>
                  <h3>
                    {message.messageType} · {message.direction}
                  </h3>
                  <p className="code">{message.messageId}</p>
                </div>
                <span className="status status-default">
                  {message.sender} → {message.receiver}
                </span>
              </div>

              <InfoGrid>
                <InfoItem label="Correlation ID" value={message.correlationId} code />
                <InfoItem
                  label="Related message"
                  value={message.relatedMessageId ?? '—'}
                  code
                />
                <InfoItem
                  label="Creado"
                  value={formatDateTime(message.createdAt)}
                />
              </InfoGrid>

              <h4>XML bruto</h4>
              <XmlBlock value={message.rawXml} />

              <h4>JSON parseado</h4>
              <JsonBlock value={message.parsedJson} />
            </article>
          ))}
        </div>
      )}
    </Section>
  );
}

function XrplSection({ data }: { data: PaymentDetailResponse }) {
  const { xrpl } = data;

  return (
    <Section
      title="Liquidación XRPL"
      description="Resumen de la liquidación cross-currency mediante path explícito sobre XRPL DEX."
    >
      <InfoGrid>
        <InfoItem label="Estado XRPL" value={<StatusBadge status={xrpl.status} />} />
        <InfoItem label="Modo" value={xrpl.settlementMode} code />
        <InfoItem label="Ruta" value={xrpl.route} code />
        <InfoItem label="Engine result" value={xrpl.engineResult ?? '—'} code />
        <InfoItem label="Validated" value={formatScalar(xrpl.validated)} code />
        <InfoItem label="Ledger index" value={formatScalar(xrpl.ledgerIndex)} code />
        <InfoItem label="Tx hash" value={xrpl.txHash ?? '—'} code />
        <InfoItem label="From" value={xrpl.from ?? '—'} code />
        <InfoItem label="To" value={xrpl.to ?? '—'} code />
      </InfoGrid>

      <div className="detail-grid">
        <div>
          <h3>Importes y ruta</h3>
          <JsonBlock
            value={{
              sourceAmount: xrpl.sourceAmount,
              destinationAmount: xrpl.destinationAmount,
              sendMax: xrpl.sendMax,
              deliveredAmount: xrpl.deliveredAmount,
              paths: xrpl.paths
            }}
          />
        </div>

        <div>
          <h3>Eventos XRPL</h3>
          <JsonBlock
            value={{
              requested: xrpl.requested,
              confirmed: xrpl.confirmed,
              failed: xrpl.failed,
              error: xrpl.error
            }}
          />
        </div>
      </div>
    </Section>
  );
}

function AggregateBalanceTable({ balances }: { balances: LedgerBalance[] }) {
  if (balances.length === 0) {
    return (
      <div className="empty-state compact">
        No hay balance agregado para este pago.
      </div>
    );
  }

  return (
    <div className="table-wrapper compact-table">
      <table>
        <thead>
          <tr>
            <th>Currency</th>
            <th>Debit</th>
            <th>Credit</th>
            <th>Balanced</th>
          </tr>
        </thead>
        <tbody>
          {balances.map((balance) => (
            <tr key={balance.currency}>
              <td>{balance.currency}</td>
              <td>{balance.debit}</td>
              <td>{balance.credit}</td>
              <td>
                <StatusBadge status={balance.balanced ? 'BALANCED' : 'UNBALANCED'} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LedgerTransactionCard({
  transaction
}: {
  transaction: LedgerTransaction;
}) {
  return (
    <article className="sub-card">
      <div className="sub-card-header">
        <div>
          <h3>{transaction.type}</h3>
          <p className="code">{transaction.id}</p>
        </div>
        <StatusBadge status={transaction.status} />
      </div>

      <InfoGrid>
        <InfoItem label="Amount" value={`${transaction.amount} ${transaction.currency}`} />
        <InfoItem label="Reference" value={transaction.reference} code />
        <InfoItem label="Balanced" value={transaction.balanced ? 'true' : 'false'} code />
        <InfoItem label="Creado" value={formatDateTime(transaction.createdAt)} />
        <InfoItem label="Posted at" value={formatOptionalDateTime(transaction.postedAt)} />
        <InfoItem label="Reversed at" value={formatOptionalDateTime(transaction.reversedAt)} />
      </InfoGrid>

      <h4>Balance de la transacción</h4>
      <AggregateBalanceTable balances={transaction.balance} />

      <h4>Asientos</h4>
      <div className="table-wrapper compact-table">
        <table>
          <thead>
            <tr>
              <th>Side</th>
              <th>Account</th>
              <th>Amount</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {transaction.entries.map((entry) => (
              <tr key={entry.id}>
                <td>
                  <StatusBadge status={entry.side} />
                </td>
                <td>
                  <div>{entry.accountName}</div>
                  <div className="code">{entry.accountCode}</div>
                </td>
                <td>
                  {entry.amount} {entry.currency}
                </td>
                <td>{formatDateTime(entry.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}

function LedgerSection({ data }: { data: PaymentDetailResponse }) {
  return (
    <Section
      title="Ledger y auditoría contable"
      description="Asientos de doble entrada e invariante DEBIT = CREDIT."
    >
      <h3>Balance agregado</h3>
      <AggregateBalanceTable balances={data.ledger.aggregateBalance} />

      <h3>Transacciones ledger</h3>
      {data.ledger.ledgerTransactions.length === 0 ? (
        <div className="empty-state compact">
          No hay transacciones contables para este pago.
        </div>
      ) : (
        <div className="stack">
          {data.ledger.ledgerTransactions.map((transaction) => (
            <LedgerTransactionCard
              key={transaction.id}
              transaction={transaction}
            />
          ))}
        </div>
      )}
    </Section>
  );
}

function OutboxSection({ messages }: { messages: OutboxMessage[] }) {
  return (
    <Section
      title="Outbox"
      description="Mensajes persistidos para entrega segura y reintentos."
    >
      {messages.length === 0 ? (
        <div className="empty-state compact">
          No hay mensajes outbox asociados a este pago.
        </div>
      ) : (
        <div className="table-wrapper compact-table">
          <table>
            <thead>
              <tr>
                <th>Status</th>
                <th>Message</th>
                <th>Target</th>
                <th>Attempts</th>
                <th>Delivered</th>
                <th>Last error</th>
              </tr>
            </thead>
            <tbody>
              {messages.map((message) => (
                <tr key={message.id}>
                  <td>
                    <StatusBadge status={message.status} />
                  </td>
                  <td>
                    <div className="code">{message.messageId}</div>
                    <div>{message.messageType}</div>
                  </td>
                  <td>
                    <div>{message.httpMethod}</div>
                    <div className="code">{message.targetPath}</div>
                  </td>
                  <td>
                    {message.attemptCount} / {message.maxAttempts}
                  </td>
                  <td>{formatOptionalDateTime(message.deliveredAt)}</td>
                  <td>{message.lastError ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function PaymentOverview({ data }: { data: PaymentDetailResponse }) {
  const { payment } = data;

  return (
    <Section
      title="Resumen del pago"
      description="Datos principales del pago inter-emisor."
    >
      <InfoGrid>
        <InfoItem label="Payment ID" value={payment.id} code />
        <InfoItem label="Estado" value={<StatusBadge status={payment.status} />} />
        <InfoItem label="Correlation ID" value={payment.correlationId} code />
        <InfoItem label="Instruction ID" value={payment.instructionId} code />
        <InfoItem label="End to End ID" value={payment.endToEndId} code />
        <InfoItem label="Importe" value={`${payment.amount} ${payment.currency}`} />
        <InfoItem label="Emisor origen" value={payment.senderIssuer} />
        <InfoItem label="Emisor destino" value={payment.receiverIssuer} />
        <InfoItem label="Deudor" value={payment.debtorName} />
        <InfoItem label="Acreedor" value={payment.creditorName} />
        <InfoItem label="BIC deudor" value={payment.debtorBic} code />
        <InfoItem label="BIC acreedor" value={payment.creditorBic} code />
        <InfoItem label="Remittance info" value={payment.remittanceInfo ?? '—'} />
        <InfoItem label="Creado" value={formatDateTime(payment.createdAt)} />
        <InfoItem label="Actualizado" value={formatDateTime(payment.updatedAt)} />
      </InfoGrid>
    </Section>
  );
}

export default async function PaymentDetailPage({
  params
}: PaymentDetailPageProps) {
  const { paymentId } = await params;

  const [detailResult, timingsResult] = await Promise.all([
    getPaymentDetail(paymentId),
    getPaymentTimings(paymentId)
  ]);

  const { data, error } = detailResult;
  const { data: timings, error: timingsError } = timingsResult;

  if (error || !data) {
    return (
      <main className="page">
        <header className="header">
          <div>
            <h1>Detalle del pago</h1>
            <p className="code">{paymentId}</p>
          </div>

          <div className="header-actions">
            <Link className="button button-secondary" href="/">
              Volver al panel
            </Link>
          </div>
        </header>

        <div className="error-box">
          No se pudo cargar el detalle del pago: <strong>{error}</strong>
        </div>
      </main>
    );
  }

  return (
    <main className="page">
      <header className="header">
        <div>
          <h1>Detalle operativo del pago</h1>
          <p>
            Trazabilidad completa por <span className="code">paymentId</span> y{' '}
            <span className="code">correlationId</span>.
          </p>
        </div>

        <div className="header-actions">
          <Link className="button button-secondary" href="/">
            Volver al panel
          </Link>

          <a
            className="button button-secondary"
            href={getPaymentDetailApiUrl(data.payment.id)}
            target="_blank"
            rel="noreferrer"
          >
            Ver JSON API
          </a>

          <a
            className="button button-secondary"
            href={getPaymentTimingsApiUrl(data.payment.id)}
            target="_blank"
            rel="noreferrer"
          >
            Ver timings JSON
          </a>
        </div>
      </header>

      <section className="grid" aria-label="Resumen técnico">
        <article className="card">
          <p className="card-title">Estado</p>
          <p className="card-value small-card-value">{data.payment.status}</p>
        </article>

        <article className="card">
          <p className="card-title">Eventos</p>
          <p className="card-value">{data.counts.events}</p>
        </article>

        <article className="card">
          <p className="card-title">Mensajes ISO</p>
          <p className="card-value">{data.counts.isoMessages}</p>
        </article>

        <article className="card">
          <p className="card-title">Ledger TX</p>
          <p className="card-value">{data.counts.ledgerTransactions}</p>
        </article>

        <article className="card">
          <p className="card-title">Latencia XRPL</p>
          <p className="card-value small-card-value">
            {formatDurationMs(timings?.xrplSettlementLatencyMs)}
          </p>
        </article>

        <article className="card">
          <p className="card-title">E2E total</p>
          <p className="card-value small-card-value">
            {formatDurationMs(timings?.endToEndLatencyMs)}
          </p>
        </article>
      </section>

      <div className="detail-stack">
        <PaymentOverview data={data} />

        <SettlementActionPanel
          paymentId={data.payment.id}
          paymentStatus={data.payment.status}
          defaultDestinationAmount={data.payment.amount}
        />

        <TimingsSection timings={timings} error={timingsError} />
        <TimelineSection events={data.timeline} />
        <IsoMessagesSection messages={data.isoMessages} />
        <XrplSection data={data} />
        <LedgerSection data={data} />
        <OutboxSection messages={data.outboxMessages} />
      </div>
    </main>
  );
}