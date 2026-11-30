import { Injectable } from '@angular/core';

type PptxViewerModules = [
  typeof import('pptx-angular-viewer'),
  typeof import('pptx-angular-viewer/i18n/fr'),
];

@Injectable({ providedIn: 'root' })
export class PptxViewerLoaderService {
  private modules: Promise<PptxViewerModules> | null = null;

  load(): Promise<PptxViewerModules> {
    if (!this.modules) {
      this.modules = Promise.all([
        import('pptx-angular-viewer'),
        import('pptx-angular-viewer/i18n/fr'),
      ]).catch((error: unknown) => {
        this.modules = null;
        throw error;
      });
    }

    return this.modules;
  }

  preload(): void {
    void this.load().catch((error: unknown) => {
      console.error('Impossible de précharger le visualiseur PowerPoint.', error);
    });
  }
}
