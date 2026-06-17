import { NotFoundException } from '@nestjs/common';
import {
  LedgerTransactionStatus,
  OutboxStatus,
  PaymentStatus,
} from '@prisma/client';
import { ObservabilityService } from '../observability.service';

describe('ObservabilityService', () => {
  const paymentId = 'payment-1';
  const correlationId = 'CORR-1';

  let prisma: any;
  let service: ObservabilityService;

  beforeEach(() => {
    prisma = {
      payment: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
      },
      outboxMessage: {
        findMany: jest.fn(),
      },
      ledgerTransaction: {
        findMany: jest.fn(),
      },
    };

    service = new ObservabilityService(prisma);
  });

  it('calculates timings for a settled payment', async () => {
    prisma.payment.findUnique.mockResolvedValue({
      id: paymentId,
      correlationId,
      instructionId: 'INST-1',
      endToEndId: 'E2E-1',
      status: PaymentStatus.SETTLED,
      createdAt: new Date('2026-06-08T10:00:00.000Z'),
      updatedAt: new Date('2026-06-08T10:00:22.000Z'),
      events: [
        event('ISO_PACS009_BUILT', '2026-06-08T10:00:01.000Z'),
        event('ISO_PACS009_RECEIVED', '2026-06-08T10:00:02.000Z'),
        event('ISO_TECH_ACK_SENT', '2026-06-08T10:00:03.000Z'),
        event('ISO_TECH_ACK_RECEIVED', '2026-06-08T10:00:04.000Z'),
        event(
          'LEDGER_SETTLEMENT_PROVISIONAL_CREATED',
          '2026-06-08T10:00:11.000Z',
        ),
        event(
          'XRPL_CROSS_CURRENCY_PAYMENT_REQUESTED',
          '2026-06-08T10:00:12.000Z',
        ),
        event(
          'XRPL_CROSS_CURRENCY_PAYMENT_CONFIRMED',
          '2026-06-08T10:00:20.000Z',
        ),
        event('LEDGER_SETTLEMENT_POSTED', '2026-06-08T10:00:21.000Z'),
        event(
          'PAYMENT_STATUS_CHANGED',
          '2026-06-08T10:00:22.000Z',
          {
            from: PaymentStatus.XRPL_SETTLEMENT_CONFIRMED,
            to: PaymentStatus.SETTLED,
          },
        ),
      ],
    });

    const result = await service.getPaymentTimings(paymentId);

    expect(result).toMatchObject({
      paymentId,
      correlationId,
      status: PaymentStatus.SETTLED,
      eventCount: 9,
      paymentCreatedAt: '2026-06-08T10:00:00.000Z',
      isoBuiltAt: '2026-06-08T10:00:01.000Z',
      ackReceivedAt: '2026-06-08T10:00:04.000Z',
      xrplRequestedAt: '2026-06-08T10:00:12.000Z',
      xrplConfirmedAt: '2026-06-08T10:00:20.000Z',
      ledgerProvisionalAt: '2026-06-08T10:00:11.000Z',
      ledgerPostedAt: '2026-06-08T10:00:21.000Z',
      finalStateAt: '2026-06-08T10:00:22.000Z',
      paymentToAckLatencyMs: 4000,
      isoAckLatencyMs: 3000,
      postAckToSettlementRequestLatencyMs: 8000,
      xrplSettlementLatencyMs: 8000,
      ledgerPostingLatencyMs: 10000,
      ledgerReversalLatencyMs: null,
      settlementCompletionLatencyMs: 10000,
      endToEndLatencyMs: 22000,
    });

    expect(prisma.payment.findUnique).toHaveBeenCalledWith({
      where: {
        id: paymentId,
      },
      select: expect.objectContaining({
        events: expect.any(Object),
      }),
    });
  });

  it('calculates available timings for a failed payment', async () => {
    prisma.payment.findUnique.mockResolvedValue({
      id: paymentId,
      correlationId,
      instructionId: 'INST-1',
      endToEndId: 'E2E-1',
      status: PaymentStatus.FAILED,
      createdAt: new Date('2026-06-08T11:00:00.000Z'),
      updatedAt: new Date('2026-06-08T11:00:17.000Z'),
      events: [
        event('ISO_PACS009_BUILT', '2026-06-08T11:00:01.000Z'),
        event('ISO_TECH_ACK_RECEIVED', '2026-06-08T11:00:04.000Z'),
        event(
          'LEDGER_SETTLEMENT_PROVISIONAL_CREATED',
          '2026-06-08T11:00:09.000Z',
        ),
        event(
          'XRPL_CROSS_CURRENCY_PAYMENT_REQUESTED',
          '2026-06-08T11:00:10.000Z',
        ),
        event(
          'XRPL_CROSS_CURRENCY_PAYMENT_FAILED',
          '2026-06-08T11:00:15.000Z',
        ),
        event('LEDGER_SETTLEMENT_REVERSED', '2026-06-08T11:00:16.000Z'),
        event(
          'PAYMENT_STATUS_CHANGED',
          '2026-06-08T11:00:17.000Z',
          {
            from: PaymentStatus.XRPL_SETTLEMENT_FAILED,
            to: PaymentStatus.FAILED,
          },
        ),
      ],
    });

    const result = await service.getPaymentTimings(paymentId);

    expect(result).toMatchObject({
      status: PaymentStatus.FAILED,
      xrplConfirmedAt: null,
      xrplFailedAt: '2026-06-08T11:00:15.000Z',
      ledgerPostedAt: null,
      ledgerReversedAt: '2026-06-08T11:00:16.000Z',
      paymentToAckLatencyMs: 4000,
      isoAckLatencyMs: 3000,
      postAckToSettlementRequestLatencyMs: 6000,
      xrplSettlementLatencyMs: 5000,
      ledgerPostingLatencyMs: null,
      ledgerReversalLatencyMs: 7000,
      settlementCompletionLatencyMs: 7000,
      endToEndLatencyMs: 17000,
    });
  });

  it('uses payment.updatedAt as finalStateAt when the final status event is missing', async () => {
    prisma.payment.findUnique.mockResolvedValue({
      id: paymentId,
      correlationId,
      instructionId: 'INST-1',
      endToEndId: 'E2E-1',
      status: PaymentStatus.SETTLED,
      createdAt: new Date('2026-06-08T12:00:00.000Z'),
      updatedAt: new Date('2026-06-08T12:00:30.000Z'),
      events: [],
    });

    const result = await service.getPaymentTimings(paymentId);

    expect(result.finalStateAt).toBe('2026-06-08T12:00:30.000Z');
    expect(result.endToEndLatencyMs).toBe(30000);
    expect(result.settlementCompletionLatencyMs).toBeNull();
  });

  it('throws NotFoundException when the payment does not exist', async () => {
    prisma.payment.findUnique.mockResolvedValue(null);

    await expect(service.getPaymentTimings(paymentId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('calculates aggregated observability metrics', async () => {
    prisma.payment.findMany.mockResolvedValue([
      settledPayment(),
      failedPayment(),
      inProgressPayment(),
    ]);

    prisma.outboxMessage.findMany.mockResolvedValue([
      outboxMessage(OutboxStatus.DELIVERED, 1),
      outboxMessage(OutboxStatus.FAILED, 5),
      outboxMessage(OutboxStatus.PENDING, 0),
      outboxMessage(OutboxStatus.PROCESSING, 2),
    ]);

    prisma.ledgerTransaction.findMany.mockResolvedValue([
      ledgerTransaction(LedgerTransactionStatus.POSTED),
      ledgerTransaction(LedgerTransactionStatus.REVERSED),
      ledgerTransaction(LedgerTransactionStatus.PROVISIONAL),
    ]);

    const result = await service.getMetricsSummary();

    expect(result).toMatchObject({
      totalPayments: 3,
      settledPayments: 1,
      failedPayments: 1,
      completedPayments: 2,
      inProgressPayments: 1,
      successRate: 33.33,
      failureRate: 33.33,
      completedSuccessRate: 50,
      completedFailureRate: 50,

      paymentToAckLatencySampleCount: 3,
      averagePaymentToAckLatencyMs: 3667,

      isoAckLatencySampleCount: 3,
      averageIsoAckLatencyMs: 2667,

      postAckToSettlementRequestLatencySampleCount: 2,
      averagePostAckToSettlementRequestLatencyMs: 7000,

      xrplSettlementLatencySampleCount: 2,
      averageXrplSettlementLatencyMs: 6500,
      minXrplSettlementLatencyMs: 5000,
      maxXrplSettlementLatencyMs: 8000,

      ledgerPostingLatencySampleCount: 1,
      averageLedgerPostingLatencyMs: 10000,

      ledgerReversalLatencySampleCount: 1,
      averageLedgerReversalLatencyMs: 7000,

      settlementCompletionLatencySampleCount: 2,
      averageSettlementCompletionLatencyMs: 8500,

      completedPaymentsMeasured: 2,
      averageEndToEndLatencyMs: 19500,
      minEndToEndLatencyMs: 17000,
      maxEndToEndLatencyMs: 22000,

      totalOutboxMessages: 4,
      outboxDeliveredCount: 1,
      outboxFailedCount: 1,
      outboxPendingCount: 1,
      outboxProcessingCount: 1,
      totalOutboxAttempts: 8,
      averageOutboxAttempts: 2,

      totalLedgerTransactions: 3,
      ledgerProvisionalCount: 1,
      ledgerPostedCount: 1,
      ledgerReversedCount: 1,
    });

    expect(result.paymentStatusCounts).toMatchObject({
      [PaymentStatus.SETTLED]: 1,
      [PaymentStatus.FAILED]: 1,
      [PaymentStatus.ISO_ACK_ACCEPTED]: 1,
    });
  });

  it('returns safe zero-data metrics', async () => {
    prisma.payment.findMany.mockResolvedValue([]);
    prisma.outboxMessage.findMany.mockResolvedValue([]);
    prisma.ledgerTransaction.findMany.mockResolvedValue([]);

    const result = await service.getMetricsSummary();

    expect(result).toMatchObject({
      totalPayments: 0,
      settledPayments: 0,
      failedPayments: 0,
      completedPayments: 0,
      inProgressPayments: 0,
      successRate: 0,
      failureRate: 0,
      completedSuccessRate: 0,
      completedFailureRate: 0,

      completedPaymentsMeasured: 0,
      averageEndToEndLatencyMs: null,
      minEndToEndLatencyMs: null,
      maxEndToEndLatencyMs: null,

      totalOutboxMessages: 0,
      totalOutboxAttempts: 0,
      averageOutboxAttempts: null,

      totalLedgerTransactions: 0,
    });
  });

  function settledPayment() {
    return {
      id: 'payment-settled',
      correlationId: 'CORR-SETTLED',
      instructionId: 'INST-SETTLED',
      endToEndId: 'E2E-SETTLED',
      status: PaymentStatus.SETTLED,
      createdAt: new Date('2026-06-08T10:00:00.000Z'),
      updatedAt: new Date('2026-06-08T10:00:22.000Z'),
      events: [
        event('ISO_PACS009_BUILT', '2026-06-08T10:00:01.000Z'),
        event('ISO_TECH_ACK_RECEIVED', '2026-06-08T10:00:04.000Z'),
        event(
          'LEDGER_SETTLEMENT_PROVISIONAL_CREATED',
          '2026-06-08T10:00:11.000Z',
        ),
        event(
          'XRPL_CROSS_CURRENCY_PAYMENT_REQUESTED',
          '2026-06-08T10:00:12.000Z',
        ),
        event(
          'XRPL_CROSS_CURRENCY_PAYMENT_CONFIRMED',
          '2026-06-08T10:00:20.000Z',
        ),
        event('LEDGER_SETTLEMENT_POSTED', '2026-06-08T10:00:21.000Z'),
        event(
          'PAYMENT_STATUS_CHANGED',
          '2026-06-08T10:00:22.000Z',
          {
            from: PaymentStatus.XRPL_SETTLEMENT_CONFIRMED,
            to: PaymentStatus.SETTLED,
          },
        ),
      ],
    };
  }

  function failedPayment() {
    return {
      id: 'payment-failed',
      correlationId: 'CORR-FAILED',
      instructionId: 'INST-FAILED',
      endToEndId: 'E2E-FAILED',
      status: PaymentStatus.FAILED,
      createdAt: new Date('2026-06-08T11:00:00.000Z'),
      updatedAt: new Date('2026-06-08T11:00:17.000Z'),
      events: [
        event('ISO_PACS009_BUILT', '2026-06-08T11:00:01.000Z'),
        event('ISO_TECH_ACK_RECEIVED', '2026-06-08T11:00:04.000Z'),
        event(
          'LEDGER_SETTLEMENT_PROVISIONAL_CREATED',
          '2026-06-08T11:00:09.000Z',
        ),
        event(
          'XRPL_CROSS_CURRENCY_PAYMENT_REQUESTED',
          '2026-06-08T11:00:10.000Z',
        ),
        event(
          'XRPL_CROSS_CURRENCY_PAYMENT_FAILED',
          '2026-06-08T11:00:15.000Z',
        ),
        event('LEDGER_SETTLEMENT_REVERSED', '2026-06-08T11:00:16.000Z'),
        event(
          'PAYMENT_STATUS_CHANGED',
          '2026-06-08T11:00:17.000Z',
          {
            from: PaymentStatus.XRPL_SETTLEMENT_FAILED,
            to: PaymentStatus.FAILED,
          },
        ),
      ],
    };
  }

  function inProgressPayment() {
    return {
      id: 'payment-in-progress',
      correlationId: 'CORR-IN-PROGRESS',
      instructionId: 'INST-IN-PROGRESS',
      endToEndId: 'E2E-IN-PROGRESS',
      status: PaymentStatus.ISO_ACK_ACCEPTED,
      createdAt: new Date('2026-06-08T12:00:00.000Z'),
      updatedAt: new Date('2026-06-08T12:00:03.000Z'),
      events: [
        event('ISO_PACS009_BUILT', '2026-06-08T12:00:01.000Z'),
        event('ISO_TECH_ACK_RECEIVED', '2026-06-08T12:00:03.000Z'),
      ],
    };
  }

  function outboxMessage(status: OutboxStatus, attemptCount: number) {
    return {
      status,
      attemptCount,
    };
  }

  function ledgerTransaction(status: LedgerTransactionStatus) {
    return {
      status,
    };
  }

  function event(type: string, createdAt: string, payload: unknown = {}) {
    return {
      id: `${type}-${createdAt}`,
      type,
      payload,
      createdAt: new Date(createdAt),
    };
  }
});