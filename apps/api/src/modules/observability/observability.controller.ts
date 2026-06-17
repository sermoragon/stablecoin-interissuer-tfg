import { Controller, Get, Param } from '@nestjs/common';
import { ObservabilityService } from './observability.service';

@Controller('observability')
export class ObservabilityController {
  constructor(private readonly observabilityService: ObservabilityService) {}

  @Get('metrics/summary')
  async getMetricsSummary() {
    return this.observabilityService.getMetricsSummary();
  }

  @Get('payments/:paymentId/timings')
  async getPaymentTimings(@Param('paymentId') paymentId: string) {
    return this.observabilityService.getPaymentTimings(paymentId);
  }
}