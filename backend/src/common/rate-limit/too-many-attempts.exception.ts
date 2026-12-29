import { HttpException, HttpStatus } from '@nestjs/common';

export class TooManyAttemptsException extends HttpException {
  constructor(waitMs: number) {
    const minutes = Math.ceil(waitMs / 60_000);
    const unit = minutes === 1 ? 'minuto' : 'minutos';
    super(
      {
        code: 'TOO_MANY_ATTEMPTS',
        message: `Muitas tentativas. Aguarde ${minutes} ${unit} e tente novamente.`,
        retryAfterSeconds: Math.ceil(waitMs / 1000),
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
