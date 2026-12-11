import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument, Types } from "mongoose";

export type ProcessingStatus = "queued" | "processing" | "ready" | "failed";

@Schema({ timestamps: true })
export class StoredFile {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true })
  mimeType!: string;

  @Prop({ required: true, min: 1 })
  size!: number;

  @Prop({ type: Types.ObjectId, required: true, unique: true })
  gridFsId!: Types.ObjectId;

  @Prop({
    type: String,
    enum: ["queued", "processing", "ready", "failed"],
    default: "queued",
    index: true
  })
  status!: ProcessingStatus;

  @Prop()
  processingError?: string;
}

export type StoredFileDocument = HydratedDocument<StoredFile>;
export const StoredFileSchema = SchemaFactory.createForClass(StoredFile);
StoredFileSchema.index({ userId: 1, createdAt: -1 });
