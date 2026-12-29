import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { SESSAO_SEGUNDOS, getAuthConfig } from '../../config/auth';
import { AuthController } from './controllers';
import { AuthGuard } from './guards';
import { AuthService } from './services';

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: getAuthConfig().jwtSecret,
        signOptions: { algorithm: 'HS256', expiresIn: SESSAO_SEGUNDOS },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, { provide: APP_GUARD, useClass: AuthGuard }],
})
export class AuthModule {}
