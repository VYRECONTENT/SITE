import { Module } from "@nestjs/common";
import { WithdrawalRequestsController } from "./withdrawalRequests.controller";
import { WithdrawalRequestsService } from "./withdrawalRequests.service";
import { DashboardService } from "../dashboard/dashboard.service";

@Module({
  controllers: [WithdrawalRequestsController],
  providers: [WithdrawalRequestsService, DashboardService],
})
export class WithdrawalRequestsModule {}
