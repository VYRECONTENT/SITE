import { Controller, Get } from "@nestjs/common";
import { APP_VERSION } from "../../version";

@Controller()
export class HealthController {
  @Get("health")
  health() {
    return {
      ok: true,
      version: APP_VERSION,
      time: new Date().toISOString(),
    };
  }
}
