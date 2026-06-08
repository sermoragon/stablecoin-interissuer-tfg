import { Injectable, NotFoundException } from '@nestjs/common';
import { LedgerService } from '../ledger/ledger.service';
import { PrismaService } from '../persistence/prisma.service';

const XRPL_EVENT_TYPES = {
  CROSS_CURRENCY_REQUESTED: 'XRPL_CROSS_CURRENCY_PAYMENT_REQUESTED',
  CROSS_CURRENCY_CONFIRMED: 'XRPL_CROSS_CURRENCY_PAYMENT_CONFIRMED',
  CROSS_CURRENCY_FAILED: 'XRPL_CROSS_CURRENCY_PAYMENT_FAILED',
  XRP_REQUESTED: 'XRPL_XRP_PAYMENT_REQUESTED',
  XRP_CONFIRMED: 'XRPL_XRP_PAYMENT_CONFIRMED',
  XRP_FAILED: 'XRPL_XRP_PAYMENT_FAILED',
} as const;

type JsonObject = Record<string, unknown>;

@Injectable()
export class OpsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledgerService: LedgerService,
  ) {}

  async getRecentPayments(limitInput?: string | number) {
    const limit = this.normalizeLimit(limitInput);

    const payments = await this.prisma.payment.findMany({
      orderBy: {
        createdAt: 'desc',
      },
      take: limit,
      select: {
        id: true,
        correlationId: true,
        instructionId: true,
        endToEndId: true,
        senderIssuer: true,
        receiverIssuer: true,
        amount: true,
        currency: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            messages: true,
            events: true,
            outboxMessages: true,
            ledgerTransactions: true,
          },
        },
      },
    });

    return {
      count: payments.length,
      items: payments.map((payment) => ({
        id: payment.id,
        correlationId: payment.correlationId,
        instructionId: payment.instructionId,
        endToEndId: payment.endToEndId,
        senderIssuer: payment.senderIssuer,
        receiverIssuer: payment.receiverIssuer,
        amount: payment.amount.toString(),
        currency: payment.currency,
        status: payment.status,
        createdAt: payment.createdAt.toISOString(),
        updatedAt: payment.updatedAt.toISOString(),
        counts: {
          isoMessages: payment._count.messages,
          events: payment._count.events,
          outboxMessages: payment._count.outboxMessages,
          ledgerTransactions: payment._count.ledgerTransactions,
        },
      })),
    };
  }

  async getPaymentDetail(paymentId: string) {
    const payment = await this.findPaymentDetail({
      id: paymentId,
    });

    return this.mapPaymentDetail(payment);
  }

  async getPaymentDetailByCorrelationId(correlationId: string) {
    const payment = await this.findPaymentDetail({
      correlationId,
    });

    return this.mapPaymentDetail(payment);
  }

  private async findPaymentDetail(where: { id: string } | { correlationId: string }) {
    const payment = await this.prisma.payment.findUnique({
      where: where as any,
      include: {
        messages: {
          orderBy: {
            createdAt: 'asc',
          },
        },
        events: {
          orderBy: {
            createdAt: 'asc',
          },
        },
        outboxMessages: {
          orderBy: {
            createdAt: 'asc',
          },
        },
      },
    });

    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    return payment;
  }

  private async mapPaymentDetail(payment: any) {
    const ledgerAudit = await this.ledgerService.getPaymentLedgerAudit(
      payment.id,
    );

    const timeline = payment.events.map((event: any) => this.mapEvent(event));

    return {
      payment: {
        id: payment.id,
        correlationId: payment.correlationId,
        instructionId: payment.instructionId,
        endToEndId: payment.endToEndId,
        senderIssuer: payment.senderIssuer,
        receiverIssuer: payment.receiverIssuer,
        amount: payment.amount.toString(),
        currency: payment.currency,
        debtorName: payment.debtorName,
        creditorName: payment.creditorName,
        debtorBic: payment.debtorBic,
        creditorBic: payment.creditorBic,
        remittanceInfo: payment.remittanceInfo,
        status: payment.status,
        createdAt: payment.createdAt.toISOString(),
        updatedAt: payment.updatedAt.toISOString(),
      },
      timeline,
      isoMessages: payment.messages.map((message: any) => ({
        id: message.id,
        direction: message.direction,
        messageType: message.messageType,
        messageId: message.messageId,
        relatedMessageId: message.relatedMessageId,
        correlationId: message.correlationId,
        sender: message.sender,
        receiver: message.receiver,
        rawXml: message.rawXml,
        parsedJson: message.parsedJson,
        createdAt: message.createdAt.toISOString(),
      })),
      xrpl: this.buildXrplSummary(payment.events),
      outboxMessages: payment.outboxMessages.map((message: any) => ({
        id: message.id,
        messageId: message.messageId,
        correlationId: message.correlationId,
        messageType: message.messageType,
        httpMethod: message.httpMethod,
        targetPath: message.targetPath,
        contentType: message.contentType,
        issuerId: message.issuerId,
        status: message.status,
        attemptCount: message.attemptCount,
        maxAttempts: message.maxAttempts,
        nextAttemptAt: message.nextAttemptAt?.toISOString() ?? null,
        lastAttemptAt: message.lastAttemptAt?.toISOString() ?? null,
        deliveredAt: message.deliveredAt?.toISOString() ?? null,
        lastHttpStatus: message.lastHttpStatus,
        lastError: message.lastError,
        createdAt: message.createdAt.toISOString(),
        updatedAt: message.updatedAt.toISOString(),
      })),
      ledger: {
        ledgerTransactions: ledgerAudit.ledgerTransactions,
        aggregateBalance: ledgerAudit.aggregateBalance,
      },
      counts: {
        isoMessages: payment.messages.length,
        events: payment.events.length,
        outboxMessages: payment.outboxMessages.length,
        ledgerTransactions: ledgerAudit.ledgerTransactions.length,
      },
    };
  }

  private mapEvent(event: any) {
    return {
      id: event.id,
      type: event.type,
      payload: event.payload,
      createdAt: event.createdAt.toISOString(),
    };
  }

  private buildXrplSummary(events: any[]) {
    const requestedEvent = this.findLatestEvent(events, [
      XRPL_EVENT_TYPES.CROSS_CURRENCY_REQUESTED,
      XRPL_EVENT_TYPES.XRP_REQUESTED,
    ]);

    const confirmedEvent = this.findLatestEvent(events, [
      XRPL_EVENT_TYPES.CROSS_CURRENCY_CONFIRMED,
      XRPL_EVENT_TYPES.XRP_CONFIRMED,
    ]);

    const failedEvent = this.findLatestEvent(events, [
      XRPL_EVENT_TYPES.CROSS_CURRENCY_FAILED,
      XRPL_EVENT_TYPES.XRP_FAILED,
    ]);

    const confirmedPayload = this.asJsonObject(confirmedEvent?.payload);
    const failedPayload = this.asJsonObject(failedEvent?.payload);

    const status = confirmedEvent
      ? 'CONFIRMED'
      : failedEvent
        ? 'FAILED'
        : requestedEvent
          ? 'REQUESTED'
          : 'NOT_REQUESTED';

    return {
      status,
      settlementMode: 'EXPLICIT_PATH_XRPL_DEX',
      route: 'USD_A -> XRP -> USD_B',
      requested: requestedEvent ? this.mapEvent(requestedEvent) : null,
      confirmed: confirmedEvent ? this.mapEvent(confirmedEvent) : null,
      failed: failedEvent ? this.mapEvent(failedEvent) : null,
      txHash: confirmedPayload.txHash ?? null,
      ledgerIndex: confirmedPayload.ledgerIndex ?? null,
      engineResult: confirmedPayload.engineResult ?? null,
      validated: confirmedPayload.validated ?? null,
      from: confirmedPayload.from ?? null,
      to: confirmedPayload.to ?? null,
      sourceAmount: confirmedPayload.sourceAmount ?? null,
      destinationAmount: confirmedPayload.destinationAmount ?? null,
      sendMax: confirmedPayload.sendMax ?? null,
      deliveredAmount: confirmedPayload.deliveredAmount ?? null,
      paths: confirmedPayload.paths ?? null,
      error: failedPayload.error ?? null,
    };
  }

  private findLatestEvent(events: any[], eventTypes: string[]) {
    for (let index = events.length - 1; index >= 0; index -= 1) {
      if (eventTypes.includes(events[index].type)) {
        return events[index];
      }
    }

    return null;
  }

  private asJsonObject(value: unknown): JsonObject {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as JsonObject;
    }

    return {};
  }

  private normalizeLimit(limitInput?: string | number) {
    const parsed = Number(limitInput ?? 20);

    if (!Number.isFinite(parsed)) {
      return 20;
    }

    return Math.min(Math.max(Math.trunc(parsed), 1), 50);
  }
}
