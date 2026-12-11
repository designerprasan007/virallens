import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { VoyageAIClient } from "voyageai";
import { EmbeddingsService } from "./embeddings.service";

@Module({
  providers: [
    {
      provide: VoyageAIClient,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new VoyageAIClient({ apiKey: config.getOrThrow<string>("VOYAGE_API_KEY") })
    },
    EmbeddingsService
  ],
  exports: [EmbeddingsService]
})
export class EmbeddingsModule {}
