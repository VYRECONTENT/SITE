import { Module } from "@nestjs/common";
import { OperatorsController } from "./operators.controller";
import { OperatorsService } from "./operators.service";
import { DashboardService } from "../dashboard/dashboard.service";

@Module({
  controllers: [OperatorsController],
  providers: [OperatorsService, DashboardService],
})
export class OperatorsModule {}
