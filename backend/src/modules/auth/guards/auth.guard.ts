import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { FastifyRequest } from 'fastify';
import { ROTA_PUBLICA } from '../../../common/decorators';
import { UnauthenticatedError } from '../../../common/errors';

/** Guard global: toda rota exige `Authorization: Bearer <token>`, exceto as marcadas com @Public(). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const publica = this.reflector.getAllAndOverride<boolean>(ROTA_PUBLICA, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (publica) return true;

    const { authorization } = context.switchToHttp().getRequest<FastifyRequest>().headers;
    const token = /^Bearer (\S+)$/i.exec(authorization ?? '')?.[1];
    if (!token) throw new UnauthenticatedError();
    try {
      await this.jwtService.verifyAsync(token);
    } catch {
      throw new UnauthenticatedError('Sessão inválida ou expirada. Entre novamente.');
    }
    return true;
  }
}
