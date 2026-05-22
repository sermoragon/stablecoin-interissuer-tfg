import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { PaymentStatus } from '@prisma/client';
import { LedgerService } from '../ledger/ledger.service';
import { PrismaService } from '../persistence/prisma.service';
import { XrplSettlementService } from '../xrpl/xrpl-settlement.service';
import { PaymentStateMachineService } from './payment-state-machine.service';

const PAYMENT_STATUS_CHANGED = 'PAYMENT_STATUS_CHANGED';

export type SettlePaymentWithXrplInput = {
  paymentId: string;
  destinationAmount?: string;
  sendMax?: string;
};

@Injectable()
export class PaymentOrchestratorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stateMachine: PaymentStateMachineService,
    private readonly xrplSettlementService: XrplSettlementService,
    private readonly ledgerService: LedgerService,
  ) {}

  async settlePaymentWithXrpl(input: SettlePaymentWithXrplInput) {
    const payment = await this.prisma.payment.findUnique({
      where: {
        id: input.paymentId,
      },
    });

    if (!payment) {
      throw new NotFoundException(`Payment ${input.paymentId} not found`);
    }

    if (payment.status === PaymentStatus.SETTLED) {
      return {
        paymentId: payment.id,
        status: payment.status,
        alreadySettled: true,
      };
    }

    if (payment.status === PaymentStatus.ISO_ACK_ACCEPTED) {
      await this.transitionPayment(
        payment.id,
        payment.status,
        PaymentStatus.XRPL_SETTLEMENT_REQUESTED,
        'XRPL settlement requested by orchestrator',
      );

      await this.ledgerService.createSettlementProvisional(payment.id);

      return this.executeRequestedXrplSettlement(input, payment.id);
    }

    if (payment.status === PaymentStatus.XRPL_SETTLEMENT_REQUESTED) {
      await this.ledgerService.createSettlementProvisional(payment.id);

      return this.executeRequestedXrplSettlement(input, payment.id);
    }

    if (payment.status === PaymentStatus.XRPL_SETTLEMENT_CONFIRMED) {
      return this.finalizeConfirmedSettlement(payment.id);
    }

    throw new BadRequestException(
      `Payment must be ISO_ACK_ACCEPTED, XRPL_SETTLEMENT_REQUESTED or XRPL_SETTLEMENT_CONFIRMED before XRPL orchestration. Current status: ${payment.status}`,
    );
  }

  private async executeRequestedXrplSettlement(
    input: SettlePaymentWithXrplInput,
    paymentId: string,
  ) {
    let xrplResult: unknown;

    try {
      xrplResult = await this.xrplSettlementService.settleCrossCurrencyPayment({
        paymentId,
        destinationAmount: input.destinationAmount,
        sendMax: input.sendMax,
      });
    } catch (error) {
      const failureReason =
        error instanceof Error
          ? error.message
          : 'Payment orchestration failed during XRPL settlement';

      await this.transitionPayment(
        paymentId,
        PaymentStatus.XRPL_SETTLEMENT_REQUESTED,
        PaymentStatus.XRPL_SETTLEMENT_FAILED,
        'XRPL settlement failed',
      );

      await this.ledgerService.reverseSettlementProvisional(
        paymentId,
        failureReason,
      );

      await this.transitionPayment(
        paymentId,
        PaymentStatus.XRPL_SETTLEMENT_FAILED,
        PaymentStatus.FAILED,
        'Payment failed after XRPL settlement failure',
      );

      throw new InternalServerErrorException(failureReason);
    }

    await this.transitionPayment(
      paymentId,
      PaymentStatus.XRPL_SETTLEMENT_REQUESTED,
      PaymentStatus.XRPL_SETTLEMENT_CONFIRMED,
      'XRPL settlement confirmed',
    );

    return this.finalizeConfirmedSettlement(paymentId, xrplResult);
  }

  private async finalizeConfirmedSettlement(
    paymentId: string,
    xrplResult?: unknown,
  ) {
    const postedLedger = await this.ledgerService.postSettlement(paymentId);

    const settledPayment = await this.transitionPayment(
      paymentId,
      PaymentStatus.XRPL_SETTLEMENT_CONFIRMED,
      PaymentStatus.SETTLED,
      'Payment settled after XRPL confirmation and ledger posting',
    );

    return {
      paymentId,
      status: settledPayment.status,
      ...(xrplResult === undefined
        ? {}
        : {
            xrpl: xrplResult,
          }),
      ledger: {
        transactionId: postedLedger.id,
        status: postedLedger.status,
      },
    };
  }

  private async transitionPayment(
    paymentId: string,
    from: PaymentStatus,
    to: PaymentStatus,
    reason: string,
  ) {
    this.stateMachine.assertTransitionAllowed(from, to);

    return this.prisma.$transaction(async (tx) => {
      const updatedPayment = await tx.payment.update({
        where: {
          id: paymentId,
        },
        data: {
          status: to,
        },
      });

      await tx.paymentEvent.create({
        data: {
          paymentId,
          type: PAYMENT_STATUS_CHANGED,
          payload: {
            from,
            to,
            reason,
            changedAt: new Date().toISOString(),
          },
        },
      });

      return updatedPayment;
    });
  }
}