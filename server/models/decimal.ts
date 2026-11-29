// Postgres devuelve DECIMAL como texto; estos getters lo pasan a número.
export const asNumber = (value: unknown) => (value === null || value === undefined ? null : Number(value));
