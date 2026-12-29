import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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

export class CreateItemCompraDto {
  @ApiProperty()
  @IsUUID()
  produtoId: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(QUANTIDADE_MAXIMA)
  quantidade: number;

  @ApiProperty()
  @IsNumber()
  @IsPositive()
  @Max(VALOR_MAXIMO)
  custoUnit: number;
}

export class CreateCompraDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  fornecedorId?: string;

  @ApiProperty({ type: [CreateItemCompraDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateItemCompraDto)
  itens: CreateItemCompraDto[];

  @ApiPropertyOptional({ enum: FormaPagamento, enumName: 'FormaPagamento' })
  @IsOptional()
  @IsEnum(FormaPagamento)
  formaPagamento?: FormaPagamento;

  @ApiPropertyOptional({
    description: 'ISO date (YYYY-MM-DD). Obrigatório se formaPagamento=prazo.',
  })
  @IsOptional()
  @IsDateString()
  vencimento?: string;
}
