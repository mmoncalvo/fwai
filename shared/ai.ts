// Estado de los modelos de Gemini que ve el admin: cuál está configurado, cuál respondió de verdad
// y cuántas llamadas lleva cada uno en el día de cupo (Gemini no expone el cupo restante por API).

export interface GeminiModelUsage {
  model: string;
  /** Llamadas que respondieron bien en el día de cupo actual. */
  ok: number;
  /** Respuestas 429 (cupo por minuto o por día agotado). */
  rateLimited: number;
  /** Otros errores: saturado (503), sin respuesta a tiempo, modelo inexistente, etc. */
  errors: number;
  lastOkAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
  /** Hasta cuándo se saltea el modelo después de un error (null si está disponible). */
  pausedUntil: string | null;
  /** true si agotó el cupo del día (se saltea hasta que se renueve). */
  dailyQuotaExhausted: boolean;
}

export interface GeminiUsage {
  /** El modelo elegido en GEMINI_MODEL. */
  configured: string;
  /** El último modelo que respondió bien (null si todavía no respondió ninguno). */
  active: string | null;
  /** La cadena en el orden en que se prueba: el configurado primero y después los de reserva. */
  models: GeminiModelUsage[];
  /** Comienzo del día de cupo actual (medianoche en la hora del Pacífico). */
  periodStart: string;
  /** Cuándo se renueva el cupo gratuito (próxima medianoche en la hora del Pacífico). */
  resetsAt: string;
}
