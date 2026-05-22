import { Test, TestingModule } from '@nestjs/testing';
import { LedgerTransactionStatus, PaymentStatus } from '@prisma/client';
import { LedgerController } from '../ledger.controller';
import { LedgerService } from '../ledger.service';

describe('LedgerController', () => {
  const paymentId = 'payment-1';

  let controller: LedgerController;
  let ledgerService: any;

  beforeEach(async () => {
    ledgerService = {
      getPaymentLedgerAudit: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [LedgerController],
      providers: [
        {
          provide: LedgerService,
          useValue: ledgerService,
        },
      ],
    }).compile();

    controller = module.get<LedgerController>(LedgerController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('delegates payment ledger audit lookup to LedgerService', async () => {
    ledgerService.getPaymentLedgerAudit.mockResolvedValue({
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
    });

    const result = await controller.getPaymentLedgerAudit(paymentId);

    expect(result).toMatchObject({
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
    });

    expect(ledgerService.getPaymentLedgerAudit).toHaveBeenCalledWith(paymentId);
  });
});