declare module '@pagefind/default-ui' {
  export class PagefindUI {
    constructor(options: {
      element: HTMLElement;
      bundlePath: string;
      baseUrl: string;
      showImages: boolean;
      translations: Record<string, string>;
      processResult: (result: { meta: Record<string, string> }) => { meta: Record<string, string> };
      processTerm: (query: string) => string;
    });
  }
}
