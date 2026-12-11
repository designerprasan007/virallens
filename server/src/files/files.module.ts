import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { AuthModule } from "../auth/auth.module";
import { EmbeddingsModule } from "../embeddings/embeddings.module";
import { PDF_QUEUE, PdfProcessingProcessor } from "./pdf-processing.processor";
import { FilesController } from "./files.controller";
import { FilesService } from "./files.service";
import { PdfChunk, PdfChunkSchema } from "./schemas/pdf-chunk.schema";
import { StoredFile, StoredFileSchema } from "./schemas/file.schema";

@Module({
  imports: [
    AuthModule,
    EmbeddingsModule,
    BullModule.registerQueue({ name: PDF_QUEUE }),
    MongooseModule.forFeature([
      { name: StoredFile.name, schema: StoredFileSchema },
      { name: PdfChunk.name, schema: PdfChunkSchema }
    ])
  ],
  controllers: [FilesController],
  providers: [FilesService, PdfProcessingProcessor],
  exports: [MongooseModule]
})
export class FilesModule {}
