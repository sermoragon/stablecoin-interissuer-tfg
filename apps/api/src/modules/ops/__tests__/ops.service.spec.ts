import { NotFoundException } from '@nestjs/common';
import {
  IsoDirection,
  LedgerTransactionStatus,
  OutboxStatus,
  PaymentStatus,
} from '@prisma/client';
import { OpsService } from '../ops.service';

describe('OpsService', () => {
  const paymentId = 'payment-1';
  const correlationId = 'CORR-1';
  const createdAt = new Date('2026-05-22T10:00:00.000Z');
  const updatedAt = new Date('2026-05-22T10:01:00.000Z');

  let prisma: any;
  let ledgerService: any;
  let service: OpsService;

  const paymentRecord = {
    id: paymentId,
    correlationId,
    instructionId: 'INST-1',
    endToEndId: 'E2E-1',
    senderIssuer: 'ISSUER_A',
    receiverIssuer: 'ISSUER_B',
    amount: {
      toString: () => '125.50',
    },
    currency: 'USD_A',
    debtorName: 'Issuer A Treasury',
    creditorName: 'Issuer B Treasury',
    debtorBic: 'AAAABBCCDDD',
    creditorBic: 'EEEFFFGGHHH',
    remittanceInfo: 'TFG prototype payment',
    status: PaymentStatus.SETTLED,
    createdAt,
    updatedAt,
    messages: [
      {
        id: 'iso-1',
        direction: IsoDirection.OUTBOUND,
        messageType: 'pacs.009',
        messageId: 'MSG-INST-1',
        relatedMessageId: null,
        correlationId,
        sender: 'ISSUER_A',
        receiver: 'ISSUER_B',
        rawXml: '<pacs009 />',
        parsedJson: {
          instructionId: 'INST-1',
        },
        createdAt,
      },
    ],
    events: [
      {
        id: 'event-1',
        type: 'ISO_PACS009_BUILT',
        payload: {
          messageId: 'MSG-INST-1',
          correlationId,
        },
        createdAt,
      },
      {
        id: 'event-2',
        type: 'XRPL_CROSS_CURRENCY_PAYMENT_CONFIRMED',
        payload: {
          network: 'testnet',
          txHash: 'ABC123',
          ledgerIndex: 123456,
          engineResult: 'tesSUCCESS',
          validated: true,
          from: 'rIssuerATreasury',
          to: 'rIssuerBTreasury',
          sourceAmount: {
            currency: 'USD',
            issuer: 'rIssuerACold',
            value: '2',
          },
          destinationAmount: {
            currency: 'USD',
            issuer: 'rIssuerBCold',
            value: '2',
          },
          sendMax: {
            currency: 'USD',
            issuer: 'rIssuerACold',
            value: '2.2',
          },
          deliveredAmount: {
            currency: 'USD',
            issuer: 'rIssuerBCold',
            value: '2',
          },
          paths: [
            [
              {
                currency: 'XRP',
              },
              {
                currency: 'USD',
                issuer: 'rIssuerBCold',
              },
            ],
          ],
        },
        createdAt: updatedAt,
      },
    ],
    outboxMessages: [
      {
        id: 'outbox-1',
        messageId: 'MSG-INST-1',
        correlationId,
        messageType: 'pacs.009',
        httpMethod: 'POST',
        targetPath: '/issuer-b/iso/pacs009',
        contentType: 'application/xml',
        issuerId: 'ISSUER_A',
        status: OutboxStatus.DELIVERED,
        attemptCount: 1,
        maxAttempts: 5,
        nextAttemptAt: createdAt,
        lastAttemptAt: createdAt,
        deliveredAt: updatedAt,
        lastHttpStatus: 201,
        lastError: null,
        createdAt,
        updatedAt,
      },
    ],
  };

  beforeEach(() => {
    prisma = {
      payment: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
      },
    };

    ledgerService = {
      getPaymentLedgerAudit: jest.fn().mockResolvedValue({
        payment: {
          id: paymentId,
          status: PaymentStatus.SETTLED,
        },
        ledgerTransactions: [
          {
            id: 'ledger-tx-1',
            status: LedgerTransactionStatus.POSTED,
            balanced: true,
          },
        ],
        aggregateBalance: [
          {
            currency: 'USD_A',
            debit: '125.5',
            credit: '125.5',
            balanced: true,
          },
        ],
        events: [],
      }),
    };

    service = new OpsService(prisma, ledgerService);
  });

  it('returns a complete operational payment detail by payment id', async () => {
    prisma.payment.findUnique.mockResolvedValue(paymentRecord);

    const result = await service.getPaymentDetail(paymentId);

    expect(result).toMatchObject({
      payment: {
        id: paymentId,
        correlationId,
        status: PaymentStatus.SETTLED,
        amount: '125.50',
      },
      xrpl: {
        status: 'CONFIRMED',
        settlementMode: 'EXPLICIT_PATH_XRPL_DEX',
        route: 'USD_A -> XRP -> USD_B',
        txHash: 'ABC123',
        ledgerIndex: 123456,
        engineResult: 'tesSUCCESS',
        validated: true,
      },
      ledger: {
        aggregateBalance: [
          {
            currency: 'USD_A',
            debit: '125.5',
            credit: '125.5',
            balanced: true,
          },
        ],
      },
      counts: {
        isoMessages: 1,
        events: 2,
        outboxMessages: 1,
        ledgerTransactions: 1,
      },
    });

    expect(result.isoMessages[0].rawXml).toBe('<pacs009 />');
    expect(result.timeline).toHaveLength(2);
    expect(result.outboxMessages[0].status).toBe(OutboxStatus.DELIVERED);

    expect(prisma.payment.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: paymentId,
        },
      }),
    );

    expect(ledgerService.getPaymentLedgerAudit).toHaveBeenCalledWith(paymentId);
  });

  it('returns a complete operational payment detail by correlation id', async () => {
    prisma.payment.findUnique.mockResolvedValue(paymentRecord);

    const result = await service.getPaymentDetailByCorrelationId(correlationId);

    expect(result.payment.id).toBe(paymentId);
    expect(result.payment.correlationId).toBe(correlationId);

    expect(prisma.payment.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          correlationId,
        },
      }),
    );
  });

  it('throws NotFoundException when the payment does not exist', async () => {
    prisma.payment.findUnique.mockResolvedValue(null);

    await expect(service.getPaymentDetail('missing-payment')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('returns recent payments with a safe maximum limit', async () => {
    prisma.payment.findMany.mockResolvedValue([
      {
        id: paymentId,
        correlationId,
        instructionId: 'INST-1',
        endToEndId: 'E2E-1',
        senderIssuer: 'ISSUER_A',
        receiverIssuer: 'ISSUER_B',
        amount: {
          toString: () => '125.50',
        },
        currency: 'USD_A',
        status: PaymentStatus.SETTLED,
        createdAt,
        updatedAt,
        _count: {
          messages: 2,
          events: 7,
          outboxMessages: 1,
          ledgerTransactions: 1,
        },
      },
    ]);

    const result = await service.getRecentPayments('500');

    expect(result).toMatchObject({
      count: 1,
      items: [
        {
          id: paymentId,
          correlationId,
          amount: '125.50',
          status: PaymentStatus.SETTLED,
          counts: {
            isoMessages: 2,
            events: 7,
            outboxMessages: 1,
            ledgerTransactions: 1,
          },
        },
      ],
    });

    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 50,
      }),
    );
  });
});
