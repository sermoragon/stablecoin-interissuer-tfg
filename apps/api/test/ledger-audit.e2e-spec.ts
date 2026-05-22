import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  Issuer,
  LedgerEntrySide,
  LedgerTransactionStatus,
  LedgerTransactionType,
  PaymentStatus,
} from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/modules/persistence/prisma.service';

describe('Ledger audit E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    process.env.OUTBOX_POLLING_ENABLED = 'false';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();

    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );

    await app.init();

    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await cleanDatabase();
  });

  afterAll(async () => {
    if (prisma) {
      await cleanDatabase();
    }

    if (app) {
      await app.close();
    }
  });

  it('GET /ledger/payments/:paymentId/audit returns payment, ledger entries, balances and events', async () => {
    const payment = await prisma.payment.create({
      data: {
        id: 'payment-ledger-audit',
        correlationId: 'CORR-ledger-audit',
        instructionId: 'INSTR-ledger-audit',
        endToEndId: 'E2E-ledger-audit',
        senderIssuer: Issuer.ISSUER_A,
        receiverIssuer: Issuer.ISSUER_B,
        amount: '125.50',
        currency: 'USD_A',
        debtorName: 'Issuer A Treasury',
        creditorName: 'Issuer B Treasury',
        debtorBic: 'ISSRAESMXXX',
        creditorBic: 'ISSRBESMXXX',
        remittanceInfo: 'TFG ledger audit E2E',
        status: PaymentStatus.SETTLED,
      },
    });

    const ledgerTransaction = await prisma.ledgerTransaction.create({
      data: {
        paymentId: payment.id,
        type: LedgerTransactionType.XRPL_SETTLEMENT,
        status: LedgerTransactionStatus.POSTED,
        amount: payment.amount,
        currency: payment.currency,
        reference: payment.correlationId,
        description: 'Posted settlement ledger transaction',
        postedAt: new Date(),
        entries: {
          create: [
            {
              accountCode: 'ISSUER_A_STABLECOIN_LIABILITY',
              accountName: 'Issuer A stablecoin liability',
              side: LedgerEntrySide.DEBIT,
              amount: payment.amount,
              currency: payment.currency,
            },
            {
              accountCode: 'XRPL_SETTLEMENT_CLEARING',
              accountName: 'XRPL settlement clearing',
              side: LedgerEntrySide.CREDIT,
              amount: payment.amount,
              currency: payment.currency,
            },
          ],
        },
      },
    });

    await prisma.paymentEvent.create({
      data: {
        paymentId: payment.id,
        type: 'LEDGER_SETTLEMENT_POSTED',
        payload: {
          ledgerTransactionId: ledgerTransaction.id,
          status: LedgerTransactionStatus.POSTED,
        },
      },
    });

    const response = await request(app.getHttpServer())
      .get(`/ledger/payments/${payment.id}/audit`)
      .expect(200);

    expect(response.body).toMatchObject({
      payment: {
        id: payment.id,
        correlationId: payment.correlationId,
        status: PaymentStatus.SETTLED,
        amount: '125.5',
        currency: 'USD_A',
      },
      ledgerTransactions: [
        {
          id: ledgerTransaction.id,
          type: LedgerTransactionType.XRPL_SETTLEMENT,
          status: LedgerTransactionStatus.POSTED,
          amount: '125.5',
          currency: 'USD_A',
          balanced: true,
          balance: [
            {
              currency: 'USD_A',
              debit: '125.5',
              credit: '125.5',
              balanced: true,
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
    });

    expect(response.body.ledgerTransactions[0].entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          accountCode: 'ISSUER_A_STABLECOIN_LIABILITY',
          side: LedgerEntrySide.DEBIT,
          amount: '125.5',
          currency: 'USD_A',
        }),
        expect.objectContaining({
          accountCode: 'XRPL_SETTLEMENT_CLEARING',
          side: LedgerEntrySide.CREDIT,
          amount: '125.5',
          currency: 'USD_A',
        }),
      ]),
    );

    expect(response.body.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'LEDGER_SETTLEMENT_POSTED',
          payload: expect.objectContaining({
            ledgerTransactionId: ledgerTransaction.id,
            status: LedgerTransactionStatus.POSTED,
          }),
        }),
      ]),
    );
  });

  it('returns 404 when requesting audit for a missing payment', async () => {
    await request(app.getHttpServer())
      .get('/ledger/payments/missing-payment/audit')
      .expect(404);
  });

  async function cleanDatabase() {
    await prisma.outboxMessage.deleteMany();
    await prisma.replayNonce.deleteMany();
    await prisma.idempotencyRecord.deleteMany();
    await prisma.isoMessage.deleteMany();
    await prisma.paymentEvent.deleteMany();
    await prisma.ledgerEntry.deleteMany();
    await prisma.ledgerTransaction.deleteMany();
    await prisma.payment.deleteMany();
  }
});