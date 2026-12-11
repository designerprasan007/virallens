import {
  BadRequestException,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { ConfigService } from "@nestjs/config";
import { InjectConnection, InjectModel } from "@nestjs/mongoose";
import { Queue } from "bullmq";
import { GridFSBucket } from "mongodb";
import { Connection, HydratedDocument, Model, Types } from "mongoose";
import { Readable } from "node:stream";
import { finished } from "node:stream/promises";
import { PDF_QUEUE } from "./pdf-processing.processor";
import { StoredFile } from "./schemas/file.schema";
import { PdfChunk } from "./schemas/pdf-chunk.schema";

type UploadedPdf = Express.Multer.File;

@Injectable()
export class FilesService {
  private readonly bucket: GridFSBucket;

  constructor(
    @InjectModel(StoredFile.name) private readonly files: Model<StoredFile>,
    @InjectModel(PdfChunk.name) private readonly chunks: Model<PdfChunk>,
    @InjectConnection() connection: Connection,
    @InjectQueue(PDF_QUEUE) private readonly processingQueue: Queue,
    private readonly config: ConfigService
  ) {
    const database = connection.db;
    if (!database) throw new Error("MongoDB connection is not initialized.");
    this.bucket = new GridFSBucket(database, { bucketName: "uploads" });
  }

  async upload(userId: string, file: UploadedPdf) {
    if (!file) throw new BadRequestException("Choose a PDF file to upload.");
    if (file.size > this.config.get<number>("MAX_UPLOAD_BYTES", 20 * 1024 * 1024)) {
      throw new BadRequestException("This PDF is larger than the upload limit.");
    }
    if (file.mimetype !== "application/pdf" || !file.originalname.toLowerCase().endsWith(".pdf")) {
      throw new BadRequestException("Only PDF files are supported.");
    }
    if (!file.buffer.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
      throw new BadRequestException("This file is not a valid PDF.");
    }

    const gridFsUpload = this.bucket.openUploadStream(file.originalname, {
      metadata: { userId: new Types.ObjectId(userId) }
    });
    Readable.from(file.buffer).pipe(gridFsUpload);
    await finished(gridFsUpload);

    let storedFile: HydratedDocument<StoredFile> | undefined;
    try {
      storedFile = await this.files.create({
        userId: new Types.ObjectId(userId),
        name: file.originalname,
        mimeType: "application/pdf",
        size: file.size,
        gridFsId: gridFsUpload.id,
        status: "queued"
      });
      await this.processingQueue.add(
        "index-pdf",
        {
          fileId: String(storedFile._id),
          gridFsId: String(gridFsUpload.id),
          userId,
          fileName: file.originalname
        },
        {
          jobId: String(storedFile._id),
          attempts: 3,
          backoff: { type: "exponential", delay: 5000 },
          removeOnComplete: 100,
          removeOnFail: 100
        }
      );
    } catch (error) {
      if (storedFile) await this.files.deleteOne({ _id: storedFile._id });
      await this.bucket.delete(gridFsUpload.id);
      throw error;
    }
    return this.toFileResponse(storedFile);
  }

  async list(userId: string) {
    const files = await this.files
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ createdAt: -1 })
      .limit(100)
      .exec();
    const pendingFiles = files.filter(
      (file) => file.status === "queued" || file.status === "processing"
    );
    const pendingJobs = pendingFiles.length
      ? await this.processingQueue.getJobs(
          ["active", "waiting", "delayed", "paused", "waiting-children"],
          0,
          999
        )
      : [];
    const jobsByFileId = new Map(
      pendingJobs.map((job) => [String(job.data.fileId), job] as const)
    );
    return Promise.all(files.map((file) => this.withQueueStatus(file, jobsByFileId)));
  }

  async remove(userId: string, fileId: string) {
    if (!Types.ObjectId.isValid(fileId)) throw new NotFoundException("File not found.");
    const file = await this.files.findOneAndDelete({
      _id: new Types.ObjectId(fileId),
      userId: new Types.ObjectId(userId)
    });
    if (!file) throw new NotFoundException("File not found.");
    await Promise.all([
      this.chunks.deleteMany({ fileId: file._id }),
      this.bucket.delete(file.gridFsId)
    ]);
    return { ok: true };
  }

  private toFileResponse(file: {
    _id: Types.ObjectId;
    name: string;
    mimeType: string;
    size: number;
    status: string;
    createdAt?: Date;
    processingError?: string;
  }) {
    return {
      id: String(file._id),
      name: file.name,
      size: file.size,
      type: file.mimeType,
      status: file.status,
      createdAt: file.createdAt?.toISOString(),
      ...(file.processingError ? { error: file.processingError } : {})
    };
  }

  private async withQueueStatus(
    file: HydratedDocument<StoredFile>,
    jobsByFileId: Map<string, Awaited<ReturnType<Queue["getJob"]>>>
  ) {
    if (file.status !== "queued" && file.status !== "processing") {
      return this.toFileResponse(file);
    }

    const jobId = String(file._id);
    const job = (await this.processingQueue.getJob(jobId)) ?? jobsByFileId.get(jobId);
    if (!job) return this.toFileResponse(file);

    const state = await job.getState();
    if (state === "active" && file.status !== "processing") {
      file.status = "processing";
      await file.save();
    } else if (
      (state === "waiting" || state === "delayed" || state === "waiting-children") &&
      file.status !== "queued"
    ) {
      file.status = "queued";
      await file.save();
    } else if (state === "failed") {
      file.status = "failed";
      file.processingError = job.failedReason?.slice(0, 500) || "PDF processing failed.";
      await file.save();
    } else if (state === "completed") {
      file.status = "ready";
      file.processingError = undefined;
      await file.save();
    }

    return this.toFileResponse(file);
  }
}
