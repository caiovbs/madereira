import { Injectable } from '@nestjs/common';
import { Prisma, VendaStatus } from '@prisma/client';
import { BaseRepositoryPrisma } from '../../../common/classes';
import type { PaginationParams } from '../../../common/types';
import { getPaginationParamsToRepository } from '../../../common/utils';
import { Venda } from '../models';
import type { CreateVendaDto, UpdateVendaDto } from '../dto';
import { calcularTotal } from '../utils';

export interface GetVendasFilter {
  status?: VendaStatus;
  clienteId?: string;
}

const INCLUDE_ITENS = { itens: true } as const;

@Injectable()
export class VendaRepository extends BaseRepositoryPrisma(Venda, 'venda') {
  async create(
    input: CreateVendaDto,
    itensComPreco: Array<{
      produtoId: string;
      quantidade: number;
      precoUnit: number;
      cortarParaM?: number;
      aparelhar?: boolean;
      subtotalLinha: number;
    }>,
  ): Promise<Venda> {
    const subtotal = itensComPreco.reduce((s, i) => s + i.subtotalLinha, 0);
    const frete = input.frete ?? 0;
    const desconto = input.desconto ?? 0;
    const total = calcularTotal(subtotal, frete, desconto);

    const data = await this.delegate.create({
      data: {
        clienteId: input.clienteId ?? null,
        obraRef: input.obraRef ?? null,
        tipoEntrega: input.tipoEntrega ?? 'retirada',
        subtotal,
        frete,
        desconto,
        total,
        itens: {
          create: itensComPreco.map(item => ({
            produtoId: item.produtoId,
            quantidade: item.quantidade,
            precoUnit: item.precoUnit,
            cortarParaM: item.cortarParaM ?? null,
            aparelhar: item.aparelhar ?? false,
            subtotalLinha: item.subtotalLinha,
          })),
        },
      },
      include: INCLUDE_ITENS,
    });
    return this.format(data);
  }

  /** Edita um orçamento. Devolve null se a venda já não for mais orçamento. */
  async update(
    id: string,
    input: UpdateVendaDto,
    itensComPreco?: Array<{
      produtoId: string;
      quantidade: number;
      precoUnit: number;
      cortarParaM?: number;
      aparelhar?: boolean;
      subtotalLinha: number;
    }>,
  ): Promise<Venda | null> {
    const data: Prisma.VendaUpdateInput = {};
    if (input.clienteId !== undefined)
      data.cliente = input.clienteId ? { connect: { id: input.clienteId } } : { disconnect: true };
    if (input.obraRef !== undefined) data.obraRef = input.obraRef;
    if (input.tipoEntrega !== undefined) data.tipoEntrega = input.tipoEntrega;

    const result = await this.prismaService.$transaction(async tx => {
      // Trava a linha: a venda não pode ser fechada, cancelada nem editada por outro no meio da edição.
      await tx.$queryRaw`SELECT id FROM venda WHERE id = ${id}::uuid FOR UPDATE`;
      const current = await tx.venda.findUnique({ where: { id } });
      if (current?.status !== VendaStatus.orcamento) return null;

      if (itensComPreco !== undefined) {
        data.subtotal = itensComPreco.reduce((s, i) => s + i.subtotalLinha, 0);
        data.itens = {
          deleteMany: {},
          create: itensComPreco.map(item => ({
            produtoId: item.produtoId,
            quantidade: item.quantidade,
            precoUnit: item.precoUnit,
            cortarParaM: item.cortarParaM ?? null,
            aparelhar: item.aparelhar ?? false,
            subtotalLinha: item.subtotalLinha,
          })),
        };
      }
      // Quem não reenviou itens, frete ou desconto mantém os valores já gravados no orçamento.
      const frete = input.frete ?? Number(current.frete);
      const desconto = input.desconto ?? Number(current.desconto);
      data.frete = frete;
      data.desconto = desconto;
      data.total = calcularTotal(Number(data.subtotal ?? current.subtotal), frete, desconto);

      return tx.venda.update({ where: { id }, data, include: INCLUDE_ITENS });
    });
    return this.format(result);
  }

  async getById(id: string): Promise<Venda | null> {
    const data = await this.delegate.findUnique({
      where: { id },
      include: INCLUDE_ITENS,
    });
    return this.format(data);
  }

  async getMany(filter: GetVendasFilter, pagination: PaginationParams): Promise<Venda[]> {
    const where: Prisma.VendaWhereInput = {};
    if (filter.status) where.status = filter.status;
    if (filter.clienteId) where.clienteId = filter.clienteId;
    const data = await this.delegate.findMany({
      where,
      include: INCLUDE_ITENS,
      orderBy: { numero: 'desc' },
      ...getPaginationParamsToRepository(pagination),
    });
    return this.formatMany(data);
  }

  /** Cancela um orçamento. Devolve null se o status já tiver mudado. */
  async cancelar(id: string): Promise<Venda | null> {
    // O status vai no WHERE para checar e gravar numa operação só (fechar e cancelar ao mesmo tempo).
    const { count } = await this.delegate.updateMany({
      where: { id, status: VendaStatus.orcamento },
      data: { status: VendaStatus.cancelada },
    });
    return count ? this.getById(id) : null;
  }

  format(obj: any): Venda {
    if (!obj) return obj;
    return {
      ...obj,
      subtotal: Number(obj.subtotal),
      frete: Number(obj.frete),
      desconto: Number(obj.desconto),
      total: Number(obj.total),
      itens: (obj.itens ?? []).map((item: any) => ({
        ...item,
        precoUnit: Number(item.precoUnit),
        cortarParaM: item.cortarParaM != null ? Number(item.cortarParaM) : null,
        subtotalLinha: Number(item.subtotalLinha),
      })),
    } as Venda;
  }
}
