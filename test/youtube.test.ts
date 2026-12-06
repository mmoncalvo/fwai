import { describe, expect, it } from 'vitest';
import { parseSortChips, parseVideoGrid, relativeDate, watchPageDate } from '../server/services/scrape/youtube.js';
import { instagramDate, instagramPostUrl, socialUser, tiktokDate } from '../server/services/scrape/social.js';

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

describe('fechas de publicación', () => {
  const now = new Date('2026-12-05T12:00:00Z');

  it('aproxima la fecha desde el texto relativo en español e inglés', () => {
    const cases: [string, string | null][] = [
      ['hace 3 años', '2023-12-05'],
      ['hace 1 año', '2025-12-05'],
      ['hace 2 meses', '2026-10-05'],
      ['hace 1 mes', '2026-11-05'],
      ['hace 2 semanas', '2026-11-21'],
      ['hace 5 días', '2026-11-30'],
      ['hace un día', '2026-12-04'],
      ['hace 13 horas', '2026-12-04'],
      ['hace 30 minutos', '2026-12-05'],
      ['hace 10 segundos', '2026-12-05'],
      ['Emitido hace 2 semanas', '2026-11-21'],
      ['Transmitido hace 3 meses', '2026-09-05'],
      ['3 years ago', '2023-12-05'],
      ['1 month ago', '2026-11-05'],
      ['Streamed 2 weeks ago', '2026-11-21'],
      ['a day ago', '2026-12-04'],
      ['6 hours ago', '2026-12-05'],
      ['3,4 M de vistas', null],
      ['12:34', null],
      ['', null],
    ];
    for (const [label, expected] of cases) expect([label, relativeDate(label, now)]).toEqual([label, expected]);
  });

  it('la pestaña Videos trae la fecha aproximada de cada video', () => {
    const grid = [
      { videoRenderer: { videoId: 'aaaaaaaaaaa', title: { simpleText: 'A' }, publishedTimeText: { simpleText: 'hace 2 años' } } },
      {
        lockupViewModel: {
          contentId: 'bbbbbbbbbbb',
          metadata: { lockupMetadataViewModel: { title: { content: 'B' }, metadata: { contentMetadataViewModel: { metadataRows: [{ metadataParts: [{ text: { content: '3,4 M de vistas' } }, { text: { content: 'hace 2 años' } }] }] } } } },
        },
      },
      { videoRenderer: { videoId: 'ccccccccccc', title: { simpleText: 'C' } } },
    ];
    const year = new Date().getUTCFullYear() - 2;
    const videos = parseVideoGrid(grid).videos;
    expect(videos.map((v) => [v.publishedAt?.slice(0, 4) ?? null, v.publishedApprox ?? false])).toEqual([
      [String(year), true],
      [String(year), true],
      [null, false],
    ]);
  });

  it('lee la fecha exacta de la página del video', () => {
    expect(watchPageDate('', { microformat: { playerMicroformatRenderer: { publishDate: '2025-09-10T07:00:12-07:00' } } })).toBe('2025-09-10');
    expect(watchPageDate('..."uploadDate":"2024-01-02T10:00:00-08:00"...')).toBe('2024-01-02');
    expect(watchPageDate('<meta itemprop="datePublished" content="2023-05-06T00:00:00-07:00">')).toBe('2023-05-06');
    expect(watchPageDate('<html>Confirmá que no sos un robot</html>', { playabilityStatus: { status: 'LOGIN_REQUIRED' } })).toBeNull();
  });

  it('saca la fecha de TikTok e Instagram del id del enlace', () => {
    // id de TikTok: segundos Unix en los 32 bits altos.
    const tiktokId = (BigInt(Date.UTC(2025, 2, 14, 15) / 1000) << 32n) + 12345n;
    expect(tiktokDate(`https://www.tiktok.com/@reloj/video/${tiktokId}`)).toBe('2025-03-14');
    expect(tiktokDate('https://www.tiktok.com/@mora.watches')).toBeNull();
    // código de Instagram: id en base 64 con los milisegundos desde agosto de 2011 en los bits altos.
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let id = (BigInt(Date.UTC(2025, 5, 1, 12) - 1314220021721) << 23n) + 777n;
    let code = '';
    while (id > 0n) {
      code = alphabet[Number(id % 64n)] + code;
      id /= 64n;
    }
    expect(code[0]).toBe('D');
    expect(instagramDate(`https://www.instagram.com/p/${code}/`)).toBe('2025-06-01');
    expect(instagramDate('https://www.instagram.com/relojes/')).toBeNull();
  });

  it('reconoce la cuenta de Instagram o TikTok en lo que se pega en el admin', () => {
    for (const h of ['ferlazzowatches', '@ferlazzowatches', 'https://www.instagram.com/ferlazzowatches/', 'https://instagram.com/ferlazzowatches?igsh=MTIz', 'instagram.com/ferlazzowatches/reels/']) {
      expect(socialUser('instagram', h)).toBe('ferlazzowatches');
    }
    expect(socialUser('instagram', 'https://www.instagram.com/p/DcUZ_Fix3QD/')).toBeNull();
    for (const h of ['@mora.watches', 'mora.watches', 'https://www.tiktok.com/@mora.watches', 'tiktok.com/@mora.watches?lang=es', 'https://www.tiktok.com/@mora.watches/video/7714457382729862431']) {
      expect(socialUser('tiktok', h)).toBe('mora.watches');
    }
    expect(socialUser('tiktok', 'https://vm.tiktok.com/ZMabc123/')).toBeNull();
  });

  it('deja el enlace de un post de Instagram en su forma canónica', () => {
    expect(instagramPostUrl('https://www.instagram.com/ferlazzowatches/reel/DgizONFhyWJ/?igsh=x')).toBe('https://www.instagram.com/reel/DgizONFhyWJ/');
    expect(instagramPostUrl('https://instagram.com/p/DcUZ_Fix3QD')).toBe('https://www.instagram.com/p/DcUZ_Fix3QD/');
    expect(instagramPostUrl('https://www.instagram.com/reels/DgizONFhyWJ/')).toBe('https://www.instagram.com/reel/DgizONFhyWJ/');
  });
});
