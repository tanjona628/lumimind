import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  PLATFORM_ID,
  SimpleChanges,
  ViewChild,
  inject,
} from '@angular/core';
import { renderAsync } from 'docx-preview';
import DOMPurify from 'dompurify';
import { ajouterSautsDePageAuxSections } from './docx-page-breaks';

const TYPE_TRANSFERT_PAGE_DOCX = 'application/x-lumimind-page';

@Component({
  selector: 'app-docx-viewer',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './docx-viewer.component.html',
  styleUrl: './docx-viewer.component.css',
})
export class DocxViewerComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() document: File | null = null;
  @Input() importerPages = false;
  @Input() premierePageSeulement = false;
  @Output() loadStateChange = new EventEmitter<{ loading: boolean; error: string }>();
  @ViewChild('styles') private stylesContainer?: ElementRef<HTMLDivElement>;
  @ViewChild('body') private bodyContainer?: ElementRef<HTMLDivElement>;

  chargement = false;
  erreur = '';
  private readonly platformId = inject(PLATFORM_ID);
  private renduVersion = 0;
  private vueInitialisee = false;
  private observateurCouverture: ResizeObserver | null = null;

  ngAfterViewInit(): void {
    this.vueInitialisee = true;
    void this.afficherDocument();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['document'] && this.vueInitialisee) {
      void this.afficherDocument();
    } else if (changes['importerPages'] || changes['premierePageSeulement']) {
      this.preparerPagesImportables();
    }
  }

  ngOnDestroy(): void {
    this.renduVersion++;
    this.observateurCouverture?.disconnect();
  }

  naviguerVersPage(numeroPage: number): void {
    if (!Number.isInteger(numeroPage) || numeroPage < 1) return;
    const page = this.bodyContainer?.nativeElement.querySelector<HTMLElement>(
      `[data-lumimind-page="${numeroPage}"]`,
    );
    page?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  private async afficherDocument(): Promise<void> {
    const version = ++this.renduVersion;
    const body = this.bodyContainer?.nativeElement;
    const styles = this.stylesContainer?.nativeElement;
    if (!isPlatformBrowser(this.platformId) || !body || !styles) return;

    body.replaceChildren();
    styles.replaceChildren();
    this.erreur = '';
    if (!this.document) {
      this.chargement = false;
      this.loadStateChange.emit({ loading: false, error: '' });
      return;
    }

    this.chargement = true;
    this.loadStateChange.emit({ loading: true, error: '' });
    try {
      let documentPourRendu = this.document;
      let erreurPreparation: unknown;
      try {
        documentPourRendu = await ajouterSautsDePageAuxSections(this.document);
      } catch (error) {
        erreurPreparation = error;
      }
      if (version !== this.renduVersion) return;
      try {
        await renderAsync(documentPourRendu, body, styles, {
          breakPages: true,
          ignoreLastRenderedPageBreak: false,
          useBase64URL: true,
        });
      } catch (error) {
        if (erreurPreparation instanceof Error && error instanceof Error) {
          throw new Error(
            `${error.message} (préparation des sauts de page : ${erreurPreparation.message})`,
          );
        }
        throw error;
      }
      if (version !== this.renduVersion) return;
      this.preparerPagesImportables();
    } catch (error) {
      if (version !== this.renduVersion) return;
      this.erreur =
        error instanceof Error
          ? `Impossible d’afficher ce document DOCX : ${error.message}`
          : 'Impossible d’afficher ce document DOCX.';
    } finally {
      if (version === this.renduVersion) {
        this.chargement = false;
        this.loadStateChange.emit({ loading: false, error: this.erreur });
      }
    }
  }

  private preparerPagesImportables(): void {
    const body = this.bodyContainer?.nativeElement;
    if (!body) return;
    let pages = Array.from(body.querySelectorAll<HTMLElement>('section.docx'));
    if (this.premierePageSeulement) {
      pages.slice(1).forEach((page) => page.remove());
      pages = pages.slice(0, 1);
      if (pages.length) {
        if (typeof ResizeObserver !== 'undefined' && !this.observateurCouverture) {
          this.observateurCouverture = new ResizeObserver(() =>
            this.ajusterEchelleCouverture(),
          );
          this.observateurCouverture.observe(body);
        }
        this.ajusterEchelleCouverture();
      }
    }
    for (const [index, page] of pages.entries()) {
      const numeroPage = index + 1;
      page.dataset['lumimindPage'] = String(numeroPage);
      page.classList.toggle('docx-importable', this.importerPages);
      page.draggable = this.importerPages;
      const etiquetteExistante = page.querySelector<HTMLElement>(
        ':scope > .docx-page-import-handle',
      );
      if (!this.importerPages) {
        etiquetteExistante?.remove();
        continue;
      }

      if (!etiquetteExistante) {
        const etiquette = page.ownerDocument.createElement('span');
        etiquette.className = 'docx-page-import-handle';
        etiquette.textContent = `Page ${numeroPage} · glisser vers un module`;
        page.prepend(etiquette);
        page.addEventListener('dragstart', (event) => this.commencerGlisserPage(event, numeroPage));
      } else {
        etiquetteExistante.textContent = `Page ${numeroPage} · glisser vers un module`;
      }
    }
  }

  private ajusterEchelleCouverture(): void {
    const body = this.bodyContainer?.nativeElement;
    const page = body?.querySelector<HTMLElement>('section.docx');
    if (!body || !page) return;
    const largeurPage = page.offsetWidth;
    const hauteurPage = page.offsetHeight;
    if (!largeurPage || !hauteurPage || !body.clientWidth || !body.clientHeight) return;
    const echelle = Math.min(body.clientWidth / largeurPage, body.clientHeight / hauteurPage);
    page.style.transform = `scale(${echelle})`;
  }

  private commencerGlisserPage(event: DragEvent, numeroPage: number): void {
    if (!this.importerPages || !event.dataTransfer) return;
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData(TYPE_TRANSFERT_PAGE_DOCX, String(numeroPage));
    event.dataTransfer.setData('text/plain', `Page ${numeroPage}`);
  }

  exporterContenuPage(numeroPage: number): string | null {
    const body = this.bodyContainer?.nativeElement;
    if (!body || !this.importerPages) return null;
    const page = body.querySelector<HTMLElement>(`[data-lumimind-page="${numeroPage}"]`);
    if (!page) return null;
    const copie = page.cloneNode(true) as HTMLElement;
    copie.querySelector('.docx-page-import-handle')?.remove();
    const contenu = DOMPurify.sanitize(copie.innerHTML, {
      ALLOWED_TAGS: [
        'a',
        'br',
        'caption',
        'div',
        'em',
        'figcaption',
        'figure',
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
        'img',
        'li',
        'ol',
        'p',
        'span',
        'strong',
        'sub',
        'sup',
        'table',
        'tbody',
        'td',
        'th',
        'thead',
        'tr',
        'u',
        'ul',
      ],
      ALLOWED_ATTR: [
        'alt',
        'colspan',
        'height',
        'href',
        'rowspan',
        'src',
        'style',
        'title',
        'width',
      ],
    });
    return contenu.trim() ? contenu : null;
  }
}
