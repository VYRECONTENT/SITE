import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import * as dotenv from "dotenv";

dotenv.config();

function parseAllowedOrigins(): string[] {
  const raw = process.env.CORS_ORIGIN ?? "http://localhost:3000";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { cors: false });

  const allowedOrigins = parseAllowedOrigins();
  const allowAll = allowedOrigins.includes("*");

  app.enableCors({
    origin: (origin, callback) => {
      // curl / server-to-server
      if (!origin) return callback(null, true);

      // allow-all mode
      if (allowAll) return callback(null, true);

      // Dev-friendly: allow any localhost origin/port
      if (origin.startsWith("http://localhost:") || origin.startsWith("http://127.0.0.1:")) {
        return callback(null, true);
      }

      // Allow explicit origins from env (comma-separated)
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error("Not allowed by CORS"), false);
    },
    credentials: true,
  });

  const port = parseInt(process.env.API_PORT ?? "3001", 10);
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`API listening on http://localhost:${port}`);
}
bootstrap();
