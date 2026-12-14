import { Component, Input } from '@angular/core';
import type { AssessmentQuestionType } from '../../../../services/api/api.services';

@Component({
  selector: 'app-sondage-question-type-preview',
  standalone: true,
  template: `
    <div class="preview-canvas" aria-hidden="true">
      @switch (type) {
        @case ('SINGLE_CHOICE') {
          <div class="sample-stack">
            @for (item of [1, 2, 3]; track item) {
              <span class="sample-row"><i class="sample-radio"></i><i class="sample-line"></i></span>
            }
          </div>
        }
        @case ('SINGLE_CHOICE_COMMENT') {
          <div class="sample-stack">
            @for (item of [1, 2]; track item) {
              <span class="sample-row"><i class="sample-radio"></i><i class="sample-line"></i></span>
            }
            <span class="sample-textarea comment-preview"><i class="sample-line"></i><i class="sample-line short"></i></span>
          </div>
        }
        @case ('YES_NO') {
          <div class="sample-button-row"><b>Oui</b><b>Non</b></div>
        }
        @case ('FIVE_RADIO') {
          <div class="sample-numbered-buttons">
            @for (item of [1, 2, 3, 4, 5]; track item) { <b>{{ item }}</b> }
          </div>
        }
        @case ('GENDER') {
          <div class="sample-stack">
            @for (item of ['Femme', 'Homme', 'Autre']; track item) {
              <span class="sample-row"><i class="sample-radio"></i><i class="sample-label">{{ item }}</i></span>
            }
          </div>
        }
        @case ('MULTIPLE_CHOICE') {
          <div class="sample-stack">
            @for (item of [1, 2, 3]; track item) {
              <span class="sample-row"><i class="sample-checkbox"></i><i class="sample-line"></i></span>
            }
          </div>
        }
        @case ('MULTIPLE_CHOICE_COMMENT') {
          <div class="sample-stack">
            @for (item of [1, 2]; track item) {
              <span class="sample-row"><i class="sample-checkbox"></i><i class="sample-line"></i></span>
            }
            <span class="sample-textarea comment-preview"><i class="sample-line"></i><i class="sample-line short"></i></span>
          </div>
        }
        @case ('DROPDOWN') {
          <div class="sample-select"><i class="sample-label">Choisir une option</i><i class="sample-chevron"></i></div>
        }
        @case ('RANKING') {
          <div class="sample-stack">
            @for (item of [1, 2, 3]; track item) {
              <span class="sample-row"><b class="sample-number">{{ item }}</b><i class="sample-line"></i><b class="sample-arrows">↕</b></span>
            }
          </div>
        }
        @case ('SHORT_TEXT') {
          <div class="sample-input sample-short-input"><i class="sample-line"></i></div>
        }
        @case ('LONG_TEXT') {
          <div class="sample-textarea">
            <i class="sample-line"></i><i class="sample-line"></i><i class="sample-line short"></i>
          </div>
        }
        @case ('VERY_LONG_TEXT') {
          <div class="sample-textarea very-long-text">
            @for (item of [1, 2, 3, 4, 5]; track item) { <i class="sample-line"></i> }
          </div>
        }
        @case ('MULTIPLE_SHORT_TEXT') {
          <div class="sample-labeled-fields">
            @for (item of ['Nom', 'Ville', 'Courriel']; track item) {
              <div><i class="sample-label">{{ item }}</i><i class="sample-input"></i></div>
            }
          </div>
        }
        @case ('NUMERIC') {
          <div class="sample-input sample-numeric-input"><i class="sample-number">123</i><i class="sample-stepper">−　+</i></div>
        }
        @case ('MULTIPLE_NUMERIC') {
          <div class="sample-labeled-fields">
            @for (item of ['Quantité', 'Prix']; track item) {
              <div><i class="sample-label">{{ item }}</i><i class="sample-input sample-number">123</i></div>
            }
          </div>
        }
        @case ('FILE_UPLOAD') {
          <div class="sample-file-upload"><b>↑</b><span>Déposer un fichier</span><small>PDF, image · 10 Mo max.</small></div>
        }
        @case ('DATETIME') {
          <div class="sample-datetime">
            <span class="sample-input"><i class="sample-line"></i><b>▦</b></span>
            <span class="sample-input"><i class="sample-line"></i><b>◷</b></span>
          </div>
        }
        @case ('DATE') {
          <div class="sample-input sample-date">
            <i class="sample-line"></i>
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5">
              <rect x="3" y="4.5" width="14" height="12" rx="2"></rect>
              <path d="M6.5 3v3M13.5 3v3M3 8h14"></path>
            </svg>
          </div>
        }
        @case ('MATRIX_5_RADIO') {
          <div class="sample-matrix scale-five">
            @for (row of [1, 2]; track row) {
              <span class="sample-row"><i class="sample-line"></i>@for (column of [1, 2, 3, 4, 5]; track column) { <i class="sample-radio"></i> }</span>
            }
          </div>
        }
        @case ('MATRIX_10_RADIO') {
          <div class="sample-matrix scale-ten">
            @for (row of [1, 2]; track row) {
              <span class="sample-row"><i class="sample-line"></i>@for (column of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; track column) { <i class="sample-radio"></i> }</span>
            }
          </div>
        }
        @case ('MATRIX_INCREASE_NOCHANGE_DECREASE') {
          <div class="sample-trend-table">
            @for (item of ['Augmenter', 'Stable', 'Diminuer']; track item) { <b>{{ item }}</b> }
            <span>↗</span><span>→</span><span>↘</span>
          </div>
        }
        @case ('MATRIX_YES_NO_NA') {
          <div class="sample-yes-no-table">
            <b>Oui</b><b>Non</b><b>Indifférent</b>
            <i class="sample-radio"></i><i class="sample-radio"></i><i class="sample-radio"></i>
          </div>
        }
        @case ('MATRIX_NUMBERS') {
          <div class="sample-labeled-fields">
            @for (item of ['Ligne 1', 'Ligne 2']; track item) {
              <div><i class="sample-label">{{ item }}</i><i class="sample-input sample-number">0</i></div>
            }
          </div>
        }
        @case ('MATRIX_TEXTS') {
          <div class="sample-labeled-fields">
            @for (item of ['Ligne 1', 'Ligne 2']; track item) {
              <div><i class="sample-label">{{ item }}</i><i class="sample-input"></i></div>
            }
          </div>
        }
        @case ('MATRIX_DOUBLE_SCALE') {
          <div class="sample-double-scale">
            <b>Échelle A</b><b>Échelle B</b>
            <span><i class="sample-radio"></i><i class="sample-radio"></i><i class="sample-radio"></i></span>
            <span><i class="sample-radio"></i><i class="sample-radio"></i><i class="sample-radio"></i></span>
          </div>
        }
        @case ('MATRIX_BY_COLUMN') {
          <div class="sample-column-table">
            <b></b><b>Option A</b><b>Option B</b><b>Ligne 1</b><i class="sample-radio"></i><i class="sample-radio"></i><b>Ligne 2</b><i class="sample-radio"></i><i class="sample-radio"></i>
          </div>
        }
        @case ('RATING') {
          <div class="sample-rating">
            @for (item of [1, 2, 3, 4, 5]; track item) {
              <i class="sample-star" [class.selected]="item <= 3"></i>
            }
          </div>
        }
        @case ('NPS') {
          <div class="sample-nps">
            @for (item of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; track item) {
              <i [class.selected]="item === 7">{{ item }}</i>
            }
          </div>
        }
        @case ('MATRIX') {
          <div class="sample-matrix">
            @for (row of [1, 2, 3]; track row) {
              <span class="sample-row">
                <i class="sample-line"></i>
                @for (column of [1, 2, 3]; track column) {
                  <i class="sample-radio"></i>
                }
              </span>
            }
          </div>
        }
        @case ('TEXT_DISPLAY') {
          <div class="sample-display-text"><b>i</b><span>Texte informatif</span><i class="sample-line"></i></div>
        }
        @case ('LANGUAGE_CHANGE') {
          <div class="sample-select language-select"><b>文</b><i class="sample-label">Français</i><i class="sample-chevron"></i></div>
        }
        @case ('EQUATION') {
          <div class="sample-equation"><span>f(x) =</span><b>Σ</b><span>résultat</span></div>
        }
        @default {
          <div class="sample-stack">
            <span class="sample-row"><i class="sample-radio"></i><i class="sample-line"></i></span>
            <span class="sample-row"><i class="sample-radio"></i><i class="sample-line short"></i></span>
          </div>
        }
      }
    </div>
  `,
  styleUrl: './sondage-question-type-preview.component.css',
})
export class SondageQuestionTypePreviewComponent {
  @Input() type: AssessmentQuestionType = 'SINGLE_CHOICE';
}
