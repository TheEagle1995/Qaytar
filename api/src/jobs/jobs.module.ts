import { Module } from '@nestjs/common';
import { DealsModule } from '../deals/deals.module';
import { RecurringModule } from '../recurring/recurring.module';
import { JobsService } from './jobs.service';

@Module({ imports: [DealsModule, RecurringModule], providers: [JobsService], exports: [JobsService] })
export class JobsModule {}
