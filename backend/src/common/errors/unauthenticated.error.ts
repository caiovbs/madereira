import { HttpStatus } from '@nestjs/common';
import { DomainError } from './domain.error';

/**
 * Login recusado ou sessão ausente, inválida ou expirada.
 */
export class UnauthenticatedError extends DomainError<'unauthenticated'> {
  constructor(message = 'Entre para continuar.') {
    super({ code: 'unauthenticated', message, status: HttpStatus.UNAUTHORIZED });
  }
}
