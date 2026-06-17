import { Module } from '@nestjs/common';
import { HealthModule } from './modules/health/health.module';
import { IssuerAModule } from './modules/issuer-a/issuer-a.module';
import { IssuerBModule } from './modules/issuer-b/issuer-b.module';
import { XrplModule } from './modules/xrpl/xrpl.module';
import { OrchestrationModule } from './modules/orchestration/orchestration.module';
import { LedgerModule } from './modules/ledger/ledger.module';
import { OpsModule } from './modules/ops/ops.module';
import { ObservabilityModule } from './modules/observability/observability.module';

@Module({
  imports: [
    HealthModule,
    IssuerAModule,
    IssuerBModule,
    XrplModule,
    OrchestrationModule,
    LedgerModule,
    OpsModule,
    ObservabilityModule,
  ],
})
export class AppModule {}