import { Injectable, NotFoundException } from '@nestjs/common';
import {
  LedgerTransactionStatus,
  OutboxStatus,
  PaymentStatus,
} from '@prisma/client';
import { PrismaService } from '../persistence/prisma.service';

export const OBSERVABILITY_EVENT_TYPES = {
  ISO_PACS009_BUILT: 'ISO_PACS009_BUILT',
  ISO_PACS009_RECEIVED: 'ISO_PACS009_RECEIVED',
  ISO_TECH_ACK_SENT: 'ISO_TECH_ACK_SENT',
  ISO_TECH_ACK_RECEIVED: 'ISO_TECH_ACK_RECEIVED',
  PAYMENT_STATUS_CHANGED: 'PAYMENT_STATUS_CHANGED',
  XRPL_CROSS_CURRENCY_PAYMENT_REQUESTED:
    'XRPL_CROSS_CURRENCY_PAYMENT_REQUESTED',
  XRPL_CROSS_CURRENCY_PAYMENT_CONFIRMED:
    'XRPL_CROSS_CURRENCY_PAYMENT_CONFIRMED',
  XRPL_CROSS_CURRENCY_PAYMENT_FAILED: 'XRPL_CROSS_CURRENCY_PAYMENT_FAILED',
  XRPL_XRP_PAYMENT_REQUESTED: 'XRPL_XRP_PAYMENT_REQUESTED',
  XRPL_XRP_PAYMENT_CONFIRMED: 'XRPL_XRP_PAYMENT_CONFIRMED',
  XRPL_XRP_PAYMENT_FAILED: 'XRPL_XRP_PAYMENT_FAILED',
  LEDGER_SETTLEMENT_PROVISIONAL_CREATED:
    'LEDGER_SETTLEMENT_PROVISIONAL_CREATED',
  LEDGER_SETTLEMENT_POSTED: 'LEDGER_SETTLEMENT_POSTED',
  LEDGER_SETTLEMENT_REVERSED: 'LEDGER_SETTLEMENT_REVERSED',
} as const;

type PaymentEventRecord = {
  id: string;
  type: string;
  payload: unknown;
  createdAt: Date;
};

type PaymentWithEventsRecord = {
  id: string;
  correlationId: string;
  instructionId: string;
  endToEndId: string;
  status: PaymentStatus;
  createdAt: Date;
  updatedAt: Date;
  events: PaymentEventRecord[];
};

type PaymentTimingDate = Date | null;

type PaymentTimings = {
  paymentId: string;
  correlationId: string;
  instructionId: string;
  endToEndId: string;
  status: PaymentStatus;
  eventCount: number;

  paymentCreatedAt: string | null;
  isoBuiltAt: string | null;
  isoReceivedAt: string | null;
  ackSentAt: string | null;
  ackReceivedAt: string | null;
  xrplRequestedAt: string | null;
  xrplConfirmedAt: string | null;
  xrplFailedAt: string | null;
  ledgerProvisionalAt: string | null;
  ledgerPostedAt: string | null;
  ledgerReversedAt: string | null;
  finalStateAt: string | null;

  paymentToAckLatencyMs: number | null;
  isoAckLatencyMs: number | null;
  postAckToSettlementRequestLatencyMs: number | null;
  xrplSettlementLatencyMs: number | null;
  ledgerPostingLatencyMs: number | null;
  ledgerReversalLatencyMs: number | null;
  settlementCompletionLatencyMs: number | null;
  endToEndLatencyMs: number | null;
};

type OutboxMetricRecord = {
  status: OutboxStatus;
  attemptCount: number;
};

type LedgerTransactionMetricRecord = {
  status: LedgerTransactionStatus;
};

const XRPL_REQUESTED_EVENT_TYPES = [
  OBSERVABILITY_EVENT_TYPES.XRPL_CROSS_CURRENCY_PAYMENT_REQUESTED,
  OBSERVABILITY_EVENT_TYPES.XRPL_XRP_PAYMENT_REQUESTED,
];

const XRPL_CONFIRMED_EVENT_TYPES = [
  OBSERVABILITY_EVENT_TYPES.XRPL_CROSS_CURRENCY_PAYMENT_CONFIRMED,
  OBSERVABILITY_EVENT_TYPES.XRPL_XRP_PAYMENT_CONFIRMED,
];

const XRPL_FAILED_EVENT_TYPES = [
  OBSERVABILITY_EVENT_TYPES.XRPL_CROSS_CURRENCY_PAYMENT_FAILED,
  OBSERVABILITY_EVENT_TYPES.XRPL_XRP_PAYMENT_FAILED,
];

@Injectable()
export class ObservabilityService {
  constructor(private readonly prisma: PrismaService) {}

  async getPaymentTimings(paymentId: string): Promise<PaymentTimings> {
    const payment = await this.prisma.payment.findUnique({
      where: {
        id: paymentId,
      },
      select: {
        id: true,
        correlationId: true,
        instructionId: true,
        endToEndId: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        events: {
          orderBy: {
            createdAt: 'asc',
          },
          select: {
            id: true,
            type: true,
            payload: true,
            createdAt: true,
          },
        },
      },
    });

    if (!payment) {
      throw new NotFoundException(`Payment ${paymentId} not found`);
    }

    return this.buildPaymentTimings(payment);
  }

  async getMetricsSummary() {
    const [payments, outboxMessages, ledgerTransactions] = await Promise.all([
      this.prisma.payment.findMany({
        orderBy: {
          createdAt: 'asc',
        },
        select: {
          id: true,
          correlationId: true,
          instructionId: true,
          endToEndId: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          events: {
            orderBy: {
              createdAt: 'asc',
            },
            select: {
              id: true,
              type: true,
              payload: true,
              createdAt: true,
            },
          },
        },
      }),
      this.prisma.outboxMessage.findMany({
        select: {
          status: true,
          attemptCount: true,
        },
      }),
      this.prisma.ledgerTransaction.findMany({
        select: {
          status: true,
        },
      }),
    ]);

    const paymentTimings = payments.map((payment) =>
      this.buildPaymentTimings(payment),
    );

    const totalPayments = payments.length;
    const settledPayments = payments.filter(
      (payment) => payment.status === PaymentStatus.SETTLED,
    ).length;
    const failedPayments = payments.filter(
      (payment) => payment.status === PaymentStatus.FAILED,
    ).length;
    const completedPayments = settledPayments + failedPayments;
    const inProgressPayments = totalPayments - completedPayments;

    const paymentStatusCounts = this.buildPaymentStatusCounts(payments);

    const paymentToAckLatencyValues = this.getLatencyValues(
      paymentTimings,
      'paymentToAckLatencyMs',
    );
    const isoAckLatencyValues = this.getLatencyValues(
      paymentTimings,
      'isoAckLatencyMs',
    );
    const postAckToSettlementRequestLatencyValues = this.getLatencyValues(
      paymentTimings,
      'postAckToSettlementRequestLatencyMs',
    );
    const xrplSettlementLatencyValues = this.getLatencyValues(
      paymentTimings,
      'xrplSettlementLatencyMs',
    );
    const ledgerPostingLatencyValues = this.getLatencyValues(
      paymentTimings,
      'ledgerPostingLatencyMs',
    );
    const ledgerReversalLatencyValues = this.getLatencyValues(
      paymentTimings,
      'ledgerReversalLatencyMs',
    );
    const settlementCompletionLatencyValues = this.getLatencyValues(
      paymentTimings,
      'settlementCompletionLatencyMs',
    );
    const endToEndLatencyValues = this.getLatencyValues(
      paymentTimings,
      'endToEndLatencyMs',
    );

    const outboxStatusCounts = this.buildOutboxStatusCounts(outboxMessages);
    const ledgerStatusCounts =
      this.buildLedgerTransactionStatusCounts(ledgerTransactions);

    const outboxAttemptValues = outboxMessages.map(
      (message) => message.attemptCount,
    );

    return {
      generatedAt: new Date().toISOString(),

      totalPayments,
      settledPayments,
      failedPayments,
      completedPayments,
      inProgressPayments,
      successRate: this.ratePercent(settledPayments, totalPayments),
      failureRate: this.ratePercent(failedPayments, totalPayments),
      completedSuccessRate: this.ratePercent(
        settledPayments,
        completedPayments,
      ),
      completedFailureRate: this.ratePercent(failedPayments, completedPayments),
      paymentStatusCounts,

      paymentToAckLatencySampleCount: paymentToAckLatencyValues.length,
      averagePaymentToAckLatencyMs: this.averageMs(paymentToAckLatencyValues),

      isoAckLatencySampleCount: isoAckLatencyValues.length,
      averageIsoAckLatencyMs: this.averageMs(isoAckLatencyValues),

      postAckToSettlementRequestLatencySampleCount:
        postAckToSettlementRequestLatencyValues.length,
      averagePostAckToSettlementRequestLatencyMs: this.averageMs(
        postAckToSettlementRequestLatencyValues,
      ),

      xrplSettlementLatencySampleCount: xrplSettlementLatencyValues.length,
      averageXrplSettlementLatencyMs: this.averageMs(
        xrplSettlementLatencyValues,
      ),
      minXrplSettlementLatencyMs: this.minMs(xrplSettlementLatencyValues),
      maxXrplSettlementLatencyMs: this.maxMs(xrplSettlementLatencyValues),

      ledgerPostingLatencySampleCount: ledgerPostingLatencyValues.length,
      averageLedgerPostingLatencyMs: this.averageMs(
        ledgerPostingLatencyValues,
      ),

      ledgerReversalLatencySampleCount: ledgerReversalLatencyValues.length,
      averageLedgerReversalLatencyMs: this.averageMs(
        ledgerReversalLatencyValues,
      ),

      settlementCompletionLatencySampleCount:
        settlementCompletionLatencyValues.length,
      averageSettlementCompletionLatencyMs: this.averageMs(
        settlementCompletionLatencyValues,
      ),

      completedPaymentsMeasured: endToEndLatencyValues.length,
      averageEndToEndLatencyMs: this.averageMs(endToEndLatencyValues),
      minEndToEndLatencyMs: this.minMs(endToEndLatencyValues),
      maxEndToEndLatencyMs: this.maxMs(endToEndLatencyValues),

      totalOutboxMessages: outboxMessages.length,
      outboxDeliveredCount: outboxStatusCounts[OutboxStatus.DELIVERED],
      outboxFailedCount: outboxStatusCounts[OutboxStatus.FAILED],
      outboxPendingCount: outboxStatusCounts[OutboxStatus.PENDING],
      outboxProcessingCount: outboxStatusCounts[OutboxStatus.PROCESSING],
      totalOutboxAttempts: this.sum(outboxAttemptValues),
      averageOutboxAttempts: this.averageNumber(outboxAttemptValues),

      totalLedgerTransactions: ledgerTransactions.length,
      ledgerProvisionalCount:
        ledgerStatusCounts[LedgerTransactionStatus.PROVISIONAL],
      ledgerPostedCount: ledgerStatusCounts[LedgerTransactionStatus.POSTED],
      ledgerReversedCount: ledgerStatusCounts[LedgerTransactionStatus.REVERSED],
    };
  }

  private buildPaymentTimings(payment: PaymentWithEventsRecord): PaymentTimings {
    const events = payment.events;

    const paymentCreatedAt = payment.createdAt;

    const isoBuiltAt = this.findFirstEventAt(events, [
      OBSERVABILITY_EVENT_TYPES.ISO_PACS009_BUILT,
    ]);

    const isoReceivedAt = this.findFirstEventAt(events, [
      OBSERVABILITY_EVENT_TYPES.ISO_PACS009_RECEIVED,
    ]);

    const ackSentAt = this.findFirstEventAt(events, [
      OBSERVABILITY_EVENT_TYPES.ISO_TECH_ACK_SENT,
    ]);

    const ackReceivedAt = this.findFirstEventAt(events, [
      OBSERVABILITY_EVENT_TYPES.ISO_TECH_ACK_RECEIVED,
    ]);

    const xrplConfirmedAt = this.findLatestEventAt(
      events,
      XRPL_CONFIRMED_EVENT_TYPES,
    );

    const xrplFailedAt = this.findLatestEventAt(
      events,
      XRPL_FAILED_EVENT_TYPES,
    );

    const xrplFinishedAt = xrplConfirmedAt ?? xrplFailedAt;

    const xrplRequestedAt = this.findLatestEventAt(
      events,
      XRPL_REQUESTED_EVENT_TYPES,
      xrplFinishedAt,
    );

    const ledgerProvisionalAt = this.findFirstEventAt(events, [
      OBSERVABILITY_EVENT_TYPES.LEDGER_SETTLEMENT_PROVISIONAL_CREATED,
    ]);

    const ledgerPostedAt = this.findLatestEventAt(events, [
      OBSERVABILITY_EVENT_TYPES.LEDGER_SETTLEMENT_POSTED,
    ]);

    const ledgerReversedAt = this.findLatestEventAt(events, [
      OBSERVABILITY_EVENT_TYPES.LEDGER_SETTLEMENT_REVERSED,
    ]);

    const finalStateAt =
      this.findFinalStateAt(events) ??
      (this.isFinalPaymentStatus(payment.status) ? payment.updatedAt : null);

    return {
      paymentId: payment.id,
      correlationId: payment.correlationId,
      instructionId: payment.instructionId,
      endToEndId: payment.endToEndId,
      status: payment.status,
      eventCount: events.length,

      paymentCreatedAt: this.toIsoString(paymentCreatedAt),
      isoBuiltAt: this.toIsoString(isoBuiltAt),
      isoReceivedAt: this.toIsoString(isoReceivedAt),
      ackSentAt: this.toIsoString(ackSentAt),
      ackReceivedAt: this.toIsoString(ackReceivedAt),
      xrplRequestedAt: this.toIsoString(xrplRequestedAt),
      xrplConfirmedAt: this.toIsoString(xrplConfirmedAt),
      xrplFailedAt: this.toIsoString(xrplFailedAt),
      ledgerProvisionalAt: this.toIsoString(ledgerProvisionalAt),
      ledgerPostedAt: this.toIsoString(ledgerPostedAt),
      ledgerReversedAt: this.toIsoString(ledgerReversedAt),
      finalStateAt: this.toIsoString(finalStateAt),

      paymentToAckLatencyMs: this.diffMs(paymentCreatedAt, ackReceivedAt),
      isoAckLatencyMs: this.diffMs(isoBuiltAt, ackReceivedAt),
      postAckToSettlementRequestLatencyMs: this.diffMs(
        ackReceivedAt,
        xrplRequestedAt,
      ),
      xrplSettlementLatencyMs: this.diffMs(xrplRequestedAt, xrplFinishedAt),
      ledgerPostingLatencyMs: this.diffMs(
        ledgerProvisionalAt,
        ledgerPostedAt,
      ),
      ledgerReversalLatencyMs: this.diffMs(
        ledgerProvisionalAt,
        ledgerReversedAt,
      ),
      settlementCompletionLatencyMs: this.diffMs(
        xrplRequestedAt,
        finalStateAt,
      ),
      endToEndLatencyMs: this.diffMs(paymentCreatedAt, finalStateAt),
    };
  }

  private buildPaymentStatusCounts(
    payments: PaymentWithEventsRecord[],
  ): Record<PaymentStatus, number> {
    const counts = Object.values(PaymentStatus).reduce(
      (accumulator, status) => {
        accumulator[status] = 0;
        return accumulator;
      },
      {} as Record<PaymentStatus, number>,
    );

    for (const payment of payments) {
      counts[payment.status] += 1;
    }

    return counts;
  }

  private buildOutboxStatusCounts(
    outboxMessages: OutboxMetricRecord[],
  ): Record<OutboxStatus, number> {
    const counts = {
      [OutboxStatus.PENDING]: 0,
      [OutboxStatus.PROCESSING]: 0,
      [OutboxStatus.DELIVERED]: 0,
      [OutboxStatus.FAILED]: 0,
    };

    for (const message of outboxMessages) {
      counts[message.status] += 1;
    }

    return counts;
  }

  private buildLedgerTransactionStatusCounts(
    ledgerTransactions: LedgerTransactionMetricRecord[],
  ): Record<LedgerTransactionStatus, number> {
    const counts = {
      [LedgerTransactionStatus.PROVISIONAL]: 0,
      [LedgerTransactionStatus.POSTED]: 0,
      [LedgerTransactionStatus.REVERSED]: 0,
    };

    for (const transaction of ledgerTransactions) {
      counts[transaction.status] += 1;
    }

    return counts;
  }

  private getLatencyValues(
    timings: PaymentTimings[],
    key: keyof PaymentTimings,
  ): number[] {
    return timings
      .map((timing) => timing[key])
      .filter((value): value is number => this.isNumber(value));
  }

  private findFirstEventAt(
    events: PaymentEventRecord[],
    eventTypes: string[],
  ): PaymentTimingDate {
    return (
      events.find((event) => eventTypes.includes(event.type))?.createdAt ?? null
    );
  }

  private findLatestEventAt(
    events: PaymentEventRecord[],
    eventTypes: string[],
    notAfter?: Date | null,
  ): PaymentTimingDate {
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const event = events[index];

      if (!eventTypes.includes(event.type)) {
        continue;
      }

      if (notAfter && event.createdAt.getTime() > notAfter.getTime()) {
        continue;
      }

      return event.createdAt;
    }

    return null;
  }

  private findFinalStateAt(events: PaymentEventRecord[]): PaymentTimingDate {
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const event = events[index];

      if (event.type !== OBSERVABILITY_EVENT_TYPES.PAYMENT_STATUS_CHANGED) {
        continue;
      }

      const payload = this.asJsonObject(event.payload);
      const to = payload.to;

      if (to === PaymentStatus.SETTLED || to === PaymentStatus.FAILED) {
        return event.createdAt;
      }
    }

    return null;
  }

  private isFinalPaymentStatus(status: PaymentStatus): boolean {
    return status === PaymentStatus.SETTLED || status === PaymentStatus.FAILED;
  }

  private asJsonObject(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return {};
    }

    return value as Record<string, unknown>;
  }

  private toIsoString(date: PaymentTimingDate): string | null {
    return date ? date.toISOString() : null;
  }

  private diffMs(
    start: PaymentTimingDate,
    end: PaymentTimingDate,
  ): number | null {
    if (!start || !end) {
      return null;
    }

    const diff = end.getTime() - start.getTime();

    return diff >= 0 ? diff : null;
  }

  private isNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
  }

  private sum(values: number[]): number {
    return values.reduce((accumulator, value) => accumulator + value, 0);
  }

  private averageMs(values: number[]): number | null {
    if (values.length === 0) {
      return null;
    }

    return Math.round(this.sum(values) / values.length);
  }

  private averageNumber(values: number[]): number | null {
    if (values.length === 0) {
      return null;
    }

    return Number((this.sum(values) / values.length).toFixed(2));
  }

  private minMs(values: number[]): number | null {
    if (values.length === 0) {
      return null;
    }

    return Math.min(...values);
  }

  private maxMs(values: number[]): number | null {
    if (values.length === 0) {
      return null;
    }

    return Math.max(...values);
  }

  private ratePercent(count: number, total: number): number {
    if (total === 0) {
      return 0;
    }

    return Number(((count / total) * 100).toFixed(2));
  }
}