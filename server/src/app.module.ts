import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import * as Joi from "joi";
import { JwtModule } from "@nestjs/jwt";
import { MongooseModule } from "@nestjs/mongoose";
import { AuthModule } from "./auth/auth.module";
import { ChatModule } from "./chat/chat.module";
import { FilesModule } from "./files/files.module";
import { HealthController } from "./health/health.controller";

function redisConnection(redisUrl: string) {
  const parsed = new URL(redisUrl);
  if (parsed.protocol !== "redis:" && parsed.protocol !== "rediss:") {
    throw new Error("REDIS_URL must use redis:// or rediss://.");
  }
  const database = parsed.pathname.length > 1 ? Number(parsed.pathname.slice(1)) : 0;
  if (!Number.isInteger(database) || database < 0) {
    throw new Error("REDIS_URL must contain a non-negative integer database path.");
  }
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    db: database,
    tls: parsed.protocol === "rediss:" ? {} : undefined,
    maxRetriesPerRequest: null as null
  };
}

function jwtDurationInSeconds(duration: string) {
  const match = /^(\d+)([smhd])$/.exec(duration);
  if (!match) throw new Error("JWT_EXPIRES_IN must be a duration such as 30m or 7d.");
  const amount = Number(match[1]);
  const unitSeconds =
    match[2] === "s" ? 1 : match[2] === "m" ? 60 : match[2] === "h" ? 3600 : 86400;
  return amount * unitSeconds;
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: Joi.object({
        NODE_ENV: Joi.string().valid("development", "production", "test").default("development"),
        PORT: Joi.number().port().default(8000),
        CLIENT_ORIGIN: Joi.string().uri().default("http://localhost:3000"),
        MONGODB_URI: Joi.string().required(),
        REDIS_URL: Joi.string().required(),
        OPENAI_API_KEY: Joi.string().required(),
        VOYAGE_API_KEY: Joi.string().required(),
        VOYAGE_EMBEDDING_MODEL: Joi.string().default("voyage-4"),
        VOYAGE_EMBEDDING_DIMENSIONS: Joi.number()
          .valid(256, 512, 1024, 2048)
          .default(1024),
        OPENAI_CHAT_MODEL: Joi.string().default("gpt-4o-mini"),
        JWT_SECRET: Joi.string().min(32).required(),
        JWT_EXPIRES_IN: Joi.string().pattern(/^\d+[smhd]$/).default("7d"),
        COOKIE_SECURE: Joi.boolean().default(false),
        ATLAS_VECTOR_INDEX: Joi.string().default("pdf_chunks_vector"),
        MAX_UPLOAD_BYTES: Joi.number().positive().default(20 * 1024 * 1024)
      })
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>("MONGODB_URI")
      })
    }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: redisConnection(config.getOrThrow<string>("REDIS_URL"))
      })
    }),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>("JWT_SECRET"),
        signOptions: {
          expiresIn: jwtDurationInSeconds(config.get<string>("JWT_EXPIRES_IN", "7d"))
        }
      })
    }),
    AuthModule,
    FilesModule,
    ChatModule
  ],
  controllers: [HealthController]
})
export class AppModule {}
