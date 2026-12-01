import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { type Channel, type ConsumeMessage } from 'amqplib';
import {
  Consumer,
  RabbitmqConnection,
  USER_REGISTERED_QUEUE,
  assertUserRegisteredTopology,
  type UserRegisteredMessage,
} from '../../../../../libs/messaging/src';
import { ApplicationError } from '../../common/errors/application.error';
import { UserService } from './user.service';

@Injectable()
export class UserRegisteredConsumer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(UserRegisteredConsumer.name);
  private retry: NodeJS.Timeout | null = null;

  constructor(
    private readonly connection: RabbitmqConnection,
    private readonly consumer: Consumer,
    private readonly userService: UserService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.listen();
  }

  onModuleDestroy(): void {
    if (this.retry) {
      clearTimeout(this.retry);
    }
  }

  private async listen(): Promise<void> {
    try {
      const channel = await this.connection.getChannel();
      await assertUserRegisteredTopology(channel);
      await this.consumer.consume(
        USER_REGISTERED_QUEUE,
        (message, openChannel) => {
          void this.handle(openChannel, message);
        },
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'falha ao consumir';
      this.logger.error(`${message} Nova tentativa em 5s.`);
      this.retry = setTimeout(() => {
        void this.listen();
      }, 5000);
      this.retry.unref();
    }
  }

  private async handle(
    channel: Channel,
    message: ConsumeMessage,
  ): Promise<void> {
    let userId: string;
    try {
      const body = JSON.parse(
        message.content.toString(),
      ) as Partial<UserRegisteredMessage>;
      if (body.type !== 'user.registered' || !body.userId) {
        this.logger.warn('Mensagem ignorada na fila de cadastro de usuário');
        channel.ack(message);
        return;
      }
      userId = body.userId;
    } catch {
      this.logger.warn('Payload inválido na fila de cadastro de usuário');
      channel.ack(message);
      return;
    }

    try {
      await this.userService.create(userId);
      channel.ack(message);
    } catch (error) {
      if (error instanceof ApplicationError && error.status === 409) {
        channel.ack(message);
        return;
      }
      const detail =
        error instanceof Error ? error.message : 'falha ao criar documento';
      this.logger.error(
        `Falha ao criar documento do usuário ${userId}: ${detail}`,
      );
      channel.nack(message, false, true);
    }
  }
}
