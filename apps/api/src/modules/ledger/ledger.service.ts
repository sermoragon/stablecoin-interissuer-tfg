import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  LedgerEntrySide,
  LedgerTransactionStatus,
  LedgerTransactionType,
  PaymentStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../persistence/prisma.service';

export const LEDGER_EVENT_TYPES = {
  SETTLEMENT_PROVISIONAL_CREATED: 'LEDGER_SETTLEMENT_PROVISIONAL_CREATED',
  SETTLEMENT_POSTED: 'LEDGER_SETTLEMENT_POSTED',
  SETTLEMENT_REVERSED: 'LEDGER_SETTLEMENT_REVERSED',
} as const;

export const LEDGER_ACCOUNTS = {
  ISSUER_A_STABLECOIN_LIABILITY: {
    code: 'ISSUER_A_STABLECOIN_LIABILITY',
    name: 'Issuer A stablecoin liability',
  },
  XRPL_SETTLEMENT_CLEARING: {
    code: 'XRPL_SETTLEMENT_CLEARING',
    name: 'XRPL settlement clearing',
  },
} as const;

export type LedgerEntryBalanceInput = {
  side: LedgerEntrySide;
  amount: Prisma.Decimal | string | number;
  currency: string;
};

type SettlementLedgerEntryInput = LedgerEntryBalanceInput & {
  accountCode: string;
  accountName: string;
};

@Injectable()
export class LedgerService {
  private readonly decimalScale = 1_000_000n;

  constructor(private readonly prisma: PrismaService) {}
  
  async getPaymentLedgerAudit(paymentId: string) {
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
        amount: true,
        currency: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!payment) {
      throw new NotFoundException(`Payment ${paymentId} not found`);
    }

    const [ledgerTransactions, events] = await Promise.all([
      this.prisma.ledgerTransaction.findMany({
        where: {
          paymentId,
        },
        orderBy: {
          createdAt: 'asc',
        },
        include: {
          entries: {
            orderBy: {
              createdAt: 'asc',
            },
          },
        },
      }),
      this.prisma.paymentEvent.findMany({
        where: {
          paymentId,
        },
        orderBy: {
          createdAt: 'asc',
        },
        select: {
          id: true,
          type: true,
          payload: true,
          createdAt: true,
        },
      }),
    ]);

    const mappedLedgerTransactions = ledgerTransactions.map((transaction) => {
      const balance = this.buildBalanceSummary(transaction.entries);

      return {
        id: transaction.id,
        type: transaction.type,
        status: transaction.status,
        amount: transaction.amount.toString(),
        currency: transaction.currency,
        reference: transaction.reference,
        description: transaction.description,
        postedAt: transaction.postedAt?.toISOString() ?? null,
        reversedAt: transaction.reversedAt?.toISOString() ?? null,
        createdAt: transaction.createdAt.toISOString(),
        updatedAt: transaction.updatedAt.toISOString(),
        balanced: balance.every((item) => item.balanced),
        balance,
        entries: transaction.entries.map((entry) => ({
          id: entry.id,
          accountCode: entry.accountCode,
          accountName: entry.accountName,
          side: entry.side,
          amount: entry.amount.toString(),
          currency: entry.currency,
          createdAt: entry.createdAt.toISOString(),
        })),
      };
    });

    const aggregateBalance = this.buildBalanceSummary(
      ledgerTransactions.flatMap((transaction) => transaction.entries),
    );

    return {
      payment: {
        id: payment.id,
        correlationId: payment.correlationId,
        instructionId: payment.instructionId,
        endToEndId: payment.endToEndId,
        status: payment.status,
        amount: payment.amount.toString(),
        currency: payment.currency,
        createdAt: payment.createdAt.toISOString(),
        updatedAt: payment.updatedAt.toISOString(),
      },
      ledgerTransactions: mappedLedgerTransactions,
      aggregateBalance,
      events: events.map((event) => ({
        id: event.id,
        type: event.type,
        payload: event.payload,
        createdAt: event.createdAt.toISOString(),
      })),
    };
  }

  async createSettlementProvisional(paymentId: string) {
    const existingTransaction =
      await this.findSettlementTransactionWithEntries(paymentId);

    if (existingTransaction) {
      this.assertLedgerBalanced(existingTransaction.entries);
      return existingTransaction;
    }

    const payment = await this.prisma.payment.findUnique({
      where: {
        id: paymentId,
      },
    });

    if (!payment) {
      throw new NotFoundException(`Payment ${paymentId} not found`);
    }

    if (payment.status !== PaymentStatus.XRPL_SETTLEMENT_REQUESTED) {
      throw new BadRequestException(
        `Payment must be XRPL_SETTLEMENT_REQUESTED before creating a provisional ledger entry. Current status: ${payment.status}`,
      );
    }

    const entries = this.buildSettlementEntries({
      amount: payment.amount,
      currency: payment.currency,
    });

    this.assertLedgerBalanced(entries);

    const createdAt = new Date();

    return this.prisma.$transaction(async (tx) => {
      const ledgerTransaction = await tx.ledgerTransaction.create({
        data: {
          paymentId: payment.id,
          type: LedgerTransactionType.XRPL_SETTLEMENT,
          status: LedgerTransactionStatus.PROVISIONAL,
          amount: payment.amount,
          currency: payment.currency,
          reference: payment.correlationId,
          description: 'Provisional ledger entry for XRPL settlement',
          entries: {
            create: entries.map((entry) => ({
              accountCode: entry.accountCode,
              accountName: entry.accountName,
              side: entry.side,
              amount: entry.amount,
              currency: entry.currency,
            })),
          },
        },
        include: {
          entries: true,
        },
      });

      await tx.paymentEvent.create({
        data: {
          paymentId: payment.id,
          type: LEDGER_EVENT_TYPES.SETTLEMENT_PROVISIONAL_CREATED,
          payload: {
            ledgerTransactionId: ledgerTransaction.id,
            status: LedgerTransactionStatus.PROVISIONAL,
            amount: payment.amount.toString(),
            currency: payment.currency,
            createdAt: createdAt.toISOString(),
          },
        },
      });

      return ledgerTransaction;
    });
  }

  async postSettlement(paymentId: string) {
    const ledgerTransaction =
      await this.findSettlementTransactionWithEntries(paymentId);

    if (!ledgerTransaction) {
      throw new NotFoundException(
        `Settlement ledger transaction for payment ${paymentId} not found`,
      );
    }

    if (ledgerTransaction.status === LedgerTransactionStatus.POSTED) {
      this.assertLedgerBalanced(ledgerTransaction.entries);
      return ledgerTransaction;
    }

    if (ledgerTransaction.status === LedgerTransactionStatus.REVERSED) {
      throw new BadRequestException(
        `Cannot post a reversed settlement ledger transaction for payment ${paymentId}`,
      );
    }

    this.assertLedgerBalanced(ledgerTransaction.entries);

    const postedAt = new Date();

    return this.prisma.$transaction(async (tx) => {
      const updatedTransaction = await tx.ledgerTransaction.update({
        where: {
          id: ledgerTransaction.id,
        },
        data: {
          status: LedgerTransactionStatus.POSTED,
          postedAt,
        },
        include: {
          entries: true,
        },
      });

      await tx.paymentEvent.create({
        data: {
          paymentId,
          type: LEDGER_EVENT_TYPES.SETTLEMENT_POSTED,
          payload: {
            ledgerTransactionId: ledgerTransaction.id,
            status: LedgerTransactionStatus.POSTED,
            postedAt: postedAt.toISOString(),
          },
        },
      });

      return updatedTransaction;
    });
  }

  async reverseSettlementProvisional(
    paymentId: string,
    reason = 'XRPL settlement failed',
  ) {
    const ledgerTransaction =
      await this.findSettlementTransactionWithEntries(paymentId);

    if (!ledgerTransaction) {
      throw new NotFoundException(
        `Settlement ledger transaction for payment ${paymentId} not found`,
      );
    }

    if (ledgerTransaction.status === LedgerTransactionStatus.REVERSED) {
      this.assertLedgerBalanced(ledgerTransaction.entries);
      return ledgerTransaction;
    }

    if (ledgerTransaction.status === LedgerTransactionStatus.POSTED) {
      throw new BadRequestException(
        `Cannot reverse a posted settlement ledger transaction for payment ${paymentId}`,
      );
    }

    this.assertLedgerBalanced(ledgerTransaction.entries);

    const reversedAt = new Date();

    return this.prisma.$transaction(async (tx) => {
      const updatedTransaction = await tx.ledgerTransaction.update({
        where: {
          id: ledgerTransaction.id,
        },
        data: {
          status: LedgerTransactionStatus.REVERSED,
          reversedAt,
        },
        include: {
          entries: true,
        },
      });

      await tx.paymentEvent.create({
        data: {
          paymentId,
          type: LEDGER_EVENT_TYPES.SETTLEMENT_REVERSED,
          payload: {
            ledgerTransactionId: ledgerTransaction.id,
            status: LedgerTransactionStatus.REVERSED,
            reason,
            reversedAt: reversedAt.toISOString(),
          },
        },
      });

      return updatedTransaction;
    });
  }

  assertLedgerBalanced(entries: LedgerEntryBalanceInput[]): void {
    if (entries.length < 2) {
      throw new BadRequestException(
        'A ledger transaction must contain at least two entries',
      );
    }

    const totalsByCurrency = new Map<
      string,
      {
        debit: bigint;
        credit: bigint;
      }
    >();

    for (const entry of entries) {
      if (!entry.currency) {
        throw new BadRequestException('Ledger entry currency is required');
      }

      const amount = this.toScaledAmount(entry.amount);

      const currentTotals = totalsByCurrency.get(entry.currency) ?? {
        debit: 0n,
        credit: 0n,
      };

      if (entry.side === LedgerEntrySide.DEBIT) {
        currentTotals.debit += amount;
      } else if (entry.side === LedgerEntrySide.CREDIT) {
        currentTotals.credit += amount;
      } else {
        throw new BadRequestException(`Unknown ledger entry side: ${entry.side}`);
      }

      totalsByCurrency.set(entry.currency, currentTotals);
    }

    for (const [currency, totals] of totalsByCurrency.entries()) {
      if (totals.debit !== totals.credit) {
        throw new BadRequestException(
          `Unbalanced ledger transaction for ${currency}: DEBIT=${totals.debit.toString()} CREDIT=${totals.credit.toString()}`,
        );
      }
    }
  }

  private async findSettlementTransactionWithEntries(paymentId: string) {
    return this.prisma.ledgerTransaction.findUnique({
      where: {
        paymentId_type: {
          paymentId,
          type: LedgerTransactionType.XRPL_SETTLEMENT,
        },
      },
      include: {
        entries: true,
      },
    });
  }

  private buildSettlementEntries(input: {
    amount: Prisma.Decimal | string;
    currency: string;
  }): SettlementLedgerEntryInput[] {
    return [
      {
        accountCode: LEDGER_ACCOUNTS.ISSUER_A_STABLECOIN_LIABILITY.code,
        accountName: LEDGER_ACCOUNTS.ISSUER_A_STABLECOIN_LIABILITY.name,
        side: LedgerEntrySide.DEBIT,
        amount: input.amount,
        currency: input.currency,
      },
      {
        accountCode: LEDGER_ACCOUNTS.XRPL_SETTLEMENT_CLEARING.code,
        accountName: LEDGER_ACCOUNTS.XRPL_SETTLEMENT_CLEARING.name,
        side: LedgerEntrySide.CREDIT,
        amount: input.amount,
        currency: input.currency,
      },
    ];
  }

  private buildBalanceSummary(entries: LedgerEntryBalanceInput[]) {
    const totalsByCurrency = new Map<
      string,
      {
        debit: bigint;
        credit: bigint;
      }
    >();

    for (const entry of entries) {
      const amount = this.toScaledAmount(entry.amount);

      const currentTotals = totalsByCurrency.get(entry.currency) ?? {
        debit: 0n,
        credit: 0n,
      };

      if (entry.side === LedgerEntrySide.DEBIT) {
        currentTotals.debit += amount;
      } else if (entry.side === LedgerEntrySide.CREDIT) {
        currentTotals.credit += amount;
      }

      totalsByCurrency.set(entry.currency, currentTotals);
    }

    return Array.from(totalsByCurrency.entries()).map(([currency, totals]) => ({
      currency,
      debit: this.fromScaledAmount(totals.debit),
      credit: this.fromScaledAmount(totals.credit),
      balanced: totals.debit === totals.credit,
    }));
  }

  private fromScaledAmount(amount: bigint): string {
    const wholePart = amount / this.decimalScale;
    const fractionPart = amount % this.decimalScale;

    const normalizedFraction = fractionPart
      .toString()
      .padStart(6, '0')
      .replace(/0+$/, '');

    if (!normalizedFraction) {
      return wholePart.toString();
    }

    return `${wholePart.toString()}.${normalizedFraction}`;
  }

  private toScaledAmount(amount: Prisma.Decimal | string | number): bigint {
    const value = amount.toString();

    if (!/^\d+(\.\d+)?$/.test(value)) {
      throw new BadRequestException(`Invalid ledger amount: ${value}`);
    }

    const [wholePart, fractionPart = ''] = value.split('.');

    if (fractionPart.length > 6 && /[1-9]/.test(fractionPart.slice(6))) {
      throw new BadRequestException(
        `Ledger amount supports up to 6 decimal places: ${value}`,
      );
    }

    const normalizedFraction = fractionPart.slice(0, 6).padEnd(6, '0');
    const scaledAmount =
      BigInt(wholePart) * this.decimalScale + BigInt(normalizedFraction);

    if (scaledAmount <= 0n) {
      throw new BadRequestException(
        `Ledger amount must be greater than zero: ${value}`,
      );
    }

    return scaledAmount;
  }
}