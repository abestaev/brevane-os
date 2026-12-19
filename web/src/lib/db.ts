import { neon } from "@neondatabase/serverless";

const client = neon(process.env.DATABASE_URL!);

/** Parameterised query over Neon's HTTP driver (port 443). */
export async function q<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await client.query(text, params)) as T[];
}
