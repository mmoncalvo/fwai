import { describe, expect, it } from 'vitest';
import { parseVideoGrid } from '../server/services/scrape/youtube.js';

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
    expect(parseVideoGrid(res)).toEqual({ videos: [{ videoId: 'ccccccccccc', title: 'AP Royal Oak', publishedAt: null, description: null }], continuation: null });
  });
});
