import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import { AuthenticatedUser } from "../common/authenticated-request";
import { CurrentUser } from "../common/current-user.decorator";
import { JwtAuthGuard } from "../common/jwt-auth.guard";
import { ChatService } from "./chat.service";
import { SendMessageDto } from "./dto/send-message.dto";

@Controller("chat/messages")
@UseGuards(JwtAuthGuard)
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.chatService.listMessages(user);
  }

  @Post()
  send(@CurrentUser() user: AuthenticatedUser, @Body() input: SendMessageDto) {
    return this.chatService.sendMessage(user, input.content);
  }
}
