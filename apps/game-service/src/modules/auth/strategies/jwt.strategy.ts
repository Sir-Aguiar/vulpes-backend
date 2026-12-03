import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { z } from 'zod';
import { EnvService } from '../../../config/env.service';
import { AuthUser, roles } from '../../../common/types/auth-user.type';

/**
 * Mesmo formato assinado pelo `AuthService` do api-core.
 * `userPreferences` entra no token no login e pode ficar defasado; aqui
 * ele só é lido, sem ser reescrito a partir de outro banco.
 */
const jwtPayloadSchema = z.object({
  userId: z.string().min(1),
  email: z.string().min(1),
  name: z.string().min(1),
  role: z.enum(roles),
  userPreferences: z.unknown().optional(),
});

/**
 * Valida o JWT emitido pelo api-core.
 *
 * O api-core rematerializa o usuário no Postgres a cada request. O
 * game-service não tem essa tabela: a assinatura com o `JWT_SECRET`
 * compartilhado e o formato do payload é o que torna o token válido.
 * O objeto retornado vai para `req.user` e é o que `@CurrentUser()` devolve.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(envService: EnvService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: envService.get('JWT_SECRET'),
    });
  }

  validate(payload: unknown): AuthUser {
    const parsed = jwtPayloadSchema.safeParse(payload);

    if (!parsed.success) {
      throw new UnauthorizedException('Token inválido');
    }

    return {
      userId: parsed.data.userId,
      email: parsed.data.email,
      name: parsed.data.name,
      role: parsed.data.role,
      userPreferences: readPreferences(parsed.data.userPreferences),
    };
  }
}

function readPreferences(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}
