import jwt from 'jsonwebtoken';
import { UnauthorizedError } from '../../application/errors.js';
import type { AuthTokenPayload, TokenServicePort } from '../../application/ports/index.js';

export class JwtTokenService implements TokenServicePort {
  constructor(
    private readonly secret: string,
    private readonly expiresInSeconds = 7 * 24 * 3600,
  ) {}

  signAccessToken(payload: AuthTokenPayload): string {
    return jwt.sign(payload, this.secret, {
      expiresIn: this.expiresInSeconds,
    });
  }

  verifyAccessToken(token: string): AuthTokenPayload {
    try {
      const decoded = jwt.verify(token, this.secret);
      if (
        typeof decoded !== 'object' ||
        decoded === null ||
        typeof decoded.userId !== 'string' ||
        typeof decoded.username !== 'string' ||
        typeof decoded.isGuest !== 'boolean'
      ) {
        throw new UnauthorizedError('Invalid token payload');
      }
      return {
        userId: decoded.userId,
        username: decoded.username,
        isGuest: decoded.isGuest,
      };
    } catch (err) {
      if (err instanceof UnauthorizedError) throw err;
      throw new UnauthorizedError('Invalid or expired token');
    }
  }
}
