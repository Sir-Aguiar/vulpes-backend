import { DynamicModule, Module, type InjectionToken } from '@nestjs/common';
import { RabbitmqConnection } from './connection/rabbitmq.connection';
import { PingConsumer } from './ping/ping.consumer';
import { PingPublisher } from './ping/ping.publisher';
import { RABBITMQ_OPTIONS, type RabbitmqOptions } from './rabbitmq.options';
import { Consumer } from './transport/consumer';
import { Publisher } from './transport/publisher';
import { UserRegisteredPublisher } from './user-registered';

const providers = [
  RabbitmqConnection,
  Publisher,
  Consumer,
  PingPublisher,
  PingConsumer,
  UserRegisteredPublisher,
];

@Module({})
export class MessagingModule {
  static register(options: RabbitmqOptions): DynamicModule {
    return {
      global: true,
      module: MessagingModule,
      providers: [
        { provide: RABBITMQ_OPTIONS, useValue: options },
        ...providers,
      ],
      exports: [
        PingPublisher,
        UserRegisteredPublisher,
        Publisher,
        Consumer,
        RabbitmqConnection,
      ],
    };
  }

  static registerAsync(options: {
    imports?: DynamicModule['imports'];
    inject?: InjectionToken[];
    useFactory: (...args: any[]) => RabbitmqOptions | Promise<RabbitmqOptions>;
  }): DynamicModule {
    return {
      global: true,
      module: MessagingModule,
      imports: options.imports,
      providers: [
        {
          provide: RABBITMQ_OPTIONS,
          useFactory: options.useFactory,
          inject: options.inject ?? [],
        },
        ...providers,
      ],
      exports: [
        PingPublisher,
        UserRegisteredPublisher,
        Publisher,
        Consumer,
        RabbitmqConnection,
      ],
    };
  }
}
