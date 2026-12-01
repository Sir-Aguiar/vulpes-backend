import { Injectable, Logger } from '@nestjs/common';
import { collection, onSnapshot } from 'firebase/firestore';
import { dbOf } from '../../../infra/firestore/db';
import { FirestoreService } from '../../../infra/firestore/firestore.service';
import { parseBonusRule } from './bonus-rule.mapper';
import {
  BonusRuleChange,
  BonusRuleListener,
  BonusRuleRepository,
} from './bonus-rule.repository';

const BONUS_RULES_COLLECTION = 'bonusRules';

@Injectable()
export class FirestoreBonusRuleRepository extends BonusRuleRepository {
  private readonly logger = new Logger(FirestoreBonusRuleRepository.name);

  constructor(private readonly firestore: FirestoreService) {
    super();
  }

  subscribe(listener: BonusRuleListener): () => void {
    const db = dbOf(this.firestore);

    return onSnapshot(
      collection(db, BONUS_RULES_COLLECTION),
      (snapshot) => {
        const changes: BonusRuleChange[] = [];

        for (const change of snapshot.docChanges()) {
          if (change.type === 'removed') {
            changes.push({ type: 'removed', ruleId: change.doc.id });
            continue;
          }

          const rule = parseBonusRule(change.doc.id, change.doc.data() ?? {});

          if (!rule) {
            this.logger.warn(
              `Documento de regra inválido ignorado: ${change.doc.id}`,
            );
            changes.push({ type: 'removed', ruleId: change.doc.id });
            continue;
          }

          changes.push({ type: change.type, rule });
        }

        listener.next({ changes });
      },
      (error) => listener.error(error),
    );
  }
}
