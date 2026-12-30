import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UnauthenticatedError } from '../../../common/errors';
import { SESSAO_SEGUNDOS, getAuthConfig } from '../../../config/auth';
import { LoginDto } from '../dto';
import { conferirSenha } from './senha';

export interface Sessao {
  token: string;
  expiraEmSegundos: number;
}

@Injectable()
export class AuthService {
  private readonly config = getAuthConfig();

  constructor(private readonly jwtService: JwtService) {}

  async login({ usuario, senha }: LoginDto): Promise<Sessao> {
    // A senha é conferida mesmo com o usuário errado: assim o tempo de resposta não revela qual falhou.
    const senhaCorreta = await conferirSenha(senha, this.config.senhaHash);
    if (!senhaCorreta || usuario !== this.config.usuario) {
      throw new UnauthenticatedError('Usuário ou senha incorretos.');
    }
    return {
      token: await this.jwtService.signAsync({ sub: usuario }),
      expiraEmSegundos: SESSAO_SEGUNDOS,
    };
  }
}
