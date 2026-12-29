import { Injectable } from '@nestjs/common';
import { CompraStatus, Prisma } from '@prisma/client';
import { BaseRepositoryPrisma } from '../../../common/classes';
import type { PaginationParams } from '../../../common/types';
import { getPaginationParamsToRepository, validarValorMaximo } from '../../../common/utils';
import { Compra } from '../models';
import type { CreateCompraDto, UpdateCompraDto } from '../dto';

export interface GetComprasFilter {
  status?: CompraStatus;
  fornecedorId?: string;
}

const INCLUDE_ITENS = { itens: true } as const;

function calcularTotal(itens: CreateCompraDto['itens']): number {
  const total = itens.reduce((sum, item) => sum + item.quantidade * item.custoUnit, 0);
  validarValorMaximo(total);
  return total;
}

@Injectable()
export class CompraRepository extends BaseRepositoryPrisma(Compra, 'compra') {
  async create(input: CreateCompraDto): Promise<Compra> {
    const total = calcularTotal(input.itens);
    const data = await this.delegate.create({
      data: {
        fornecedorId: input.fornecedorId ?? null,
        formaPagamento: input.formaPagamento ?? null,
        vencimento: input.vencimento ? new Date(input.vencimento) : null,
        total,
        itens: {
          create: input.itens.map(item => ({
            produtoId: item.produtoId,
            quantidade: item.quantidade,
            custoUnit: item.custoUnit,
            subtotalLinha: item.quantidade * item.custoUnit,
          })),
        },
      },
      include: INCLUDE_ITENS,
    });
    return this.format(data);
  }

  /** Edita um pedido. Devolve null se a compra já não estiver em pedido. */
  async update(id: string, input: UpdateCompraDto): Promise<Compra | null> {
    const data: Prisma.CompraUncheckedUpdateInput = {};
    if (input.fornecedorId !== undefined) data.fornecedorId = input.fornecedorId;
    if (input.formaPagamento !== undefined) data.formaPagamento = input.formaPagamento;
    if (input.vencimento !== undefined) data.vencimento = new Date(input.vencimento);

    if (input.itens !== undefined) {
      const total = calcularTotal(input.itens);
      data.total = total;
      data.itens = {
        deleteMany: {},
        create: input.itens.map(item => ({
          produtoId: item.produtoId,
          quantidade: item.quantidade,
          custoUnit: item.custoUnit,
          subtotalLinha: item.quantidade * item.custoUnit,
        })),
      };
    }

    const result = await this.prismaService.$transaction(async tx => {
      // Trava a linha: a compra não pode ser recebida nem cancelada no meio da edição.
      await tx.$queryRaw`SELECT id FROM compra WHERE id = ${id}::uuid FOR UPDATE`;
      const current = await tx.compra.findUnique({ where: { id }, select: { status: true } });
      if (current?.status !== CompraStatus.pedido) return null;
      return tx.compra.update({ where: { id }, data, include: INCLUDE_ITENS });
    });
    return this.format(result);
  }

  async getById(id: string): Promise<Compra | null> {
    const data = await this.delegate.findUnique({
      where: { id },
      include: INCLUDE_ITENS,
    });
    return this.format(data);
  }

  async getMany(filter: GetComprasFilter, pagination: PaginationParams): Promise<Compra[]> {
    const where: Prisma.CompraWhereInput = {};
    if (filter.status) where.status = filter.status;
    if (filter.fornecedorId) where.fornecedorId = filter.fornecedorId;
    const data = await this.delegate.findMany({
      where,
      include: INCLUDE_ITENS,
      orderBy: { numero: 'desc' },
      ...getPaginationParamsToRepository(pagination),
    });
    return this.formatMany(data);
  }

  /** Cancela um pedido. Devolve null se o status já tiver mudado. */
  async cancelar(id: string): Promise<Compra | null> {
    // O status vai no WHERE para checar e gravar numa operação só (receber e cancelar ao mesmo tempo).
    const { count } = await this.delegate.updateMany({
      where: { id, status: CompraStatus.pedido },
      data: { status: CompraStatus.cancelada },
    });
    return count ? this.getById(id) : null;
  }

  format(obj: any): Compra {
    if (!obj) return obj;
    return {
      ...obj,
      total: Number(obj.total),
      itens: (obj.itens ?? []).map((item: any) => ({
        ...item,
        custoUnit: Number(item.custoUnit),
        subtotalLinha: Number(item.subtotalLinha),
      })),
    } as Compra;
  }
}
