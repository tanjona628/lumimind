import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  PLATFORM_ID,
  SimpleChanges,
  ViewChild,
  inject,
} from '@angular/core';
import { renderAsync } from 'docx-preview';

@Component({
  selector: 'app-docx-viewer',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './docx-viewer.component.html',
  styleUrl: './docx-viewer.component.css',
})
export class DocxViewerComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() document: File | null = null;
  @ViewChild('styles') private stylesContainer?: ElementRef<HTMLDivElement>;
  @ViewChild('body') private bodyContainer?: ElementRef<HTMLDivElement>;

  chargement = false;
  erreur = '';
  private readonly platformId = inject(PLATFORM_ID);
  private renduVersion = 0;
  private vueInitialisee = false;

  ngAfterViewInit(): void {
    this.vueInitialisee = true;
    void this.afficherDocument();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['document'] && this.vueInitialisee) {
      void this.afficherDocument();
    }
  }

  ngOnDestroy(): void {
    this.renduVersion++;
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
      return;
    }

    this.chargement = true;
    try {
      await renderAsync(this.document, body, styles, {
        breakPages: true,
        ignoreLastRenderedPageBreak: false,
        useBase64URL: true,
      });
      if (version !== this.renduVersion) return;
    } catch (error) {
      if (version !== this.renduVersion) return;
      this.erreur = error instanceof Error
        ? `Impossible d’afficher ce document DOCX : ${error.message}`
        : 'Impossible d’afficher ce document DOCX.';
    } finally {
      if (version === this.renduVersion) this.chargement = false;
    }
  }
}
