import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { RoleName } from "@prisma/client";
import * as bcrypt from "bcrypt";

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  findByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      include: { roles: { include: { role: true } }, profile: true },
    });
  }

  findById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      include: { roles: { include: { role: true } }, profile: true },
    });
  }

  async list(profileId: number) {
    return this.prisma.user.findMany({
      where: { profileId },
      include: { roles: { include: { role: true } } },
      orderBy: { createdAt: "desc" },
    });
  }

  async createUser(profileId: number, input: { name: string; email: string; password: string; roles: RoleName[] }) {
    const hash = await bcrypt.hash(input.password, 12);
    const user = await this.prisma.user.create({
      data: {
        profileId,
        name: input.name,
        email: input.email,
        passwordHash: hash,
        roles: {
          create: input.roles.map((r) => ({
            role: { connect: { name: r } },
          })),
        },
      },
      include: { roles: { include: { role: true } } },
    });
    return user;
  }

  touchLastLogin(id: string) {
    return this.prisma.user.update({ where: { id }, data: { lastLoginAt: new Date() } });
  }
}
