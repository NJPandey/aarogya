import { Module } from '@nestjs/common';
import { PatientsController, SearchController } from './patients.controller';
import { PatientsService } from './patients.service';

@Module({
  controllers: [PatientsController, SearchController],
  providers: [PatientsService],
})
export class PatientsModule {}
