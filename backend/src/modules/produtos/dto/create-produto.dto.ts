import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EstadoMadeira } from '@prisma/client';
import { IsEnum, IsInt, IsNumber, IsOptional, IsPositive, IsUUID, Max, Min } from 'class-validator';
import { MEDIDA_MAXIMA, QUANTIDADE_MAXIMA, VALOR_MAXIMO } from '../../../common/constants';

export class CreateProdutoDto {
  @ApiProperty()
  @IsUUID()
  tipoId: string;

  @ApiProperty({ enum: EstadoMadeira, enumName: 'EstadoMadeira' })
  @IsEnum(EstadoMadeira)
  estado: EstadoMadeira;

  @ApiProperty()
  @IsNumber()
  @IsPositive()
  @Max(MEDIDA_MAXIMA)
  espessuraCm: number;

  @ApiProperty()
  @IsNumber()
  @IsPositive()
  @Max(MEDIDA_MAXIMA)
  larguraCm: number;

  @ApiProperty()
  @IsNumber()
  @IsPositive()
  @Max(MEDIDA_MAXIMA)
  comprimentoEstoqueM: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(VALOR_MAXIMO)
  custo?: number;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  @Max(VALOR_MAXIMO)
  preco: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(QUANTIDADE_MAXIMA)
  estoqueMinimo?: number;
}
