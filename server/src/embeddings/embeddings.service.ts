import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { VoyageAIClient } from "voyageai";

export type EmbeddingInputType = "query" | "document";

@Injectable()
export class EmbeddingsService {
  constructor(
    private readonly voyage: VoyageAIClient,
    private readonly config: ConfigService
  ) {}

  async embed(inputs: string[], inputType: EmbeddingInputType): Promise<number[][]> {
    if (inputs.length === 0) return [];

    const dimensions = this.config.get<number>("VOYAGE_EMBEDDING_DIMENSIONS", 1024);
    const response = await this.voyage.embed({
      input: inputs,
      model: this.config.get<string>("VOYAGE_EMBEDDING_MODEL", "voyage-4"),
      inputType,
      outputDimension: dimensions,
      outputDtype: "float"
    });

    const data = response.data;
    if (!data || data.length !== inputs.length) {
      throw new Error("Voyage AI returned an incomplete embedding response.");
    }

    return data.map((item) => {
      const vector = item.embedding;
      if (!vector || vector.length !== dimensions) {
        throw new Error(
          `Voyage AI returned an invalid embedding; expected ${dimensions} dimensions.`
        );
      }
      return vector;
    });
  }
}
