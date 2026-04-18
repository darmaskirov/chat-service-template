import type { PaginatedResult } from "@yzay-network/common/lib";

import type { CursorPage } from "#shared/contracts/CursorPage.js";

export function toCursorPage<T extends { id: string }>(
  data: T[],
  limit: number
): CursorPage<T> {
  const hasMore = data.length > limit;
  const pageItems = hasMore ? data.slice(0, limit) : data;

  return {
    items: pageItems,
    nextCursor: hasMore ? pageItems[pageItems.length - 1]?.id ?? null : null
  };
}

export function toPaginatedCursorPage<T extends { id: string }>(
  page: CursorPage<T>
): PaginatedResult<T> {
  return {
    data: page.items,
    pagination: {
      total: page.items.length,
      page: 1,
      limit: page.items.length,
      pages: page.nextCursor ? 2 : 1,
      hasNextPage: Boolean(page.nextCursor),
      hasPrevPage: false
    }
  };
}
