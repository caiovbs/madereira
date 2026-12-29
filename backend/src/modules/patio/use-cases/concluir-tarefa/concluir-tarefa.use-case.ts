import { Injectable } from '@nestjs/common';
import { TarefaStatus, TarefaTipo, TipoEntrega } from '@prisma/client';
import { IUseCase } from '../../../../common/types';
import { BusinessRuleError, ObjectNotFoundError } from '../../../../common/errors';
import { PrismaService } from '../../../../prisma/prisma.service';
import { TarefaPatioRepository } from '../../repositories';
import { TarefaPatio } from '../../models';

@Injectable()
export class ConcluirTarefaUseCase implements IUseCase<string, TarefaPatio> {
  constructor(
    private readonly repo: TarefaPatioRepository,
    private readonly prismaService: PrismaService,
  ) {}

  async execute(id: string): Promise<TarefaPatio> {
    const tarefa = await this.repo.getById(id);
    if (!tarefa) throw new ObjectNotFoundError({ objectType: 'TarefaPatio', field: 'id' });
    if (tarefa.status === TarefaStatus.concluida) {
      throw new BusinessRuleError('Tarefa já está concluída.');
    }

    // Trava do pátio (RF-P5) na retirada: como ela não tem Entrega para travar, quem espera o
    // preparo é a separação, último passo antes de o cliente levar.
    if (tarefa.tipo === TarefaTipo.separar) {
      const pendentes = await this.prismaService.tarefaPatio.count({
        where: {
          vendaId: tarefa.vendaId,
          venda: { tipoEntrega: TipoEntrega.retirada },
          tipo: TarefaTipo.preparar,
          status: TarefaStatus.pendente,
        },
      });
      if (pendentes > 0) {
        throw new BusinessRuleError(
          `Existem ${pendentes} preparo(s) pendente(s). Conclua-os antes de separar para retirada.`,
          { tarefasPendentes: pendentes },
        );
      }
    }
    return this.repo.concluir(id);
  }
}
