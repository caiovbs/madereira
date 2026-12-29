import { BusinessRuleError } from '../../../common/errors';
import { validarValorMaximo } from '../../../common/utils';

/** Subtotal + frete − desconto (RF-V7), em centavos inteiros para não acumular erro de float. */
export function calcularTotal(subtotal: number, frete: number, desconto: number): number {
  const total = Math.round((subtotal + frete - desconto) * 100) / 100;
  if (total < 0) {
    throw new BusinessRuleError('Desconto não pode ser maior que subtotal + frete.', {
      subtotal,
      frete,
      desconto,
    });
  }
  validarValorMaximo(subtotal);
  validarValorMaximo(total);
  return total;
}
