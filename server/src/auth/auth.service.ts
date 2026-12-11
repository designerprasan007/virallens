import {
  ConflictException,
  Injectable,
  UnauthorizedException
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectModel } from "@nestjs/mongoose";
import { JwtService } from "@nestjs/jwt";
import { compare, hash } from "bcryptjs";
import { Model } from "mongoose";
import { LoginDto } from "./dto/login.dto";
import { SignupDto } from "./dto/signup.dto";
import { User, UserDocument } from "./schemas/user.schema";

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService
  ) {}

  async signup(input: SignupDto) {
    const email = input.email.trim().toLowerCase();
    const existing = await this.users.exists({ email });
    if (existing) throw new ConflictException("An account with this email already exists.");

    let user: UserDocument;
    try {
      user = await this.users.create({
        name: input.name.trim(),
        email,
        passwordHash: await hash(input.password, 12)
      });
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === 11000
      ) {
        throw new ConflictException("An account with this email already exists.");
      }
      throw error;
    }
    return this.session(user);
  }

  async login(input: LoginDto) {
    const user = await this.users
      .findOne({ email: input.email.trim().toLowerCase() })
      .select("+passwordHash");
    if (!user || !(await compare(input.password, user.passwordHash))) {
      throw new UnauthorizedException("Email or password is incorrect.");
    }
    return this.session(user);
  }

  async getProfile(userId: string) {
    const user = await this.users.findById(userId).select("name email").lean();
    if (!user) throw new UnauthorizedException("This account is no longer available.");
    return { id: String(user._id), name: user.name, email: user.email };
  }

  private async session(user: UserDocument) {
    const profile = {
      id: String(user._id),
      name: user.name,
      email: user.email
    };
    const accessToken = await this.jwtService.signAsync({
      sub: profile.id,
      email: profile.email,
      name: profile.name
    });
    return { user: profile, accessToken };
  }

  getCookieOptions() {
    return {
      httpOnly: true,
      secure: this.config.get<boolean>("COOKIE_SECURE", false),
      sameSite: "lax" as const,
      path: "/",
      maxAge: 7 * 24 * 60 * 60 * 1000
    };
  }
}
