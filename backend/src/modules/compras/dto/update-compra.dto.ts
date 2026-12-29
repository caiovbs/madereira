import { ApiPropertyOptional } from '@nestjs/swagger';
import { FormaPagamento } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { QUANTIDADE_MAXIMA, VALOR_MAXIMO } from '../../../common/constants';

export class UpdateItemCompraDto {
  @ApiPropertyOptional()
  @IsUUID()
  produtoId: string;

  @ApiPropertyOptional()
  @IsInt()
  @Min(1)
  @Max(QUANTIDADE_MAXIMA)
  quantidade: number;

  @ApiPropertyOptional()
  @IsNumber()
  @IsPositive()
  @Max(VALOR_MAXIMO)
  custoUnit: number;
}

export class UpdateCompraDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  fornecedorId?: string | null;

  @ApiPropertyOptional({ type: [UpdateItemCompraDto], description: 'Substitui todos os itens.' })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => UpdateItemCompraDto)
  itens?: UpdateItemCompraDto[];

  @ApiPropertyOptional({ enum: FormaPagamento, enumName: 'FormaPagamento' })
  @IsOptional()
  @IsEnum(FormaPagamento)
  formaPagamento?: FormaPagamento;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  vencimento?: string;
}
