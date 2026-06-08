import { Module } from '@nestjs/common';
import { LedgerModule } from '../ledger/ledger.module';
import { PersistenceModule } from '../persistence/persistence.module';
import { OpsController } from './ops.controller';
import { OpsService } from './ops.service';

@Module({
  imports: [PersistenceModule, LedgerModule],
  controllers: [OpsController],
  providers: [OpsService],
})
export class OpsModule {}
