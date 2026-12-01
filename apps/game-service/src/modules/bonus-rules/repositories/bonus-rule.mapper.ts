import { z } from 'zod';
import {
  appliesToSchema,
  assertFactsMatchEvents,
  conditionsSchema,
  percentBonusSchema,
  ruleIdSchema,
} from '../dto/bonus-rule.schema';
import { IBonusRule } from '../models/bonus-rule.model';

const storedBonusRuleSchema = z
  .object({
    ruleId: ruleIdSchema,
    active: z.boolean(),
    appliesTo: appliesToSchema,
    conditions: conditionsSchema,
    bonus: percentBonusSchema,
    createdAt: z.date(),
    updatedAt: z.date(),
  })
  .superRefine(assertFactsMatchEvents);

function toDate(value: unknown): Date | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value;
  }

  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof value.toDate === 'function'
  ) {
    const date = (value as { toDate: () => unknown }).toDate();

    if (date instanceof Date && !Number.isNaN(date.getTime())) {
      return date;
    }
  }

  return null;
}

/** Converte o documento do Firestore para o domínio. Retorna `null` quando o formato é inválido. */
export function parseBonusRule(
  ruleId: string,
  data: Record<string, unknown>,
): IBonusRule | null {
  const parsed = storedBonusRuleSchema.safeParse({
    ...data,
    ruleId,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  });

  return parsed.success ? parsed.data : null;
}
