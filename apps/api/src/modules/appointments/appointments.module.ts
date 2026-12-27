import { Module } from '@nestjs/common';
import { AppointmentsController, ReceptionController } from './appointments.controller';
import { AppointmentsService } from './appointments.service';

@Module({
  controllers: [ReceptionController, AppointmentsController],
  providers: [AppointmentsService],
})
export class AppointmentsModule {}
