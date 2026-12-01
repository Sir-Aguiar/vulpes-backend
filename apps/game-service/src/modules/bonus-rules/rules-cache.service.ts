import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { GameEvent, IBonusRule } from './models/bonus-rule.model';
import {
  BonusRuleRepository,
  BonusRuleSnapshot,
} from './repositories/bonus-rule.repository';

const RETRY_DELAY_MS = 1000;

export class RulesCacheNotReadyError extends Error {
  constructor() {
    super('Cache de regras ainda não recebeu o primeiro snapshot');
    this.name = RulesCacheNotReadyError.name;
  }
}

@Injectable()
export class RulesCacheService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RulesCacheService.name);
  private readonly rules = new Map<string, IBonusRule>();
  private unsubscribe?: () => void;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private closed = false;
  private ready = false;
  private resolveReady?: () => void;
  private rejectReady?: (error: Error) => void;
  private readyPromise?: Promise<void>;

  constructor(private readonly repository: BonusRuleRepository) {}

  async onModuleInit(): Promise<void> {
    this.readyPromise = new Promise<void>((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });
    this.listen();
    await this.readyPromise;
  }

  onModuleDestroy(): void {
    this.closed = true;
    this.stopListening();

    if (!this.ready) {
      this.rejectReady?.(
        new Error('Cache de regras encerrado antes do primeiro snapshot'),
      );
    }
  }

  /** Cópia das regras ativas aplicáveis ao evento, para o cálculo não misturar versões. */
  getByEvent(event: GameEvent): IBonusRule[] {
    if (!this.ready) {
      throw new RulesCacheNotReadyError();
    }

    return [...this.rules.values()]
      .filter((rule) => rule.appliesTo.includes(event))
      .map((rule) => structuredClone(rule));
  }

  private listen(): void {
    if (this.closed) {
      return;
    }

    this.unsubscribe?.();
    this.unsubscribe = this.repository.subscribe({
      next: (snapshot) => this.apply(snapshot),
      error: (error) => this.handleError(error),
    });
  }

  private apply(snapshot: BonusRuleSnapshot): void {
    for (const change of snapshot.changes) {
      if (change.type === 'removed' || !change.rule.active) {
        const ruleId =
          change.type === 'removed' ? change.ruleId : change.rule.ruleId;
        this.rules.delete(ruleId);
        continue;
      }

      this.rules.set(change.rule.ruleId, structuredClone(change.rule));
    }

    if (!this.ready) {
      this.ready = true;
      this.resolveReady?.();
    }
  }

  private handleError(error: unknown): void {
    if (this.closed) {
      return;
    }

    this.logger.error(
      'Listener de regras falhou. Mantendo a última versão em memória e tentando assinar novamente.',
      error instanceof Error ? error.stack : String(error),
    );
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.listen(), RETRY_DELAY_MS);
  }

  private stopListening(): void {
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }
}
