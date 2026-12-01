import { IBonusRule } from '../models/bonus-rule.model';

export type BonusRuleChange =
  | { type: 'added' | 'modified'; rule: IBonusRule }
  | { type: 'removed'; ruleId: string };

/** Um snapshot do listener. `changes` pode ser vazio quando a coleção não tem documentos. */
export type BonusRuleSnapshot = {
  changes: BonusRuleChange[];
};

export type BonusRuleListener = {
  next: (snapshot: BonusRuleSnapshot) => void;
  error: (error: unknown) => void;
};

export abstract class BonusRuleRepository {
  abstract subscribe(listener: BonusRuleListener): () => void;
}
