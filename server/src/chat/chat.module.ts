import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { AuthModule } from "../auth/auth.module";
import { OpenAiModule } from "../openai/openai.module";
import { EmbeddingsModule } from "../embeddings/embeddings.module";
import { PdfChunk, PdfChunkSchema } from "../files/schemas/pdf-chunk.schema";
import { StoredFile, StoredFileSchema } from "../files/schemas/file.schema";
import { ChatController } from "./chat.controller";
import { ChatService } from "./chat.service";
import { ChatMessage, ChatMessageSchema } from "./schemas/chat-message.schema";

@Module({
  imports: [
    AuthModule,
    OpenAiModule,
    EmbeddingsModule,
    MongooseModule.forFeature([
      { name: ChatMessage.name, schema: ChatMessageSchema },
      { name: PdfChunk.name, schema: PdfChunkSchema },
      { name: StoredFile.name, schema: StoredFileSchema }
    ])
  ],
  controllers: [ChatController],
  providers: [ChatService]
})
export class ChatModule {}
