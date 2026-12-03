import { Module } from '@nestjs/common';
import { APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ZodValidationPipe } from 'nestjs-zod';
import { MessagingModule } from '../../../libs/messaging/src';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { ConfigModule } from './config/config.module';
import { EnvService } from './config/env.service';
import { GameServiceController } from './game-service.controller';
import { GameServiceService } from './game-service.service';
import { FirestoreModule } from './infra/firestore/firestore.module';
import { AuthModule } from './modules/auth/auth.module';
import { UserModule } from './modules/user/user.module';

@Module({
  imports: [
    ConfigModule,
    FirestoreModule,
    AuthModule,
    UserModule,
    MessagingModule.registerAsync({
      imports: [ConfigModule],
      inject: [EnvService],
      useFactory: (env: EnvService) => ({
        url: env.get('RABBITMQ_URL'),
        consumers: ['ping'],
      }),
    }),
  ],
  controllers: [GameServiceController],
  providers: [
    GameServiceService,
    {
      provide: APP_PIPE,
      useClass: ZodValidationPipe,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class GameServiceModule {}
