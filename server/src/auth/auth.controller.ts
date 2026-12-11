import {
  Body,
  Controller,
  Get,
  Post,
  Res,
  UseGuards
} from "@nestjs/common";
import { Response } from "express";
import { CurrentUser } from "../common/current-user.decorator";
import { AuthenticatedUser } from "../common/authenticated-request";
import { JwtAuthGuard } from "../common/jwt-auth.guard";
import { AuthService } from "./auth.service";
import { LoginDto } from "./dto/login.dto";
import { SignupDto } from "./dto/signup.dto";

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("signup")
  async signup(
    @Body() input: SignupDto,
    @Res({ passthrough: true }) response: Response
  ) {
    const session = await this.authService.signup(input);
    response.cookie("session_token", session.accessToken, this.authService.getCookieOptions());
    return session;
  }

  @Post("login")
  async login(
    @Body() input: LoginDto,
    @Res({ passthrough: true }) response: Response
  ) {
    const session = await this.authService.login(input);
    response.cookie("session_token", session.accessToken, this.authService.getCookieOptions());
    return session;
  }

  @Post("logout")
  logout(@Res({ passthrough: true }) response: Response) {
    const { maxAge: _maxAge, ...cookieOptions } = this.authService.getCookieOptions();
    response.clearCookie("session_token", cookieOptions);
    return { ok: true };
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  async me(@CurrentUser() user: AuthenticatedUser) {
    return { user: await this.authService.getProfile(user.id) };
  }
}
