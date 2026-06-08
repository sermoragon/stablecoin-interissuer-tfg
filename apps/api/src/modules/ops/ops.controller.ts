import { Controller, Get, Param, Query } from '@nestjs/common';
import { OpsService } from './ops.service';

@Controller('ops')
export class OpsController {
  constructor(private readonly opsService: OpsService) {}

  @Get('payments/recent')
  async getRecentPayments(@Query('limit') limit?: string) {
    return this.opsService.getRecentPayments(limit);
  }

  @Get('payments/by-correlation/:correlationId')
  async getPaymentByCorrelationId(
    @Param('correlationId') correlationId: string,
  ) {
    return this.opsService.getPaymentDetailByCorrelationId(correlationId);
  }

  @Get('payments/:paymentId')
  async getPaymentById(@Param('paymentId') paymentId: string) {
    return this.opsService.getPaymentDetail(paymentId);
  }
}