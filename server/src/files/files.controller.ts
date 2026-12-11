import {
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import { CurrentUser } from "../common/current-user.decorator";
import { AuthenticatedUser } from "../common/authenticated-request";
import { JwtAuthGuard } from "../common/jwt-auth.guard";
import { FilesService } from "./files.service";

@Controller("files")
@UseGuards(JwtAuthGuard)
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @Post("upload")
  @UseInterceptors(
    FileInterceptor("file", {
      storage: memoryStorage(),
      limits: { fileSize: 20 * 1024 * 1024, files: 1 }
    })
  )
  async upload(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File
  ) {
    return { file: await this.filesService.upload(user.id, file) };
  }

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser) {
    return { files: await this.filesService.list(user.id) };
  }

  @Delete(":id")
  async remove(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    return this.filesService.remove(user.id, id);
  }
}
