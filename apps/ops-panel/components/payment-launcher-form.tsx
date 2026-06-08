'use client';

import type { ChangeEvent, FormEvent } from 'react';
import { useState } from 'react';
import {
  API_BASE_URL,
  getPaymentDetailPanelPath,
  simulatePayment
} from '../lib/api';
import type {
  CreateSimulatedPaymentRequest,
  SimulatedPaymentResponse
} from '../types/ops';

type FormState = Required<CreateSimulatedPaymentRequest>;

function createShortId() {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID().slice(0, 8).toUpperCase();
  }

  return Math.random().toString(36).slice(2, 10).toUpperCase();
}

function createTimestamp() {
  return new Date()
    .toISOString()
    .replace(/[-:.TZ]/g, '')
    .slice(0, 14);
}

function getTodayDate() {
  return new Date().toISOString().slice(0, 10);
}

function createDefaultFormState(): FormState {
  const suffix = `${createTimestamp()}-${createShortId()}`;

  return {
    instructionId: `INSTR-UI-${suffix}`,
    endToEndId: `E2E-UI-${suffix}`,
    correlationId: `CORR-UI-${suffix}`,
    amount: '2.00',
    currency: 'USD_A',
    settlementDate: getTodayDate(),
    debtorName: 'Issuer A Treasury',
    creditorName: 'Issuer B Treasury',
    debtorBic: 'ISSRAESMXXX',
    creditorBic: 'ISSRBESMXXX',
    remittanceInfo: 'TFG payment launched from ops panel'
  };
}

function createIdempotencyKey(correlationId: string) {
  return `IDEMP-${correlationId}-${createShortId()}`;
}

export function PaymentLauncherForm() {
  const [form, setForm] = useState<FormState>(() => createDefaultFormState());
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    createIdempotencyKey(createDefaultFormState().correlationId)
  );
  const [result, setResult] = useState<SimulatedPaymentResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function handleChange(
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) {
    const { name, value } = event.target;

    setForm((current) => ({
      ...current,
      [name]: value
    }));
  }

  function resetWithNewIds() {
    const nextForm = createDefaultFormState();

    setForm(nextForm);
    setIdempotencyKey(createIdempotencyKey(nextForm.correlationId));
    setResult(null);
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setIsSubmitting(true);
    setResult(null);
    setError(null);

    const payload: CreateSimulatedPaymentRequest = {
      instructionId: form.instructionId.trim(),
      endToEndId: form.endToEndId.trim(),
      correlationId: form.correlationId.trim(),
      amount: form.amount.trim(),
      currency: form.currency.trim(),
      settlementDate: form.settlementDate.trim(),
      debtorName: form.debtorName.trim(),
      creditorName: form.creditorName.trim(),
      debtorBic: form.debtorBic.trim(),
      creditorBic: form.creditorBic.trim(),
      remittanceInfo: form.remittanceInfo.trim() || undefined
    };

    const response = await simulatePayment(payload, idempotencyKey.trim());

    setIsSubmitting(false);

    if (response.error) {
      setError(response.error);
      return;
    }

    setResult(response.data);
  }

  const resultDetailUrl = result
    ? getPaymentDetailPanelPath(result.paymentId)
    : null;

  return (
    <div className="launcher-layout">
      <form className="form-card" onSubmit={handleSubmit}>
        <div className="form-card-header">
          <h2>Crear pago ISO simulado</h2>
          <p>
            Esta acción genera un pago en Emisor A, construye el pacs.009,
            lo envía mediante outbox hacia Emisor B y recibe el ACK técnico.
            La liquidación XRPL se lanzará en un subpaso posterior.
          </p>
        </div>

        <div className="form-section">
          <h3>Identificadores</h3>

          <div className="form-grid-3">
            <label>
              Instruction ID
              <input
                name="instructionId"
                value={form.instructionId}
                onChange={handleChange}
                required
              />
            </label>

            <label>
              End To End ID
              <input
                name="endToEndId"
                value={form.endToEndId}
                onChange={handleChange}
                required
              />
            </label>

            <label>
              Correlation ID
              <input
                name="correlationId"
                value={form.correlationId}
                onChange={handleChange}
                required
              />
            </label>
          </div>

          <label>
            Idempotency-Key
            <input
              value={idempotencyKey}
              onChange={(event) => setIdempotencyKey(event.target.value)}
              required
            />
          </label>
        </div>

        <div className="form-section">
          <h3>Importe y liquidación</h3>

          <div className="form-grid-3">
            <label>
              Importe
              <input
                name="amount"
                value={form.amount}
                onChange={handleChange}
                required
              />
            </label>

            <label>
              Moneda
              <select
                name="currency"
                value={form.currency}
                onChange={handleChange}
                required
              >
                <option value="USD_A">USD_A</option>
              </select>
            </label>

            <label>
              Fecha de liquidación ISO
              <input
                name="settlementDate"
                type="date"
                value={form.settlementDate}
                onChange={handleChange}
                required
              />
            </label>
          </div>
        </div>

        <div className="form-section">
          <h3>Partes FI-to-FI</h3>

          <div className="form-grid-2">
            <label>
              Deudor
              <input
                name="debtorName"
                value={form.debtorName}
                onChange={handleChange}
                required
              />
            </label>

            <label>
              Acreedor
              <input
                name="creditorName"
                value={form.creditorName}
                onChange={handleChange}
                required
              />
            </label>

            <label>
              BIC deudor
              <input
                name="debtorBic"
                value={form.debtorBic}
                onChange={handleChange}
                required
              />
            </label>

            <label>
              BIC acreedor
              <input
                name="creditorBic"
                value={form.creditorBic}
                onChange={handleChange}
                required
              />
            </label>
          </div>

          <label>
            Concepto / remittance info
            <textarea
              name="remittanceInfo"
              value={form.remittanceInfo}
              onChange={handleChange}
              rows={3}
            />
          </label>
        </div>

        <div className="form-actions">
          <button className="button button-primary" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Creando pago...' : 'Crear pago ISO'}
          </button>

          <button
            className="button button-secondary"
            type="button"
            onClick={resetWithNewIds}
            disabled={isSubmitting}
          >
            Generar nuevos IDs
          </button>
        </div>
      </form>

      <aside className="result-card">
        <h2>Resultado</h2>

        <div className="api-target">
          Backend:{' '}
          <span className="code">
            {API_BASE_URL}
          </span>
        </div>

        {error ? (
          <div className="error-box compact">
            {error}
          </div>
        ) : null}

        {!result && !error ? (
          <div className="empty-state compact">
            Todavía no se ha enviado ningún pago desde esta pantalla.
          </div>
        ) : null}

        {result ? (
          <div className="success-box">
            <h3>Pago creado</h3>

            <dl className="result-list">
              <div>
                <dt>Payment ID</dt>
                <dd className="code">{result.paymentId}</dd>
              </div>

              <div>
                <dt>Message ID</dt>
                <dd className="code">{result.messageId}</dd>
              </div>

              <div>
                <dt>Correlation ID</dt>
                <dd className="code">{result.correlationId}</dd>
              </div>

              {'ackStatus' in result ? (
                <div>
                  <dt>ACK técnico</dt>
                  <dd>{result.ackStatus}</dd>
                </div>
              ) : null}

              {'deliveryStatus' in result ? (
                <div>
                  <dt>Outbox</dt>
                  <dd>{result.deliveryStatus}</dd>
                </div>
              ) : null}
            </dl>

            {resultDetailUrl ? (
              <a
                className="button button-secondary full-width"
                href={resultDetailUrl}
                >
                Abrir detalle operativo del pago
              </a>
            ) : null}

            <pre className="json-block">
              {JSON.stringify(result, null, 2)}
            </pre>
          </div>
        ) : null}
      </aside>
    </div>
  );
}