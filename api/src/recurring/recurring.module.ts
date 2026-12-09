import { Body, Controller, Delete, Get, Module, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Roles } from '../common/auth.decorators';
import { DealsModule } from '../deals/deals.module';
import { CreateRecurringDto } from './recurring.dto';
import { RecurringService } from './recurring.service';

@ApiTags('recurring')
@ApiBearerAuth()
@Controller('recurring')
class RecurringController {
  constructor(private readonly svc: RecurringService) {}

  @Post()
  @Roles('SUPPLIER')
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateRecurringDto) {
    return this.svc.create(u.id, dto);
  }

  @Get()
  list(@CurrentUser() u: AuthUser) {
    return this.svc.list(u.id);
  }

  @Delete(':id')
  deactivate(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.deactivate(u.id, id);
  }
}

@Module({ imports: [DealsModule], controllers: [RecurringController], providers: [RecurringService], exports: [RecurringService] })
export class RecurringModule {}
