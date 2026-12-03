export const roles = ['STUDENT', 'PROFESSOR', 'ADMIN'] as const;

export type Role = (typeof roles)[number];

/**
 * Usuário autenticado a partir do JWT emitido pelo api-core.
 * O payload não inclui `institutionId` — esse campo só volta no corpo
 * do login, então não faz parte do que o game-service consegue ler.
 */
export interface AuthUser {
  userId: string;
  email: string;
  name: string;
  role: Role;
  userPreferences: Record<string, unknown>;
}
