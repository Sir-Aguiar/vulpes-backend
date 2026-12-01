import { Test, TestingModule } from '@nestjs/testing';
import { IBonusRule } from './models/bonus-rule.model';
import {
  BonusRuleListener,
  BonusRuleRepository,
  BonusRuleSnapshot,
} from './repositories/bonus-rule.repository';
import {
  RulesCacheNotReadyError,
  RulesCacheService,
} from './rules-cache.service';

class FakeBonusRuleRepository extends BonusRuleRepository {
  listener?: BonusRuleListener;
  subscribeCount = 0;
  readonly unsubscribe = jest.fn();

  subscribe(listener: BonusRuleListener): () => void {
    this.listener = listener;
    this.subscribeCount += 1;
    return this.unsubscribe;
  }

  emit(snapshot: BonusRuleSnapshot): void {
    this.listener?.next(snapshot);
  }

  fail(error: unknown): void {
    this.listener?.error(error);
  }
}

const createdAt = new Date('2026-01-01T00:00:00.000Z');
const updatedAt = new Date('2026-01-02T00:00:00.000Z');

function rule(overrides: Partial<IBonusRule> = {}): IBonusRule {
  return {
    ruleId: 'first_try',
    active: true,
    appliesTo: ['SUBMISSION_CORRECT'],
    conditions: [{ fact: 'firstTry', op: '==', value: true }],
    bonus: { type: 'PERCENT', value: 10 },
    createdAt,
    updatedAt,
    ...overrides,
  };
}

describe('RulesCacheService', () => {
  let service: RulesCacheService;
  let repository: FakeBonusRuleRepository;

  beforeEach(async () => {
    repository = new FakeBonusRuleRepository();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RulesCacheService,
        { provide: BonusRuleRepository, useValue: repository },
      ],
    }).compile();

    service = module.get(RulesCacheService);
  });

  afterEach(() => {
    service.onModuleDestroy();
  });

  async function start(snapshot: BonusRuleSnapshot): Promise<void> {
    const pending = service.onModuleInit();
    repository.emit(snapshot);
    await pending;
  }

  it('não atende leituras antes do primeiro snapshot', () => {
    expect(() => service.getByEvent('SUBMISSION_CORRECT')).toThrow(
      RulesCacheNotReadyError,
    );
  });

  it('carrega as regras ativas do primeiro snapshot e filtra pelo evento', async () => {
    const firstTry = rule();
    const onTime = rule({
      ruleId: 'on_time',
      appliesTo: ['LIST_SUBMITTED'],
      conditions: [{ fact: 'onTime', op: '==', value: true }],
    });
    const inactive = rule({ ruleId: 'disabled', active: false });

    await start({
      changes: [
        { type: 'added', rule: firstTry },
        { type: 'added', rule: onTime },
        { type: 'added', rule: inactive },
      ],
    });

    expect(service.getByEvent('SUBMISSION_CORRECT')).toEqual([firstTry]);
    expect(service.getByEvent('LIST_SUBMITTED')).toEqual([onTime]);
  });

  it('devolve uma cópia, sem refletir alterações posteriores na regra', async () => {
    const firstTry = rule();
    await start({ changes: [{ type: 'added', rule: firstTry }] });

    const [read] = service.getByEvent('SUBMISSION_CORRECT');
    read.bonus.value = 99;
    firstTry.bonus.value = 80;

    expect(service.getByEvent('SUBMISSION_CORRECT')[0].bonus.value).toBe(10);
  });

  it('atualiza a regra em memória quando ela é modificada', async () => {
    await start({ changes: [{ type: 'added', rule: rule() }] });

    repository.emit({
      changes: [
        {
          type: 'modified',
          rule: rule({ bonus: { type: 'PERCENT', value: 25 } }),
        },
      ],
    });

    expect(service.getByEvent('SUBMISSION_CORRECT')[0].bonus.value).toBe(25);
  });

  it('remove a regra quando o documento é excluído', async () => {
    await start({ changes: [{ type: 'added', rule: rule() }] });

    repository.emit({ changes: [{ type: 'removed', ruleId: 'first_try' }] });

    expect(service.getByEvent('SUBMISSION_CORRECT')).toEqual([]);
  });

  it('remove a regra quando ela é desativada', async () => {
    await start({ changes: [{ type: 'added', rule: rule() }] });

    repository.emit({
      changes: [{ type: 'modified', rule: rule({ active: false }) }],
    });

    expect(service.getByEvent('SUBMISSION_CORRECT')).toEqual([]);
  });

  it('mantém a última versão e assina de novo quando o listener falha', async () => {
    jest.useFakeTimers();

    try {
      await start({ changes: [{ type: 'added', rule: rule() }] });

      repository.fail(new Error('offline'));

      expect(repository.unsubscribe).toHaveBeenCalledTimes(1);
      expect(service.getByEvent('SUBMISSION_CORRECT')).toEqual([rule()]);
      expect(repository.subscribeCount).toBe(1);

      jest.advanceTimersByTime(1000);

      expect(repository.subscribeCount).toBe(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
