import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument, Types } from "mongoose";

@Schema({ collection: "pdf_chunks" })
export class PdfChunk {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  fileId!: Types.ObjectId;

  @Prop({ required: true })
  fileName!: string;

  @Prop({ required: true })
  text!: string;

  @Prop({ required: true, min: 0 })
  chunkIndex!: number;

  @Prop({ type: [Number], required: true, select: false })
  embedding!: number[];
}

export type PdfChunkDocument = HydratedDocument<PdfChunk>;
export const PdfChunkSchema = SchemaFactory.createForClass(PdfChunk);
PdfChunkSchema.index({ userId: 1, fileId: 1, chunkIndex: 1 }, { unique: true });
