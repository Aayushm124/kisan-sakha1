import type pg from "pg";

export type Role = "farmer" | "consumer";

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  location: string | null;
  role: Role;
  createdAt: string;
}

export interface UserWithSecrets extends User {
  passwordHash: string;
  failedLogins: number;
  lockedUntil: Date | null;
}

export type RefreshResult =
  | { status: "ok"; userId: string; familyId: string }
  | { status: "invalid" }
  /** A token that was already replaced was presented again: likely stolen. */
  | { status: "reused"; userId: string };

export interface AuthRepository {
  createUser(input: Omit<User, "id" | "createdAt"> & { passwordHash: string }): Promise<User | null>;
  findByEmail(email: string): Promise<UserWithSecrets | null>;
  findById(id: string): Promise<User | null>;
  recordFailedLogin(userId: string, lockAfter: number, lockMinutes: number): Promise<void>;
  clearFailedLogins(userId: string): Promise<void>;
  setPassword(userId: string, passwordHash: string): Promise<void>;

  createSession(input: { userId: string; familyId: string; tokenHash: string; userAgent?: string; expiresAt: Date }): Promise<void>;
  /** Marks the token replaced (single use) and reports who it belonged to. */
  consumeRefreshToken(tokenHash: string): Promise<RefreshResult>;
  revokeFamily(familyId: string): Promise<void>;
  revokeAllSessions(userId: string): Promise<void>;
  revokeByTokenHash(tokenHash: string): Promise<void>;

  createPasswordReset(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<void>;
  countRecentResets(userId: string, since: Date): Promise<number>;
  /** Marks a valid, unused, unexpired reset as used and returns its user, or null. */
  consumePasswordReset(tokenHash: string): Promise<string | null>;
}

/** How long a just-rotated refresh token still counts (parallel tabs), like Supabase's reuse interval. */
export const REUSE_GRACE_SECONDS = 30;

const USER_COLUMNS = "id::text, email, full_name, phone, location, role, created_at";

function toUser(row: Record<string, unknown>): User {
  return {
    id: row.id as string,
    email: row.email as string,
    fullName: row.full_name as string,
    phone: row.phone as string | null,
    location: row.location as string | null,
    role: row.role as Role,
    createdAt: (row.created_at as Date).toISOString(),
  };
}

export function createAuthRepository(pool: pg.Pool): AuthRepository {
  return {
    async createUser(input) {
      const { rows } = await pool.query(
        `INSERT INTO users (email, password_hash, full_name, phone, location, role)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT DO NOTHING
         RETURNING ${USER_COLUMNS}`,
        [input.email, input.passwordHash, input.fullName, input.phone, input.location, input.role],
      );
      return rows[0] ? toUser(rows[0]) : null;
    },

    async findByEmail(email) {
      const { rows } = await pool.query(
        `SELECT ${USER_COLUMNS}, password_hash, failed_logins, locked_until FROM users WHERE lower(email) = lower($1)`,
        [email],
      );
      const row = rows[0];
      return row
        ? { ...toUser(row), passwordHash: row.password_hash, failedLogins: row.failed_logins, lockedUntil: row.locked_until }
        : null;
    },

    async findById(id) {
      const { rows } = await pool.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
      return rows[0] ? toUser(rows[0]) : null;
    },

    async recordFailedLogin(userId, lockAfter, lockMinutes) {
      await pool.query(
        `UPDATE users
            SET failed_logins = failed_logins + 1,
                locked_until = CASE WHEN failed_logins + 1 >= $2 THEN now() + make_interval(mins => $3) END
          WHERE id = $1`,
        [userId, lockAfter, lockMinutes],
      );
    },

    async clearFailedLogins(userId) {
      await pool.query("UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = $1", [userId]);
    },

    async setPassword(userId, passwordHash) {
      await pool.query(
        "UPDATE users SET password_hash = $2, failed_logins = 0, locked_until = NULL, updated_at = now() WHERE id = $1",
        [userId, passwordHash],
      );
    },

    async createSession({ userId, familyId, tokenHash, userAgent, expiresAt }) {
      await pool.query(
        `INSERT INTO sessions (user_id, family_id, token_hash, user_agent, expires_at) VALUES ($1, $2, $3, $4, $5)`,
        [userId, familyId, tokenHash, userAgent?.slice(0, 300) ?? null, expiresAt],
      );
      // Keep the table small: drop this user's long-dead sessions.
      await pool.query(
        "DELETE FROM sessions WHERE user_id = $1 AND expires_at < now() - interval '7 days'",
        [userId],
      );
    },

    async consumeRefreshToken(tokenHash) {
      // Atomic: only one request can win a given token.
      const { rows } = await pool.query(
        `UPDATE sessions SET replaced_at = now()
          WHERE token_hash = $1 AND replaced_at IS NULL AND revoked_at IS NULL AND expires_at > now()
          RETURNING user_id::text, family_id::text`,
        [tokenHash],
      );
      if (rows[0]) return { status: "ok", userId: rows[0].user_id, familyId: rows[0].family_id };

      const { rows: seen } = await pool.query(
        `SELECT user_id::text, family_id::text, replaced_at, revoked_at,
                replaced_at > now() - make_interval(secs => $2) AS within_grace
           FROM sessions WHERE token_hash = $1`,
        [tokenHash, REUSE_GRACE_SECONDS],
      );
      // Two tabs refreshing at the same moment both send the same cookie. A token
      // replaced only seconds ago is that race, not theft: let it through.
      if (seen[0]?.replaced_at && seen[0].within_grace && !seen[0].revoked_at) {
        return { status: "ok", userId: seen[0].user_id, familyId: seen[0].family_id };
      }
      if (seen[0]?.replaced_at) {
        await this.revokeFamily(seen[0].family_id);
        return { status: "reused", userId: seen[0].user_id };
      }
      return { status: "invalid" };
    },

    async revokeFamily(familyId) {
      await pool.query("UPDATE sessions SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL", [familyId]);
    },

    async revokeAllSessions(userId) {
      await pool.query("UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL", [userId]);
    },

    async revokeByTokenHash(tokenHash) {
      const { rows } = await pool.query("SELECT family_id::text FROM sessions WHERE token_hash = $1", [tokenHash]);
      if (rows[0]) await this.revokeFamily(rows[0].family_id);
    },

    async createPasswordReset({ userId, tokenHash, expiresAt }) {
      await pool.query("INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, $3)", [
        userId,
        tokenHash,
        expiresAt,
      ]);
    },

    async countRecentResets(userId, since) {
      const { rows } = await pool.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM password_resets WHERE user_id = $1 AND created_at >= $2",
        [userId, since],
      );
      return rows[0]?.n ?? 0;
    },

    async consumePasswordReset(tokenHash) {
      const { rows } = await pool.query(
        `UPDATE password_resets SET used_at = now()
          WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
          RETURNING user_id::text`,
        [tokenHash],
      );
      if (!rows[0]) return null;
      // One working link at a time: retire any other outstanding links for this user.
      await pool.query("UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL", [
        rows[0].user_id,
      ]);
      return rows[0].user_id;
    },
  };
}
