import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { AuthenticatedRequest, AuthenticatedUser } from "./authenticated-request";

type JwtPayload = {
  sub?: string;
  email?: string;
  name?: string;
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const cookieToken = request.cookies?.session_token;
    const header = request.headers.authorization;
    const bearerToken = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
    const token = cookieToken || bearerToken;
    if (!token) throw new UnauthorizedException("Please sign in to continue.");

    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(token);
      if (!payload.sub || !payload.email || !payload.name) {
        throw new UnauthorizedException("Invalid session.");
      }
      request.user = {
        id: payload.sub,
        email: payload.email,
        name: payload.name
      } satisfies AuthenticatedUser;
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new UnauthorizedException("Your session has expired. Please sign in again.");
    }
  }
}
