import { VALOR_MAXIMO } from '../constants';
import { BusinessRuleError } from '../errors';

/** Para valores calculados (quantidade × preço), que a validação dos DTOs não alcança. */
export function validarValorMaximo(valor: number): void {
  if (valor > VALOR_MAXIMO) {
    throw new BusinessRuleError('O total passa do valor máximo permitido.', {
      valor,
      maximo: VALOR_MAXIMO,
    });
  }
}
