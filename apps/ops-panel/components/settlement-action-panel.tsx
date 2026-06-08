'use client';

import type { ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { settlePaymentWithXrpl } from '../lib/api';
import type { SettlementResponse } from '../types/ops';

interface SettlementActionPanelProps {
  paymentId: string;
  paymentStatus: string;
  defaultDestinationAmount: string;
}

function calculateDefaultSendMax(amount: string) {
  const numericAmount = Number(amount);

  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return '';
  }

  return (Math.ceil(numericAmount * 1.1 * 100) / 100).toFixed(2);
}

function canCallSettlementEndpoint(status: string) {
  return [
    'ISO_ACK_ACCEPTED',
    'XRPL_SETTLEMENT_REQUESTED',
    'XRPL_SETTLEMENT_CONFIRMED',
    'SETTLED'
  ].includes(status);
}

function isFailedStatus(status: string) {
  return status === 'FAILED' || status.includes('FAILED');
}

export function SettlementActionPanel({
  paymentId,
  paymentStatus,
  defaultDestinationAmount
}: SettlementActionPanelProps) {
  const router = useRouter();

  const [destinationAmount, setDestinationAmount] = useState(
    defaultDestinationAmount
  );
  const [sendMax, setSendMax] = useState(() =>
    calculateDefaultSendMax(defaultDestinationAmount)
  );
  const [result, setResult] = useState<SettlementResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activityMessage, setActivityMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isSettled = paymentStatus === 'SETTLED';
  const isFailed = isFailedStatus(paymentStatus);
  const canSettle = canCallSettlementEndpoint(paymentStatus) && !isFailed;

  const actionLabel = useMemo(() => {
    if (isSettled) {
      return 'Comprobar idempotencia';
    }

    if (paymentStatus === 'XRPL_SETTLEMENT_CONFIRMED') {
      return 'Finalizar ledger y marcar SETTLED';
    }

    return 'Liquidar en XRPL';
  }, [isSettled, paymentStatus]);

  function handleInputChange(
    event: ChangeEvent<HTMLInputElement>,
    setter: (value: string) => void
  ) {
    setter(event.target.value);
  }

  async function executeSettlement() {
    if (!canSettle || isSubmitting) {
      return;
    }

    if (!isSettled) {
      const confirmed = window.confirm(
        'Esta acción ejecutará la orquestación de liquidación. Si el pago está en ISO_ACK_ACCEPTED, enviará una transacción real a XRPL Testnet. ¿Continuar?'
      );

      if (!confirmed) {
        return;
      }
    }

    setIsSubmitting(true);
    setResult(null);
    setError(null);
    setActivityMessage('Llamando al endpoint de liquidación...');

    const response = await settlePaymentWithXrpl(paymentId, {
      destinationAmount: destinationAmount.trim() || undefined,
      sendMax: sendMax.trim() || undefined
    });

    setIsSubmitting(false);

    if (response.error) {
      setActivityMessage('La llamada terminó con error.');
      setError(response.error);
      router.refresh();
      return;
    }

    setActivityMessage(
      'La llamada terminó correctamente. Refrescando detalle del pago...'
    );
    setResult(response.data);

    router.refresh();

    window.setTimeout(() => {
      router.refresh();
      setActivityMessage('Detalle actualizado. Si no ves cambios, pulsa Refrescar detalle.');
    }, 750);
  }

  return (
    <section className="section action-panel">
      <div className="section-header">
        <h2>Acción de liquidación</h2>
        <p>
          Ejecuta la orquestación XRPL desde la UI. La creación ISO y la
          liquidación se mantienen como fases separadas para poder observar el
          flujo E2E paso a paso.
        </p>
      </div>

      <div className="section-body">
        <div className="action-panel-grid">
          <div className="action-form">
            <div className="warning-box">
              <strong>Estado actual:</strong>{' '}
              <span className="code">{paymentStatus}</span>
              <br />
              <span>
                La ruta usada por el backend es liquidación cross-currency
                mediante path explícito sobre XRPL DEX.
              </span>
            </div>

            <div className="form-grid-2">
              <label>
                Destination amount
                <input
                  value={destinationAmount}
                  onChange={(event) =>
                    handleInputChange(event, setDestinationAmount)
                  }
                  disabled={isSubmitting || isSettled}
                  placeholder="2"
                />
              </label>

              <label>
                Send max
                <input
                  value={sendMax}
                  onChange={(event) => handleInputChange(event, setSendMax)}
                  disabled={isSubmitting || isSettled}
                  placeholder="2.2"
                />
              </label>
            </div>

            <div className="form-actions inline-actions">
              <button
                className="button button-primary"
                type="button"
                onClick={executeSettlement}
                disabled={!canSettle || isSubmitting}
              >
                {isSubmitting ? 'Ejecutando...' : actionLabel}
              </button>

              <button
                className="button button-secondary"
                type="button"
                onClick={() => router.refresh()}
                disabled={isSubmitting}
              >
                Refrescar detalle
              </button>
            </div>

            {activityMessage ? (
              <div className="info-box compact">
                {activityMessage}
              </div>
            ) : null}

            {!canSettle ? (
              <div className="empty-state compact">
                La liquidación solo está disponible para pagos en{' '}
                <span className="code">ISO_ACK_ACCEPTED</span>,{' '}
                <span className="code">XRPL_SETTLEMENT_REQUESTED</span>,{' '}
                <span className="code">XRPL_SETTLEMENT_CONFIRMED</span> o{' '}
                <span className="code">SETTLED</span>.
              </div>
            ) : null}
          </div>

          <aside className="action-result">
            <h3>Resultado de la acción</h3>

            {error ? (
              <div className="error-box compact">
                {error}
              </div>
            ) : null}

            {!result && !error ? (
              <div className="empty-state compact">
                Todavía no se ha ejecutado ninguna acción de liquidación desde
                esta pantalla.
              </div>
            ) : null}

            {result ? (
              <div className="success-box">
                <h4>
                  {result.alreadySettled
                    ? 'Pago ya estaba liquidado'
                    : 'Orquestación ejecutada'}
                </h4>

                <dl className="result-list">
                  <div>
                    <dt>Payment ID</dt>
                    <dd className="code">{result.paymentId}</dd>
                  </div>

                  <div>
                    <dt>Status</dt>
                    <dd>{result.status}</dd>
                  </div>

                  <div>
                    <dt>Already settled</dt>
                    <dd>{result.alreadySettled ? 'true' : 'false'}</dd>
                  </div>

                  {result.ledger ? (
                    <div>
                      <dt>Ledger transaction</dt>
                      <dd className="code">{result.ledger.transactionId}</dd>
                    </div>
                  ) : null}
                </dl>

                <pre className="json-block">
                  {JSON.stringify(result, null, 2)}
                </pre>
              </div>
            ) : null}
          </aside>
        </div>
      </div>
    </section>
  );
}