import { Module } from "@nestjs/common";
import { PrismaModule } from "./prisma/prisma.module";
import { AuditModule } from "./modules/audit/audit.module";
import { AuthModule } from "./modules/auth/auth.module";
import { UsersModule } from "./modules/users/users.module";
import { OperatorsModule } from "./modules/operators/operators.module";
import { TicketsModule } from "./modules/tickets/tickets.module";
import { DashboardModule } from "./modules/dashboard/dashboard.module";
import { CashModule } from "./modules/cash/cash.module";
import { WithdrawalsModule } from "./modules/withdrawals/withdrawals.module";
import { FlagsModule } from "./modules/flags/flags.module";
import { WithdrawalRequestsModule } from "./modules/withdrawalRequests/withdrawalRequests.module";
import { ConfigModule } from "./modules/config/config.module";
import { HealthModule } from "./modules/health/health.module";
import { ProfilesModule } from "./modules/profiles/profiles.module";
import { SuperadminModule } from "./modules/superadmin/superadmin.module";

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    AuthModule,
    UsersModule,
    OperatorsModule,
    TicketsModule,
    DashboardModule,
    CashModule,
    WithdrawalsModule,
    FlagsModule,
    WithdrawalRequestsModule,
    ConfigModule,
    HealthModule,
    ProfilesModule,
	    SuperadminModule,
  ],
})
export class AppModule {}
