import { SetMetadata } from '@nestjs/common';
import { Role } from '../types/auth-user.type';

export const ROLES_KEY = 'roles';

/**
 * Restringe o handler às roles informadas. Avaliado pelo `RolesGuard`
 * global, com a role lida do JWT.
 */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
