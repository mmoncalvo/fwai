// Tipos que viajan entre el servidor y la web.
export type ApiResponse<T> = { success: true; data: T } | { success: false; error: string; details?: unknown };

export interface Me {
  user: { id: string; name: string; email: string };
}
