import { Injectable } from '@nestjs/common';
import { type Channel } from 'amqplib';
import { RabbitmqConnection } from './connection/rabbitmq.connection';
import { Publisher } from './transport/publisher';

export const USER_REGISTERED_EXCHANGE = 'vulpes.user';
export const USER_REGISTERED_ROUTING_KEY = 'user.registered';
export const USER_REGISTERED_QUEUE = 'game-service.user-registered';

export type UserRegisteredMessage = {
  type: 'user.registered';
  userId: string;
};

export async function assertUserRegisteredTopology(
  channel: Channel,
): Promise<void> {
  await channel.assertExchange(USER_REGISTERED_EXCHANGE, 'direct', {
    durable: true,
  });
  await channel.assertQueue(USER_REGISTERED_QUEUE, { durable: true });
  await channel.bindQueue(
    USER_REGISTERED_QUEUE,
    USER_REGISTERED_EXCHANGE,
    USER_REGISTERED_ROUTING_KEY,
  );
}

@Injectable()
export class UserRegisteredPublisher {
  constructor(
    private readonly connection: RabbitmqConnection,
    private readonly publisher: Publisher,
  ) {}

  async publish(userId: string): Promise<void> {
    const channel = await this.connection.getChannel();
    await assertUserRegisteredTopology(channel);

    const payload: UserRegisteredMessage = {
      type: 'user.registered',
      userId,
    };

    await this.publisher.publish(
      USER_REGISTERED_EXCHANGE,
      USER_REGISTERED_ROUTING_KEY,
      payload,
    );
  }
}
