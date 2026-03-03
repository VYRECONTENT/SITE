import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

@Injectable()
export class CashService {
  constructor(private prisma: PrismaService) {}

  async getInitialCash(profileId: number) {
    const row = await this.prisma.initialCash.findFirst({
      where: { profileId },
      orderBy: { setAt: "desc" },
    });
    return row ?? { amount: "0.00" };
  }

  async setInitialCash(profileId: number, setById: string, amountStr: string) {
    const amount = Number(amountStr);
    if (!Number.isFinite(amount) || amount < 0) throw new BadRequestException("Valor inválido");
    return this.prisma.initialCash.create({ data: { profileId, setById, amount: String(amount) } });
  }
}
