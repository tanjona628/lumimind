import { Component, Input } from '@angular/core';

import { ApercuPagesModule } from '../../creation-cours.models';

@Component({
  selector: 'app-apercu-pages-module',
  standalone: true,
  template: `
    @if (chargement) {
      <p class="preview-status" role="status">Préparation des pages A4 du module…</p>
    } @else if (erreur) {
      <p class="preview-error" role="status">{{ erreur }}</p>
    } @else if (apercu; as pages) {
      <section class="module-pages-preview" aria-label="Pages du module en format A4">
        <header>
          <div>
            <p class="eyebrow">Aperçu du module</p>
            <h3>{{ pages.titre }}</h3>
          </div>
          <span>Pages {{ pages.pageDebut }}–{{ pages.pageFin }}</span>
        </header>
        <div class="page-list">
          @for (page of pages.pages; track page.numeroPage) {
            <figure>
              <img [src]="page.image" [alt]="'Page A4 ' + page.numeroPage + ' du module ' + pages.titre" />
              <figcaption>Page {{ page.numeroPage }}</figcaption>
            </figure>
          }
        </div>
      </section>
    }
  `,
  styles: `
    :host { display: block; flex: 0 0 auto; }
    .preview-status, .preview-error {
      margin: 0;
      padding: 10px 14px;
      border-bottom: 1px solid #dfe9e1;
      color: #53615c;
      font-size: 0.72rem;
    }
    .preview-error { color: #9a3f37; }
    .module-pages-preview {
      max-height: 42vh;
      overflow: auto;
      padding: 12px 16px;
      border-bottom: 1px solid #dfe9e1;
      background: #f4f7f5;
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 10px;
    }
    .eyebrow {
      margin: 0 0 3px;
      color: #5d8f6d;
      font: 700 0.58rem/1.2 monospace;
      text-transform: uppercase;
    }
    h3 { margin: 0; font-size: 0.86rem; }
    header > span { color: #68756e; font-size: 0.66rem; }
    .page-list {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(170px, 100%), 1fr));
      gap: 10px;
    }
    figure {
      min-width: 0;
      margin: 0;
      padding: 8px;
      border: 1px solid #dfe9e1;
      border-radius: 6px;
      background: #fff;
    }
    img {
      display: block;
      width: 100%;
      max-height: 260px;
      aspect-ratio: 210 / 297;
      object-fit: contain;
      background: #fff;
    }
    figcaption {
      margin-top: 6px;
      color: #53615c;
      font-size: 0.64rem;
      text-align: center;
    }
  `,
})
export class ApercuPagesModuleComponent {
  @Input() apercu: ApercuPagesModule | null = null;
  @Input() chargement = false;
  @Input() erreur = '';
}
