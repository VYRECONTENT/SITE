import { Module } from "@nestjs/common";
import { WithdrawalsController } from "./withdrawals.controller";
import { WithdrawalsService } from "./withdrawals.service";
import { DashboardService } from "../dashboard/dashboard.service";

@Module({
  controllers: [WithdrawalsController],
  providers: [WithdrawalsService, DashboardService],
})
export class WithdrawalsModule {}
