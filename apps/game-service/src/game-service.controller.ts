import { Controller, Get } from '@nestjs/common';
import { Public } from './common/decorators/public.decorator';
import { GameServiceService } from './game-service.service';

@Controller()
export class GameServiceController {
  constructor(private readonly gameServiceService: GameServiceService) {}

  @Public()
  @Get()
  getHello(): string {
    return this.gameServiceService.getHello();
  }
}
