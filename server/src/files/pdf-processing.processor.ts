import { Processor, WorkerHost, OnWorkerEvent } from "@nestjs/bullmq";
import { Injectable, Logger } from "@nestjs/common";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import { Job } from "bullmq";
import { Connection, Model, Types } from "mongoose";
import { GridFSBucket } from "mongodb";
import pdfParse = require("pdf-parse");
import { EmbeddingsService } from "../embeddings/embeddings.service";
import { PdfChunk } from "./schemas/pdf-chunk.schema";
import { StoredFile } from "./schemas/file.schema";

export const PDF_QUEUE = "pdf-processing";

type PdfProcessJob = {
  fileId: string;
  gridFsId: string;
  userId: string;
  fileName: string;
};

const CHUNK_SIZE = 1800;
const CHUNK_OVERLAP = 200;
const EMBEDDING_BATCH_SIZE = 64;

function splitIntoChunks(input: string) {
  const text = input.replace(/\s+/g, " ").trim();
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + CHUNK_SIZE, text.length);
    if (end < text.length) {
      const boundary = text.lastIndexOf(" ", end);
      if (boundary > start + CHUNK_SIZE / 2) end = boundary;
    }
    const chunk = text.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= text.length) break;
    start = Math.max(end - CHUNK_OVERLAP, start + 1);
  }
  return chunks;
}

@Injectable()
@Processor(PDF_QUEUE, { concurrency: 2 })
export class PdfProcessingProcessor extends WorkerHost {
  private readonly logger = new Logger(PdfProcessingProcessor.name);
  private readonly bucket: GridFSBucket;

  constructor(
    @InjectConnection() connection: Connection,
    @InjectModel(PdfChunk.name) private readonly chunks: Model<PdfChunk>,
    @InjectModel(StoredFile.name) private readonly files: Model<StoredFile>,
    private readonly embeddings: EmbeddingsService
  ) {
    super();
    const database = connection.db;
    if (!database) throw new Error("MongoDB connection is not initialized.");
    this.bucket = new GridFSBucket(database, { bucketName: "uploads" });
  }

  async process(job: Job<PdfProcessJob>) {
    const { fileId, gridFsId, userId, fileName } = job.data;
    this.logger.log(`Starting PDF processing for file ${fileId}.`);
    const fileObjectId = new Types.ObjectId(fileId);
    await this.files.updateOne({ _id: fileObjectId }, { $set: { status: "processing" } });

    const pdfBuffer = await this.readGridFsFile(new Types.ObjectId(gridFsId));
    const parsed = await pdfParse(pdfBuffer);
    const textChunks = splitIntoChunks(parsed.text);
    if (textChunks.length === 0) {
      throw new Error("No readable text was found in the PDF.");
    }

    await this.chunks.deleteMany({ fileId: fileObjectId });
    const documents: Array<{
      userId: Types.ObjectId;
      fileId: Types.ObjectId;
      fileName: string;
      text: string;
      chunkIndex: number;
      embedding: number[];
    }> = [];
    for (let offset = 0; offset < textChunks.length; offset += EMBEDDING_BATCH_SIZE) {
      const batch = textChunks.slice(offset, offset + EMBEDDING_BATCH_SIZE);
      const batchEmbeddings = await this.embeddings.embed(batch, "document");
      for (let index = 0; index < batch.length; index += 1) {
        documents.push({
          userId: new Types.ObjectId(userId),
          fileId: fileObjectId,
          fileName,
          text: batch[index],
          chunkIndex: offset + index,
          embedding: batchEmbeddings[index]
        });
      }
    }
    await this.chunks.insertMany(documents, { ordered: true });
    await this.files.updateOne(
      { _id: fileObjectId },
      { $set: { status: "ready" }, $unset: { processingError: 1 } }
    );
    return { fileId, chunks: documents.length };
  }

  @OnWorkerEvent("ready")
  onReady() {
    this.logger.log(`PDF worker is ready for queue "${PDF_QUEUE}".`);
  }

  @OnWorkerEvent("error")
  onWorkerError(error: Error) {
    this.logger.error(`PDF worker error: ${error.message}`, error.stack);
  }

  @OnWorkerEvent("active")
  onActive(job: Job<PdfProcessJob>) {
    this.logger.log(`PDF job ${job.id} is active.`);
  }

  @OnWorkerEvent("completed")
  onCompleted(job: Job<PdfProcessJob>) {
    this.logger.log(`PDF job ${job.id} completed.`);
  }

  @OnWorkerEvent("failed")
  async onFailed(job: Job<PdfProcessJob> | undefined, error: Error) {
    if (!job) {
      this.logger.error(`A PDF job failed before its payload could be read: ${error.message}`);
      return;
    }
    this.logger.warn(
      `PDF job ${job.id} failed on attempt ${job.attemptsMade}/${job.opts.attempts ?? 1}: ${error.message}`
    );
    if (job.attemptsMade < (job.opts.attempts ?? 1)) return;
    await this.files.updateOne(
      { _id: new Types.ObjectId(job.data.fileId) },
      { $set: { status: "failed", processingError: error.message.slice(0, 500) } }
    );
    this.logger.error(`PDF processing failed for ${job.data.fileId}: ${error.message}`);
  }

  private async readGridFsFile(id: Types.ObjectId) {
    const stream = this.bucket.openDownloadStream(id);
    const parts: Buffer[] = [];
    for await (const part of stream) {
      parts.push(Buffer.isBuffer(part) ? part : Buffer.from(part));
    }
    return Buffer.concat(parts);
  }
}
