import { Controller, Get, Param } from '@nestjs/common';
import { LedgerService } from './ledger.service';

@Controller('ledger')
export class LedgerController {
  constructor(private readonly ledgerService: LedgerService) {}

  @Get('payments/:paymentId/audit')
  async getPaymentLedgerAudit(@Param('paymentId') paymentId: string) {
    return this.ledgerService.getPaymentLedgerAudit(paymentId);
  }
}