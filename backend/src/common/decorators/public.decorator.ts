import { SetMetadata } from '@nestjs/common';

export const ROTA_PUBLICA = 'rotaPublica';

/** Dispensa o login. Sem ele, toda rota exige um token válido. */
export const Public = () => SetMetadata(ROTA_PUBLICA, true);
