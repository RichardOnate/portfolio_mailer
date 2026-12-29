import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'crypto';
import { IncomingHttpHeaders } from 'http';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly secretKey: string;

  constructor(config: ConfigService) {
    const secretKey = config.get<string>('API_KEY');
    if (
      typeof secretKey !== 'string' ||
      secretKey.length === 0 ||
      /\s/.test(secretKey)
    ) {
      throw new Error('API_KEY must be configured as a non-empty token.');
    }

    this.secretKey = secretKey;
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<{ headers: IncomingHttpHeaders }>();
    const authorization = request.headers.authorization;
    const match =
      typeof authorization === 'string'
        ? /^Bearer ([^\s]+)$/i.exec(authorization)
        : null;

    if (!match || !this.matchesSecretKey(match[1])) {
      throw new UnauthorizedException('Invalid or missing API key.');
    }

    return true;
  }

  private matchesSecretKey(token: string): boolean {
    const provided = Buffer.from(token, 'utf8');
    const expected = Buffer.from(this.secretKey, 'utf8');
    return (
      provided.length === expected.length && timingSafeEqual(provided, expected)
    );
  }
}
