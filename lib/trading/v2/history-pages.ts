/** Read every page using the unique, ascending database ID as a cursor.
 * Fail rather than publish a partial history if any page fails.
 */
export const HISTORY_PAGE_SIZE = 200;

export async function collectHistory<T extends { id: string }>(
  read: (after: string | null, limit: number) => Promise<readonly T[]>,
  size = HISTORY_PAGE_SIZE,
): Promise<T[]> {
  const result: T[] = [];
  let after: string | null = null;
  for (;;) {
    const page = await read(after, size);
    if (!page.length) return result;
    for (const row of page) {
      if (after !== null && row.id <= after) throw new Error("Non-increasing history cursor");
      result.push(row);
      after = row.id;
    }
    // Continue even on short pages (the database can enforce a smaller page size).
  }
}
