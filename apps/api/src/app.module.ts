import { DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { CoreModule } from './core.module';
import type { Db } from './database/db';
import { AdminModule } from './modules/admin/admin.module';
import { AppointmentsModule } from './modules/appointments/appointments.module';
import { AuthModule } from './modules/auth/auth.module';
import { CareModule } from './modules/care/care.module';
import { DoctorModule } from './modules/doctor/doctor.module';
import { LabModule } from './modules/lab/lab.module';
import { MetaModule } from './modules/meta/meta.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PatientsModule } from './modules/patients/patients.module';
import { PharmacyModule } from './modules/pharmacy/pharmacy.module';
import { VisitsModule } from './modules/visits/visits.module';
import { AllExceptionsFilter, AuthGuard, RolesGuard } from './shared/guards';
import type { AppConfig } from './shared/types';

@Module({})
export class AppModule {
  /**
   * The database and runtime config are supplied explicitly so tests can boot
   * an isolated in-memory clinic while production boots from env/config.
   */
  static register(db: Db, config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        CoreModule.register(db, config),
        AuthModule,
        MetaModule,
        PatientsModule,
        AppointmentsModule,
        DoctorModule,
        VisitsModule,
        LabModule,
        PharmacyModule,
        CareModule,
        AdminModule,
        NotificationsModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
      ],
    };
  }
}
