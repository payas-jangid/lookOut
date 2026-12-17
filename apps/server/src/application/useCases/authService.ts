import { ConflictError, NotFoundError, UnauthorizedError, ValidationError } from '../errors.js';
import type { SafeUser, UserRecord } from '../models.js';
import type {
  PasswordHasherPort,
  TokenServicePort,
  UserRepositoryPort,
} from '../ports/index.js';

export interface AuthResponse {
  readonly accessToken: string;
  readonly user: SafeUser;
}

function toSafeUser(user: UserRecord): SafeUser {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    isGuest: user.isGuest,
    createdAt: user.createdAt,
  };
}

export class AuthService {
  constructor(
    private readonly users: UserRepositoryPort,
    private readonly hasher: PasswordHasherPort,
    private readonly tokens: TokenServicePort,
    private readonly idGenerator: () => string,
  ) {}

  async register(input: {
    readonly email: string;
    readonly username: string;
    readonly password: string;
  }): Promise<AuthResponse> {
    const email = input.email.trim().toLowerCase();
    const username = input.username.trim();
    if (input.password.length < 8) {
      throw new ValidationError('Password must be at least 8 characters');
    }

    const [byEmail, byUsername] = await Promise.all([
      this.users.findByEmail(email),
      this.users.findByUsername(username),
    ]);
    if (byEmail) throw new ConflictError('Email is already registered');
    if (byUsername) throw new ConflictError('Username is already taken');

    const passwordHash = await this.hasher.hash(input.password);
    const user = await this.users.create({
      email,
      username,
      passwordHash,
      isGuest: false,
    });

    const accessToken = this.tokens.signAccessToken({
      userId: user.id,
      username: user.username,
      isGuest: false,
    });

    return { accessToken, user: toSafeUser(user) };
  }

  async login(input: { readonly email: string; readonly password: string }): Promise<AuthResponse> {
    const email = input.email.trim().toLowerCase();
    const user = await this.users.findByEmail(email);
    if (!user || user.isGuest) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const valid = await this.hasher.verify(input.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const accessToken = this.tokens.signAccessToken({
      userId: user.id,
      username: user.username,
      isGuest: false,
    });

    return { accessToken, user: toSafeUser(user) };
  }

  async createGuestSession(): Promise<AuthResponse> {
    const suffix = this.idGenerator().replace(/-/g, '').slice(0, 10);
    const guestName = `guest_${suffix}`;
    const user = await this.users.create({
      email: `${guestName}@guest.lookout.local`,
      username: guestName,
      passwordHash: await this.hasher.hash(this.idGenerator()),
      isGuest: true,
    });

    const accessToken = this.tokens.signAccessToken({
      userId: user.id,
      username: user.username,
      isGuest: true,
    });

    return { accessToken, user: toSafeUser(user) };
  }

  async getCurrentUser(userId: string): Promise<SafeUser> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }
    return toSafeUser(user);
  }
}
