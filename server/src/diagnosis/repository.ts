import type pg from "pg";
import type { DiagnosisResult, Language } from "./schema.js";

export interface DiagnosisRecord {
  id: string;
  createdAt: string;
  cropHint: string | null;
  language: Language;
  model: string;
  result: DiagnosisResult;
}

export interface NewDiagnosis {
  userId: string;
  cropHint: string | null;
  language: Language;
  model: string;
  result: DiagnosisResult;
  image: Buffer;
  thumbnail: Buffer;
}

export interface DiagnosisRepository {
  create(input: NewDiagnosis): Promise<DiagnosisRecord>;
  list(userId: string, limit: number): Promise<DiagnosisRecord[]>;
  get(userId: string, id: string): Promise<DiagnosisRecord | null>;
  getImage(userId: string, id: string, size: "full" | "thumb"): Promise<Buffer | null>;
  remove(userId: string, id: string): Promise<boolean>;
  countSince(userId: string, since: Date): Promise<number>;
}

const COLUMNS = `id::text, created_at, crop_hint, language, model, result`;

function toRecord(row: Record<string, unknown>): DiagnosisRecord {
  return {
    id: row.id as string,
    createdAt: (row.created_at as Date).toISOString(),
    cropHint: row.crop_hint as string | null,
    language: row.language as Language,
    model: row.model as string,
    result: row.result as DiagnosisResult,
  };
}

/** Every query is scoped to the signed-in user, so nobody can read another farmer's scans. */
export function createDiagnosisRepository(pool: pg.Pool): DiagnosisRepository {
  return {
    async create(input) {
      const { rows } = await pool.query(
        `INSERT INTO diagnoses (user_id, crop_hint, language, model, result, image, thumbnail)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING ${COLUMNS}`,
        [input.userId, input.cropHint, input.language, input.model, input.result, input.image, input.thumbnail],
      );
      return toRecord(rows[0]);
    },

    async list(userId, limit) {
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM diagnoses WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
        [userId, limit],
      );
      return rows.map(toRecord);
    },

    async get(userId, id) {
      const { rows } = await pool.query(`SELECT ${COLUMNS} FROM diagnoses WHERE user_id = $1 AND id = $2`, [
        userId,
        id,
      ]);
      return rows[0] ? toRecord(rows[0]) : null;
    },

    async getImage(userId, id, size) {
      const column = size === "thumb" ? "thumbnail" : "image";
      const { rows } = await pool.query<{ data: Buffer }>(
        `SELECT ${column} AS data FROM diagnoses WHERE user_id = $1 AND id = $2`,
        [userId, id],
      );
      return rows[0]?.data ?? null;
    },

    async remove(userId, id) {
      const { rowCount } = await pool.query(`DELETE FROM diagnoses WHERE user_id = $1 AND id = $2`, [userId, id]);
      return (rowCount ?? 0) > 0;
    },

    async countSince(userId, since) {
      const { rows } = await pool.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM diagnoses WHERE user_id = $1 AND created_at >= $2`,
        [userId, since],
      );
      return rows[0]?.n ?? 0;
    },
  };
}
