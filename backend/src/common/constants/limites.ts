/** Máximo de peças por linha de venda ou compra; bem abaixo do Int do Postgres (2.147.483.647). */
export const QUANTIDADE_MAXIMA = 1_000_000;

/** Maior valor em dinheiro que cabe nas colunas Decimal(12,2). */
export const VALOR_MAXIMO = 9_999_999_999.99;

/** Maior medida (cm ou m) que cabe nas colunas Decimal(6,2). */
export const MEDIDA_MAXIMA = 9_999.99;
