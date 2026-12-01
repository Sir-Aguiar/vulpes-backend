import { Module } from '@nestjs/common';
import { FirestoreBonusRuleRepository } from './repositories/firestore-bonus-rule.repository';
import { BonusRuleRepository } from './repositories/bonus-rule.repository';
import { RulesCacheService } from './rules-cache.service';

@Module({
  providers: [
    RulesCacheService,
    {
      provide: BonusRuleRepository,
      useClass: FirestoreBonusRuleRepository,
    },
  ],
  exports: [RulesCacheService],
})
export class BonusRulesModule {}
