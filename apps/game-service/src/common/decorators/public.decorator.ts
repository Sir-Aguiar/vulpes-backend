import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Marca um handler (ou controller inteiro) como público, dispensando o
 * `JwtAuthGuard` global. O default do serviço é exigir o JWT do usuário.
 */
export const Public = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_PUBLIC_KEY, true);
