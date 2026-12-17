export interface AuthTokenPayload {
  readonly userId: string;
  readonly username: string;
  readonly isGuest: boolean;
}

export interface PasswordHasherPort {
  hash(password: string): Promise<string>;
  verify(password: string, storedHash: string): Promise<boolean>;
}

export interface TokenServicePort {
  signAccessToken(payload: AuthTokenPayload): string;
  verifyAccessToken(token: string): AuthTokenPayload;
}
