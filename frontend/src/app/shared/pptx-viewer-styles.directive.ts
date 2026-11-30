import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectorRef,
  Directive,
  HostBinding,
  OnInit,
  PLATFORM_ID,
  inject,
} from '@angular/core';

@Directive({
  selector: '[appPptxViewerStyles]',
  standalone: true,
})
export class PptxViewerStylesDirective implements OnInit {
  @HostBinding('style.visibility') visibility = 'hidden';

  private static loading: Promise<void> | null = null;
  private readonly document = inject(DOCUMENT);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) {
      this.revealViewer();
      return;
    }

    void this.loadStyles().then(
      () => this.revealViewer(),
      (error: unknown) => {
        console.error('Impossible de charger les styles du lecteur PowerPoint.', error);
        this.revealViewer();
      },
    );
  }

  private loadStyles(): Promise<void> {
    const existingLink = this.document.querySelector<HTMLLinkElement>(
      'link[data-pptx-viewer-styles]',
    );
    if (existingLink?.sheet) return Promise.resolve();
    if (PptxViewerStylesDirective.loading) {
      return PptxViewerStylesDirective.loading.then(() => {
        if (this.document.querySelector<HTMLLinkElement>('link[data-pptx-viewer-styles]')?.sheet) {
          return;
        }
        return this.loadStyles();
      });
    }

    const link = existingLink ?? this.document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('assets/pptx-angular-viewer.css', this.document.baseURI).href;
    link.dataset['pptxViewerStyles'] = '';

    const loading = new Promise<void>((resolve, reject) => {
      link.addEventListener('load', () => resolve(), { once: true });
      link.addEventListener(
        'error',
        () => reject(new Error(`Échec du chargement de ${link.href}`)),
        { once: true },
      );
    });
    PptxViewerStylesDirective.loading = loading;
    if (!existingLink) this.document.head.append(link);

    return loading.catch((error: unknown) => {
      if (PptxViewerStylesDirective.loading === loading) {
        PptxViewerStylesDirective.loading = null;
      }
      link.remove();
      throw error;
    });
  }

  private revealViewer(): void {
    this.visibility = 'visible';
    this.changeDetectorRef.markForCheck();
  }
}
