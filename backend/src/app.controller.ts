import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from './common/decorators';

@Controller()
@ApiTags('Saúde')
export class AppController {
  /** Usada pelo healthcheck do container. Só diz que a API responde; não consulta o banco. */
  @Get('health')
  @Public()
  health() {
    return 'ok';
  }
}
