import { Injectable } from '@nestjs/common';
import {
  FormaPagamento,
  ItemVenda,
  LancOrigem,
  LancSentido,
  LancSituacao,
  MovimentoOrigem,
  MovimentoSentido,
  Prisma,
  StatusPagamentoVenda,
  TarefaTipo,
  TipoEntrega,
  VendaStatus,
} from '@prisma/client';
import { IUseCase } from '../../../../common/types';
import { BusinessRuleError, ObjectNotFoundError } from '../../../../common/errors';
import { PrismaService } from '../../../../prisma/prisma.service';
import { VendaRepository } from '../../repositories';
import { Venda } from '../../models';
import { FecharVendaDto } from '../../dto';
import { calcularTotal } from '../../utils';

interface FecharVendaInput {
  id: string;
  data: FecharVendaDto;
}

@Injectable()
export class FecharVendaUseCase implements IUseCase<FecharVendaInput, Venda> {
  constructor(
    private readonly vendaRepository: VendaRepository,
    private readonly prismaService: PrismaService,
  ) {}

  async execute({ id, data }: FecharVendaInput): Promise<Venda> {
    const existente = await this.vendaRepository.getById(id);
    if (!existente) throw new ObjectNotFoundError({ objectType: 'Venda', field: 'id' });
    if (data.formaPagamento === FormaPagamento.prazo && !data.vencimento) {
      throw new BusinessRuleError('Vencimento é obrigatório quando forma de pagamento é prazo.');
    }

    const situacao =
      data.formaPagamento === FormaPagamento.prazo ? LancSituacao.previsto : LancSituacao.realizado;
    const statusPagamento =
      situacao === LancSituacao.realizado
        ? StatusPagamentoVenda.pago
        : StatusPagamentoVenda.a_receber;
    const agora = new Date();

    await this.prismaService.$transaction(async tx => {
      // 1. Fecha a venda antes de tudo, com o status atual no WHERE: de várias requisições
      // simultâneas só uma encontra o orçamento; as outras esperam a trava e recebem 422.
      const { count } = await tx.venda.updateMany({
        where: { id, status: VendaStatus.orcamento },
        data: {
          status: VendaStatus.fechada,
          dataVenda: agora,
          formaPagamento: data.formaPagamento,
          statusPagamento,
        },
      });
      if (count === 0) throw new BusinessRuleError('Venda já foi fechada ou cancelada.');

      // Lida depois da trava, para valer a última edição do orçamento.
      const venda = await tx.venda.findUniqueOrThrow({ where: { id }, include: { itens: true } });
      if (venda.itens.length === 0) {
        throw new BusinessRuleError('Venda sem itens não pode ser fechada.');
      }
      // Recusa orçamentos gravados antes de o desconto ser validado.
      calcularTotal(Number(venda.subtotal), Number(venda.frete), Number(venda.desconto));

      // 2. Baixa de estoque
      await this.baixarEstoque(tx, venda.itens);
      await tx.movimentoEstoque.createMany({
        data: venda.itens.map(item => ({
          produtoId: item.produtoId,
          sentido: MovimentoSentido.baixa,
          quantidade: item.quantidade,
          origemTipo: MovimentoOrigem.venda,
          origemId: venda.id,
        })),
      });

      // 3. Tarefa separar (sempre, uma por venda)
      await tx.tarefaPatio.create({
        data: { vendaId: venda.id, tipo: TarefaTipo.separar },
      });

      // 4. Tarefas preparar (por item que precisa de corte ou aparelho)
      for (const item of venda.itens) {
        if (item.cortarParaM != null || item.aparelhar) {
          await tx.tarefaPatio.create({
            data: { vendaId: venda.id, itemVendaId: item.id, tipo: TarefaTipo.preparar },
          });
        }
      }

      // 5. Entrega (retirada não tem: o cliente busca depois da separação no pátio)
      if (venda.tipoEntrega === TipoEntrega.entrega) {
        await tx.entrega.create({ data: { vendaId: venda.id } });
      }

      // 6. Lançamento financeiro
      await tx.lancamentoFinanceiro.create({
        data: {
          sentido: LancSentido.entrada,
          situacao,
          origemTipo: LancOrigem.venda,
          vendaId: venda.id,
          descricao: `Venda #${venda.numero}`,
          valor: venda.total,
          vencimento: data.vencimento ? new Date(data.vencimento) : null,
          dataRealizado: situacao === LancSituacao.realizado ? agora : null,
        },
      });
    });

    return this.vendaRepository.getById(id) as Promise<Venda>;
  }

  /** Baixa a soma de cada produto, mesmo que ele apareça em várias linhas; recusa se faltar. */
  private async baixarEstoque(tx: Prisma.TransactionClient, itens: ItemVenda[]): Promise<void> {
    const porProduto = new Map<string, number>();
    for (const item of itens) {
      porProduto.set(item.produtoId, (porProduto.get(item.produtoId) ?? 0) + item.quantidade);
    }

    // Ordem fixa: duas vendas com os mesmos produtos em ordem trocada não travam uma à outra.
    for (const produtoId of [...porProduto.keys()].sort()) {
      const solicitado = porProduto.get(produtoId)!;
      // O saldo vai no WHERE: o banco checa e baixa numa operação só, sem janela para outra venda.
      const { count } = await tx.produto.updateMany({
        where: { id: produtoId, qtdAtual: { gte: solicitado } },
        data: { qtdAtual: { decrement: solicitado } },
      });
      if (count === 0) {
        const produto = await tx.produto.findUnique({ where: { id: produtoId } });
        throw new BusinessRuleError(
          `Estoque insuficiente para o produto ${produto?.nome ?? produtoId}.`,
          { produtoId, disponivel: produto?.qtdAtual ?? 0, solicitado },
        );
      }
    }
  }
}
