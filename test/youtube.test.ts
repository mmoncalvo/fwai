import { describe, expect, it } from 'vitest';
import { parseSortChips, parseVideoGrid } from '../server/services/scrape/youtube.js';

const video = (id: string, title: string) => ({ richItemRenderer: { content: { videoRenderer: { videoId: id, title: { runs: [{ text: title }] } } } } });
const lockup = (id: string, title: string) => ({
  richItemRenderer: { content: { lockupViewModel: { contentId: id, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO', metadata: { lockupMetadataViewModel: { title: { content: title } } } } } },
});
const more = (token: string) => ({ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token, request: 'CONTINUATION_REQUEST_TYPE_BROWSE' } } } });

describe('lista de videos de YouTube', () => {
  it('lee los videos de la pestaña y el token de la página siguiente', () => {
    const tab = {
      richGridRenderer: {
        header: { feedFilterChipBarRenderer: { contents: [{ chipCloudChipRenderer: { navigationEndpoint: { continuationCommand: { token: 'CHIP' } } } }] } },
        contents: [video('aaaaaaaaaaa', 'Rolex Daytona'), lockup('bbbbbbbbbbb', 'Patek Nautilus'), video('aaaaaaaaaaa', 'repetido'), more('NEXT')],
      },
    };
    const { videos, continuation } = parseVideoGrid(tab);
    expect(videos.map((v) => [v.videoId, v.title])).toEqual([
      ['aaaaaaaaaaa', 'Rolex Daytona'],
      ['bbbbbbbbbbb', 'Patek Nautilus'],
    ]);
    expect(continuation).toBe('NEXT');
  });

  it('lee las páginas siguientes y detecta la última', () => {
    const res = [{ appendContinuationItemsAction: { continuationItems: [video('ccccccccccc', 'AP Royal Oak')] } }];
    expect(parseVideoGrid(res)).toMatchObject({ videos: [{ videoId: 'ccccccccccc', title: 'AP Royal Oak' }], continuation: null });
  });
});

describe('chips de orden de YouTube', () => {
  it('encuentra los chips con su texto y token', () => {
    const header = {
      feedFilterChipBarRenderer: {
        contents: ['Recientes', 'Populares', 'Más antiguos'].map((t, i) => ({ chipCloudChipRenderer: { text: { simpleText: t }, navigationEndpoint: { continuationCommand: { token: `T${i}` } } } })),
      },
    };
    expect(parseSortChips(header)).toEqual([
      { label: 'Recientes', token: 'T0' },
      { label: 'Populares', token: 'T1' },
      { label: 'Más antiguos', token: 'T2' },
    ]);
  });
});

describe('Shorts y datos del listado', () => {
  it('lee Shorts en sus dos formatos y las vistas y duración de los videos', () => {
    const grid = [
      { shortsLockupViewModel: { entityId: 'shorts-shelf-item-ddddddddddd', onTap: { innertubeCommand: { reelWatchEndpoint: { videoId: 'ddddddddddd' } } }, overlayMetadata: { primaryText: { content: 'Rolex en 30 segundos' }, secondaryText: { content: '1,2 M de vistas' } } } },
      { reelItemRenderer: { videoId: 'eeeeeeeeeee', headline: { simpleText: 'Omega Speedmaster' }, viewCountText: { simpleText: '900 k vistas' } } },
      { videoRenderer: { videoId: 'fffffffffff', title: { runs: [{ text: 'Patek 5711' }] }, viewCountText: { simpleText: '50.000 vistas' }, lengthText: { simpleText: '12:34' } } },
      {
        lockupViewModel: {
          contentId: 'ggggggggggg',
          contentImage: { thumbnailViewModel: { overlays: [{ thumbnailOverlayBadgeViewModel: { thumbnailBadges: [{ thumbnailBadgeViewModel: { text: '1:02:03' } }] } }] } },
          metadata: { lockupMetadataViewModel: { title: { content: 'AP 15500' }, metadata: { contentMetadataViewModel: { metadataRows: [{ metadataParts: [{ text: { content: '3,4 M de vistas' } }, { text: { content: 'hace 2 años' } }] }] } } } },
        },
      },
    ];
    expect(parseVideoGrid(grid).videos.map((v) => [v.videoId, v.kind, v.title, v.views, v.duration])).toEqual([
      ['ddddddddddd', 'short', 'Rolex en 30 segundos', '1,2 M de vistas', null],
      ['eeeeeeeeeee', 'short', 'Omega Speedmaster', '900 k vistas', null],
      ['fffffffffff', 'video', 'Patek 5711', '50.000 vistas', '12:34'],
      ['ggggggggggg', 'video', 'AP 15500', '3,4 M de vistas', '1:02:03'],
    ]);
  });
});
