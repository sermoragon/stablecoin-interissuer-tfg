import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  LedgerEntrySide,
  LedgerTransactionStatus,
  LedgerTransactionType,
  PaymentStatus,
} from '@prisma/client';
import { LedgerService } from '../ledger.service';

describe('LedgerService', () => {
  const paymentId = 'payment-1';

  let prisma: any;
  let service: LedgerService;

  beforeEach(() => {
    prisma = {
      $transaction: jest.fn(async (callback) => callback(prisma)),
      payment: {
        findUnique: jest.fn(),
      },
      ledgerTransaction: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      paymentEvent: {
        create: jest.fn(),
        findMany: jest.fn(),
      },
    };

    service = new LedgerService(prisma);
  });

  it('creates a balanced provisional settlement ledger transaction', async () => {
    prisma.ledgerTransaction.findUnique.mockResolvedValue(null);

    prisma.payment.findUnique.mockResolvedValue({
      id: paymentId,
      correlationId: 'CORR-1',
      status: PaymentStatus.XRPL_SETTLEMENT_REQUESTED,
      amount: '125.50',
      currency: 'USD_A',
    });

    prisma.ledgerTransaction.create.mockResolvedValue({
      id: 'ledger-tx-1',
      paymentId,
      type: LedgerTransactionType.XRPL_SETTLEMENT,
      status: LedgerTransactionStatus.PROVISIONAL,
      amount: '125.50',
      currency: 'USD_A',
      entries: [
        {
          side: LedgerEntrySide.DEBIT,
          amount: '125.50',
          currency: 'USD_A',
        },
        {
          side: LedgerEntrySide.CREDIT,
          amount: '125.50',
          currency: 'USD_A',
        },
      ],
    });

    const result = await service.createSettlementProvisional(paymentId);

    expect(result).toMatchObject({
      id: 'ledger-tx-1',
      paymentId,
      type: LedgerTransactionType.XRPL_SETTLEMENT,
      status: LedgerTransactionStatus.PROVISIONAL,
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);

    expect(prisma.ledgerTransaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          paymentId,
          type: LedgerTransactionType.XRPL_SETTLEMENT,
          status: LedgerTransactionStatus.PROVISIONAL,
          amount: '125.50',
          currency: 'USD_A',
          reference: 'CORR-1',
          entries: {
            create: [
              {
                accountCode: 'ISSUER_A_STABLECOIN_LIABILITY',
                accountName: 'Issuer A stablecoin liability',
                side: LedgerEntrySide.DEBIT,
                amount: '125.50',
                currency: 'USD_A',
              },
              {
                accountCode: 'XRPL_SETTLEMENT_CLEARING',
                accountName: 'XRPL settlement clearing',
                side: LedgerEntrySide.CREDIT,
                amount: '125.50',
                currency: 'USD_A',
              },
            ],
          },
        }),
        include: {
          entries: true,
        },
      }),
    );

    expect(prisma.paymentEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        paymentId,
        type: 'LEDGER_SETTLEMENT_PROVISIONAL_CREATED',
        payload: expect.objectContaining({
          ledgerTransactionId: 'ledger-tx-1',
          status: LedgerTransactionStatus.PROVISIONAL,
          amount: '125.50',
          currency: 'USD_A',
        }),
      }),
    });
  });

  it('returns the existing settlement ledger transaction without creating duplicates', async () => {
    const existingTransaction = {
      id: 'ledger-tx-1',
      paymentId,
      type: LedgerTransactionType.XRPL_SETTLEMENT,
      status: LedgerTransactionStatus.PROVISIONAL,
      entries: [
        {
          side: LedgerEntrySide.DEBIT,
          amount: '125.50',
          currency: 'USD_A',
        },
        {
          side: LedgerEntrySide.CREDIT,
          amount: '125.50',
          currency: 'USD_A',
        },
      ],
    };

    prisma.ledgerTransaction.findUnique.mockResolvedValue(existingTransaction);

    const result = await service.createSettlementProvisional(paymentId);

    expect(result).toBe(existingTransaction);
    expect(prisma.payment.findUnique).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.ledgerTransaction.create).not.toHaveBeenCalled();
    expect(prisma.paymentEvent.create).not.toHaveBeenCalled();
  });

  it('posts a balanced provisional settlement ledger transaction', async () => {
    prisma.ledgerTransaction.findUnique.mockResolvedValue({
      id: 'ledger-tx-1',
      paymentId,
      type: LedgerTransactionType.XRPL_SETTLEMENT,
      status: LedgerTransactionStatus.PROVISIONAL,
      entries: [
        {
          side: LedgerEntrySide.DEBIT,
          amount: '125.50',
          currency: 'USD_A',
        },
        {
          side: LedgerEntrySide.CREDIT,
          amount: '125.50',
          currency: 'USD_A',
        },
      ],
    });

    prisma.ledgerTransaction.update.mockResolvedValue({
      id: 'ledger-tx-1',
      paymentId,
      type: LedgerTransactionType.XRPL_SETTLEMENT,
      status: LedgerTransactionStatus.POSTED,
      entries: [],
    });

    const result = await service.postSettlement(paymentId);

    expect(result).toMatchObject({
      id: 'ledger-tx-1',
      status: LedgerTransactionStatus.POSTED,
    });

    expect(prisma.ledgerTransaction.update).toHaveBeenCalledWith({
      where: {
        id: 'ledger-tx-1',
      },
      data: {
        status: LedgerTransactionStatus.POSTED,
        postedAt: expect.any(Date),
      },
      include: {
        entries: true,
      },
    });

    expect(prisma.paymentEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        paymentId,
        type: 'LEDGER_SETTLEMENT_POSTED',
        payload: expect.objectContaining({
          ledgerTransactionId: 'ledger-tx-1',
          status: LedgerTransactionStatus.POSTED,
        }),
      }),
    });
  });

  it('reverses a provisional settlement ledger transaction', async () => {
    prisma.ledgerTransaction.findUnique.mockResolvedValue({
      id: 'ledger-tx-1',
      paymentId,
      type: LedgerTransactionType.XRPL_SETTLEMENT,
      status: LedgerTransactionStatus.PROVISIONAL,
      entries: [
        {
          side: LedgerEntrySide.DEBIT,
          amount: '125.50',
          currency: 'USD_A',
        },
        {
          side: LedgerEntrySide.CREDIT,
          amount: '125.50',
          currency: 'USD_A',
        },
      ],
    });

    prisma.ledgerTransaction.update.mockResolvedValue({
      id: 'ledger-tx-1',
      paymentId,
      type: LedgerTransactionType.XRPL_SETTLEMENT,
      status: LedgerTransactionStatus.REVERSED,
      entries: [],
    });

    const result = await service.reverseSettlementProvisional(
      paymentId,
      'Mocked XRPL failure',
    );

    expect(result).toMatchObject({
      id: 'ledger-tx-1',
      status: LedgerTransactionStatus.REVERSED,
    });

    expect(prisma.ledgerTransaction.update).toHaveBeenCalledWith({
      where: {
        id: 'ledger-tx-1',
      },
      data: {
        status: LedgerTransactionStatus.REVERSED,
        reversedAt: expect.any(Date),
      },
      include: {
        entries: true,
      },
    });

    expect(prisma.paymentEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        paymentId,
        type: 'LEDGER_SETTLEMENT_REVERSED',
        payload: expect.objectContaining({
          ledgerTransactionId: 'ledger-tx-1',
          status: LedgerTransactionStatus.REVERSED,
          reason: 'Mocked XRPL failure',
        }),
      }),
    });
  });

  it('rejects unbalanced ledger entries', () => {
    expect(() =>
      service.assertLedgerBalanced([
        {
          side: LedgerEntrySide.DEBIT,
          amount: '125.50',
          currency: 'USD_A',
        },
        {
          side: LedgerEntrySide.CREDIT,
          amount: '100.00',
          currency: 'USD_A',
        },
      ]),
    ).toThrow(BadRequestException);
  });

  it('rejects provisional ledger creation when the payment is not in XRPL_SETTLEMENT_REQUESTED', async () => {
    prisma.ledgerTransaction.findUnique.mockResolvedValue(null);

    prisma.payment.findUnique.mockResolvedValue({
      id: paymentId,
      correlationId: 'CORR-1',
      status: PaymentStatus.ISO_ACK_ACCEPTED,
      amount: '125.50',
      currency: 'USD_A',
    });

    await expect(
      service.createSettlementProvisional(paymentId),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.ledgerTransaction.create).not.toHaveBeenCalled();
    expect(prisma.paymentEvent.create).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when posting a missing settlement ledger transaction', async () => {
    prisma.ledgerTransaction.findUnique.mockResolvedValue(null);

    await expect(service.postSettlement(paymentId)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    expect(prisma.ledgerTransaction.update).not.toHaveBeenCalled();
    expect(prisma.paymentEvent.create).not.toHaveBeenCalled();
  });

  it('rejects posting a reversed settlement ledger transaction', async () => {
    prisma.ledgerTransaction.findUnique.mockResolvedValue({
      id: 'ledger-tx-1',
      paymentId,
      type: LedgerTransactionType.XRPL_SETTLEMENT,
      status: LedgerTransactionStatus.REVERSED,
      entries: [
        {
          side: LedgerEntrySide.DEBIT,
          amount: '125.50',
          currency: 'USD_A',
        },
        {
          side: LedgerEntrySide.CREDIT,
          amount: '125.50',
          currency: 'USD_A',
        },
      ],
    });

    await expect(service.postSettlement(paymentId)).rejects.toBeInstanceOf(
      BadRequestException,
    );

    expect(prisma.ledgerTransaction.update).not.toHaveBeenCalled();
    expect(prisma.paymentEvent.create).not.toHaveBeenCalled();
  });

  it('returns the payment ledger audit with entries, balances and events', async () => {
    const createdAt = new Date('2026-05-22T00:00:00.000Z');
    const updatedAt = new Date('2026-05-22T00:01:00.000Z');

    prisma.payment.findUnique.mockResolvedValue({
      id: paymentId,
      correlationId: 'CORR-1',
      instructionId: 'INSTR-1',
      endToEndId: 'E2E-1',
      status: PaymentStatus.SETTLED,
      amount: '125.50',
      currency: 'USD_A',
      createdAt,
      updatedAt,
    });

    prisma.ledgerTransaction.findMany.mockResolvedValue([
      {
        id: 'ledger-tx-1',
        paymentId,
        type: LedgerTransactionType.XRPL_SETTLEMENT,
        status: LedgerTransactionStatus.POSTED,
        amount: '125.50',
        currency: 'USD_A',
        reference: 'CORR-1',
        description: 'Provisional ledger entry for XRPL settlement',
        postedAt: updatedAt,
        reversedAt: null,
        createdAt,
        updatedAt,
        entries: [
          {
            id: 'ledger-entry-1',
            accountCode: 'ISSUER_A_STABLECOIN_LIABILITY',
            accountName: 'Issuer A stablecoin liability',
            side: LedgerEntrySide.DEBIT,
            amount: '125.50',
            currency: 'USD_A',
            createdAt,
          },
          {
            id: 'ledger-entry-2',
            accountCode: 'XRPL_SETTLEMENT_CLEARING',
            accountName: 'XRPL settlement clearing',
            side: LedgerEntrySide.CREDIT,
            amount: '125.50',
            currency: 'USD_A',
            createdAt,
          },
        ],
      },
    ]);

    prisma.paymentEvent.findMany.mockResolvedValue([
      {
        id: 'event-1',
        type: 'LEDGER_SETTLEMENT_POSTED',
        payload: {
          ledgerTransactionId: 'ledger-tx-1',
        },
        createdAt: updatedAt,
      },
    ]);

    const result = await service.getPaymentLedgerAudit(paymentId);

    expect(result).toMatchObject({
      payment: {
        id: paymentId,
        correlationId: 'CORR-1',
        status: PaymentStatus.SETTLED,
        amount: '125.50',
        currency: 'USD_A',
      },
      ledgerTransactions: [
        {
          id: 'ledger-tx-1',
          type: LedgerTransactionType.XRPL_SETTLEMENT,
          status: LedgerTransactionStatus.POSTED,
          balanced: true,
          balance: [
            {
              currency: 'USD_A',
              debit: '125.5',
              credit: '125.5',
              balanced: true,
            },
          ],
          entries: [
            {
              accountCode: 'ISSUER_A_STABLECOIN_LIABILITY',
              side: LedgerEntrySide.DEBIT,
              amount: '125.50',
              currency: 'USD_A',
            },
            {
              accountCode: 'XRPL_SETTLEMENT_CLEARING',
              side: LedgerEntrySide.CREDIT,
              amount: '125.50',
              currency: 'USD_A',
            },
          ],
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
      events: [
        {
          id: 'event-1',
          type: 'LEDGER_SETTLEMENT_POSTED',
          payload: {
            ledgerTransactionId: 'ledger-tx-1',
          },
        },
      ],
    });
  });

  it('throws NotFoundException when requesting audit for a missing payment', async () => {
    prisma.payment.findUnique.mockResolvedValue(null);

    await expect(
      service.getPaymentLedgerAudit(paymentId),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.ledgerTransaction.findMany).not.toHaveBeenCalled();
    expect(prisma.paymentEvent.findMany).not.toHaveBeenCalled();
  });
});