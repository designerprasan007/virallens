import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument, Types } from "mongoose";

export type MessageRole = "user" | "assistant";

@Schema({ timestamps: true })
export class ChatMessage {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ type: String, enum: ["user", "assistant"], required: true })
  role!: MessageRole;

  @Prop({ required: true, maxlength: 4000 })
  content!: string;
}

export type ChatMessageDocument = HydratedDocument<ChatMessage>;
export const ChatMessageSchema = SchemaFactory.createForClass(ChatMessage);
ChatMessageSchema.index({ userId: 1, createdAt: -1 });
