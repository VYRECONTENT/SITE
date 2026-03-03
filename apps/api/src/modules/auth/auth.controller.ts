import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { AuthService } from "./auth.service";
import { Public } from "../rbac/public.decorator";
import { JwtAuthGuard } from "./jwtAuth.guard";
import { AuditService } from "../audit/audit.service";

@Controller("auth")
export class AuthController {
  constructor(private auth: AuthService, private audit: AuditService) {}

  @Public()
  @Post("login")
  async login(@Req() req: any, @Body() body: { email: string; password: string }) {
    const data = await this.auth.login(body.email, body.password);

    // Auditoria (login)
    try {
      await this.audit.log({
        actorUserId: data.user?.id ?? null,
        profileId: data.user?.profileId ?? 1,
        action: "AUTH_LOGIN_SUCCESS",
        entityType: "User",
        entityId: data.user?.id ?? body.email,
        after: { email: body.email },
        ip: req.ip,
        userAgent: req.headers["user-agent"],
      });
    } catch {
      // nunca quebra o login por causa de auditoria
    }

    return data;
  }

  @Public()
  @Post("refresh")
  async refresh(@Body() body: { refreshToken: string }) {
    return this.auth.refresh(body.refreshToken);
  }

  @UseGuards(JwtAuthGuard)
  @Get("me")
  async me(@Req() req: any) {
    return { user: req.user };
  }
}
