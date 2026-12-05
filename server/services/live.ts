// Conecta los modelos con los eventos en vivo: cada alta, cambio o baja de una fuente o un canal se
// publica sola, venga de donde venga (rutas del admin, sincronización, procesamiento con la IA).
import { Channel, Source } from '../models/index.js';
import type { LiveChange, LiveStats } from '../../shared/events.js';
import { debounce, liveEvents } from './events.js';
import { syncActivity } from './sync.js';

export async function liveStats(): Promise<LiveStats> {
  const [pendingSources, sources] = await Promise.all([Source.count({ where: { status: 'pending' } }), Source.count()]);
  return { pendingSources, sources };
}

export async function liveSnapshot() {
  return { activity: syncActivity(), ...(await liveStats()) };
}

// Los contadores se recalculan una vez por ráfaga de cambios y solo si alguien está escuchando.
const publishStats = debounce(async () => {
  if (!liveEvents.listenerCount) return;
  try {
    liveEvents.publish('stats.changed', await liveStats());
  } catch (err) {
    console.warn('[live]', (err as Error).message);
  }
}, 500);

const sourceChanged = (change: LiveChange) => (s: Source) => {
  liveEvents.publish('source.changed', { id: s.id, change, status: s.status, error: s.error ?? null });
  publishStats();
};
const channelChanged = (change: LiveChange) => (c: Channel) => {
  liveEvents.publish('channel.changed', { id: c.id, change });
  publishStats();
};

let wired = false;

/** Engancha los modelos al bus (una sola vez por proceso). Ojo: los `Model.update/destroy({ where })` en masa no avisan. */
export function wireLiveEvents() {
  if (wired) return;
  wired = true;
  Source.addHook('afterCreate', sourceChanged('created'));
  Source.addHook('afterUpdate', sourceChanged('updated'));
  Source.addHook('afterDestroy', sourceChanged('deleted'));
  Channel.addHook('afterCreate', channelChanged('created'));
  Channel.addHook('afterUpdate', channelChanged('updated'));
  Channel.addHook('afterDestroy', channelChanged('deleted'));
}
