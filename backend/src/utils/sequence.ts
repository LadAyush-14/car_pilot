import { Prisma } from '@prisma/client';
import { prisma } from '../config/db';

export type SequencePrefix = 'VCH' | 'INV' | 'RF';

/**
 * Generates an atomic sequential counter (e.g. VCH-2026-001) using
 * PostgreSQL row-level locking (SELECT ... FOR UPDATE) on `sequences`.
 */
export async function nextSequenceNumber(
  prefix: SequencePrefix,
  tx?: Prisma.TransactionClient
): Promise<string> {
  const year = new Date().getFullYear();

  const runWithTx = async (client: Prisma.TransactionClient): Promise<string> => {
    // Ensure row exists first (safe under concurrency)
    await client.$executeRaw`
      INSERT INTO sequences (id, prefix, year, last_value, created_at, updated_at)
      VALUES (gen_random_uuid()::text, ${prefix}, ${year}, 0, NOW(), NOW())
      ON CONFLICT (prefix, year) DO NOTHING
    `;

    // Acquire row-level lock
    const locked = await client.$queryRaw<Array<{ id: string; last_value: number }>>`
      SELECT id, last_value
      FROM sequences
      WHERE prefix = ${prefix} AND year = ${year}
      FOR UPDATE
    `;

    const nextVal = (locked[0]?.last_value ?? 0) + 1;

    await client.$executeRaw`
      UPDATE sequences
      SET last_value = ${nextVal}, updated_at = NOW()
      WHERE prefix = ${prefix} AND year = ${year}
    `;

    const padded = String(nextVal).padStart(3, '0');
    return `${prefix}-${year}-${padded}`;
  };

  if (tx) {
    return runWithTx(tx);
  }

  return prisma.$transaction((newTx) => runWithTx(newTx));
}
