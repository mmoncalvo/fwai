// Tipos que viajan entre el servidor y la web.
export type ApiResponse<T> = { success: true; data: T } | { success: false; error: string; details?: unknown };

export interface Me {
  user: { id: string; name: string; email: string };
}

/** Una página de un listado largo. `nextCursor` es null cuando no hay más. */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
  total: number;
}

export const PAGE_SIZE = 24;
export const MAX_PAGE_SIZE = 100;
