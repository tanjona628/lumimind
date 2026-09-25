import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, EventEmitter, Inject, Input, Output, PLATFORM_ID } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EditorComponent, TINYMCE_SCRIPT_SRC } from '@tinymce/tinymce-angular';
import { LeconCours } from '../../creation-cours.models';

@Component({
  selector: 'app-editeur-cours',
  standalone: true,
  imports: [CommonModule, FormsModule, EditorComponent],
  providers: [{ provide: TINYMCE_SCRIPT_SRC, useValue: 'https://cdn.jsdelivr.net/npm/tinymce@8.9.2/tinymce.min.js' }],
  templateUrl: './editeur.component.html',
  styleUrl: './editeur.component.scss',
})
export class EditeurCoursComponent {
  @Input() lecon?: LeconCours;
  @Input() selectionCode = '';

  @Output() contenuChange = new EventEmitter<string>();
  @Output() generationDemandee = new EventEmitter<void>();

  readonly editorConfig = {
    plugins: 'lists link image table code help wordcount',
    toolbar: 'undo redo | bold italic underline | bullist numlist | link image | code',
    skin: 'oxide',
    content_css: 'default',
    base_url: 'https://cdn.jsdelivr.net/npm/tinymce@8.9.2',
    suffix: '.min',
    height: 520,
    menubar: false,
    statusbar: true,
  } satisfies EditorComponent['init'];

  readonly isBrowser: boolean;

  constructor(@Inject(PLATFORM_ID) platformId: object) {
    this.isBrowser = isPlatformBrowser(platformId);
  }

  onEditorChange(contenu: string): void {
    this.contenuChange.emit(contenu);
  }

  demanderGeneration(): void {
    this.generationDemandee.emit();
  }
}
