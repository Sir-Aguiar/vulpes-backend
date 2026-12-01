import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role, User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import {
  parseStoredUserPreferences,
  UserPreferences,
} from '../user/dto/user-preferences.dto';
import { UserRegisteredPublisher } from '../../../../../libs/messaging/src';
import { UserRepository } from '../user/repositories/user.repository';
import { LoginDto } from './dto/login.dto';
import { SignupDto } from './dto/signup.dto';
import { JwtPayload } from './strategies/jwt.strategy';

const PASSWORD_HASH_ROUNDS = 10;

export interface AuthResponse {
  access_token: string;
  user: {
    userId: string;
    email: string;
    name: string;
    role: Role;
    institutionId: number | null;
    userPreferences: UserPreferences;
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly jwtService: JwtService,
    private readonly userRegisteredPublisher: UserRegisteredPublisher,
  ) {}

  /**
   * Cria um novo usuário e já retorna um JWT válido (login implícito
   * após cadastro). A role é forçada a `STUDENT` — não importa o que
   * o cliente enviou. Promoção a `PROFESSOR` passa obrigatoriamente
   * pelo fluxo de `ProfessorPermission`.
   */
  async signup(data: SignupDto): Promise<AuthResponse> {
    const existingUser = await this.userRepository.findByEmail(data.email);
    if (existingUser) {
      throw new ConflictException('Email já está em uso');
    }

    const hashedPassword = await bcrypt.hash(
      data.password,
      PASSWORD_HASH_ROUNDS,
    );

    const user = await this.userRepository.create({
      ...data,
      password: hashedPassword,
      role: Role.STUDENT,
    });

    await this.userRegisteredPublisher.publish(user.userId);

    return this.buildAuthResponse(user);
  }

  /**
   * Faz o login de um usuário e retorna um JWT válido.
   * Se o usuário não existir, retorna um erro 404.
   * Se a senha estiver incorreta, retorna um erro 401.
   * Se a conta estiver desativada, retorna um erro 403.
   */
  async login(data: LoginDto): Promise<AuthResponse> {
    const user = await this.userRepository.findByEmail(data.email);

    if (!user) {
      throw new NotFoundException('Usuário não encontrado');
    }

    const isPasswordValid = await bcrypt.compare(data.password, user.password);

    if (!isPasswordValid) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    if (user.desativado) {
      throw new ForbiddenException('Conta desativada');
    }

    return this.buildAuthResponse(user);
  }

  private buildAuthResponse(user: User): AuthResponse {
    const userPreferences = parseStoredUserPreferences(user.userPreferences);

    const payload: JwtPayload = {
      userId: user.userId,
      email: user.email,
      name: user.name,
      role: user.role,
      userPreferences,
    };

    return {
      access_token: this.jwtService.sign(payload),
      user: {
        userId: user.userId,
        email: user.email,
        name: user.name,
        role: user.role,
        institutionId: user.institutionId,
        userPreferences,
      },
    };
  }
}
