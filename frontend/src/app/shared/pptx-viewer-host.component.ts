import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ComponentRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  ViewChild,
  ViewContainerRef,
} from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import type { PowerPointViewerComponent } from 'pptx-angular-viewer';
import { PptxViewerLoaderService } from './pptx-viewer-loader.service';
import { PptxViewerStylesDirective } from './pptx-viewer-styles.directive';

@Component({
  selector: 'app-pptx-viewer-host',
  standalone: true,
  imports: [PptxViewerStylesDirective],
  template: `
    <div appPptxViewerStyles class="pptx-viewer-host">
      <ng-container #viewerContainer />
      @if (chargement) {
        <p role="status">Chargement du visualiseur PowerPoint…</p>
      } @else if (erreur) {
        <p role="alert">
          {{ erreur }}
          <button type="button" (click)="reessayer()">Réessayer</button>
        </p>
      }
    </div>
  `,
  styles: [
    `
      :host,
      .pptx-viewer-host {
        display: block;
        width: 100%;
        height: 100%;
      }
    `,
  ],
})
export class PptxViewerHostComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input({ required: true }) content: ArrayBuffer | null = null;
  @Input() initialSlide = 0;
  @Input() showThumbnails = false;
  @Output() loadStateChange = new EventEmitter<{ loading: boolean; error: string }>();

  @ViewChild('viewerContainer', { read: ViewContainerRef, static: true })
  private viewerContainer!: ViewContainerRef;

  chargement = true;
  erreur = '';

  private viewerRef: ComponentRef<PowerPointViewerComponent> | null = null;
  private viewerLoad: Promise<void> | null = null;
  private viewReady = false;
  private destroyed = false;

  constructor(
    private readonly changeDetectorRef: ChangeDetectorRef,
    private readonly translate: TranslateService,
    private readonly viewerLoader: PptxViewerLoaderService,
  ) {}

  ngAfterViewInit(): void {
    this.viewReady = true;
    void this.afficherVisualiseur();
  }

  ngOnChanges(): void {
    if (this.viewReady) {
      void this.afficherVisualiseur();
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.viewerRef?.destroy();
    this.viewerRef = null;
  }

  reessayer(): void {
    void this.afficherVisualiseur();
  }

  private async afficherVisualiseur(): Promise<void> {
    if (this.destroyed || !this.viewerContainer) return;
    if (!this.content) {
      this.viewerContainer.clear();
      this.viewerRef = null;
      this.chargement = false;
      this.loadStateChange.emit({ loading: false, error: '' });
      return;
    }

    if (this.viewerRef) {
      this.mettreAJourVisualiseur();
      return;
    }

    if (this.viewerLoad) {
      await this.viewerLoad;
      this.mettreAJourVisualiseur();
      return;
    }

    this.chargement = true;
    this.erreur = '';
    this.loadStateChange.emit({ loading: true, error: '' });
    this.viewerLoad = this.creerVisualiseur();
    try {
      await this.viewerLoad;
    } finally {
      this.viewerLoad = null;
    }
  }

  private async creerVisualiseur(): Promise<void> {
    try {
      const [viewer, french] = await this.viewerLoader.load();
      if (this.destroyed || !this.content) return;

      this.translate.setTranslation('en', viewer.translationsEn);
      this.translate.setTranslation('fr', french.translationsFr);
      this.translate.use('fr');
      this.viewerRef = this.viewerContainer.createComponent(viewer.PowerPointViewerComponent);
      this.mettreAJourVisualiseur();
    } catch (error: unknown) {
      console.error('Impossible de charger le visualiseur PowerPoint.', error);
      this.erreur = 'Impossible de charger le visualiseur PowerPoint. Réessayez.';
    } finally {
      this.chargement = false;
      if (!this.destroyed) {
        this.loadStateChange.emit({ loading: false, error: this.erreur });
        this.changeDetectorRef.markForCheck();
      }
    }
  }

  private mettreAJourVisualiseur(): void {
    if (!this.viewerRef || !this.content) return;

    this.viewerRef.setInput('content', this.content);
    this.viewerRef.setInput('initialSlide', this.initialSlide);
    this.viewerRef.setInput('canEdit', false);
    this.viewerRef.setInput('readOnly', true);
    this.viewerRef.setInput('showToolbar', false);
    this.viewerRef.setInput('showThumbnails', this.showThumbnails);
    this.viewerRef.setInput('defaultLocale', 'fr');
    this.viewerRef.setInput('allowExternalContent', false);
    this.viewerRef.setInput('googleFonts', false);
  }
}
