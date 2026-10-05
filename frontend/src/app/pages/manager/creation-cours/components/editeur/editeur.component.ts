import { Component, EventEmitter, inject, Input, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EditorModule } from '@tinymce/tinymce-angular';

import { FileUploadService } from '../../../../../core/api/file-upload.service';
import {
  choisirFichier,
  creerConfigTinyMce,
  FilePickerCallback,
  lireEnDataUrl,
} from './editeur.config';
import { texteVersHtml } from './utils/texte-document';

const CONTENU_INITIAL = '<p>Saisissez le contenu de votre cours ici...</p>';

@Component({
  selector: 'app-editeur-cours',
  standalone: true,
  imports: [FormsModule, EditorModule],
  templateUrl: './editeur.component.html',
  styleUrl: './editeur.component.scss',
})
export class EditeurComponent implements OnInit {
  @Input() documentSelection: File | null = null;
  @Output() contenuSauvegarde = new EventEmitter<string>();

  contenuCours = CONTENU_INITIAL;
  chargementDocument = false;
  erreurLectureDocument = '';
  erreurMedia = '';

  private readonly fileUpload = inject(FileUploadService);

  readonly tinyMceConfig = creerConfigTinyMce((callback, _value, meta) =>
    this.insererFichier(callback, meta['filetype'] === 'media'),
  );

  ngOnInit(): void {
    void this.chargerDocumentSelectionne();
  }

  sauvegarderCours(): void {
    this.contenuSauvegarde.emit(this.contenuCours);
  }

  private async chargerDocumentSelectionne(): Promise<void> {
    if (!this.documentSelection) {
      return;
    }

    this.chargementDocument = true;
    this.erreurLectureDocument = '';

    try {
      this.contenuCours = texteVersHtml(await this.documentSelection.text());
    } catch {
      this.erreurLectureDocument =
        'Impossible de lire ce document. Vérifiez son format et réessayez.';
    } finally {
      this.chargementDocument = false;
    }
  }

  /** Les images passent par l'API GED, les vidéos restent encodées en data-URL. */
  private async insererFichier(
    callback: FilePickerCallback,
    estVideo: boolean,
  ): Promise<void> {
    const fichier = await choisirFichier(estVideo ? 'video/*' : 'image/*');

    if (!fichier) {
      return;
    }

    this.erreurMedia = '';

    if (!estVideo) {
      this.fileUpload.upload(fichier).subscribe({
        next: (media) => callback(media.url, { title: fichier.name }),
        error: (error) => {
          this.erreurMedia = error?.error?.detail || 'Impossible d’envoyer la photo.';
        },
      });
      return;
    }

    const dataUrl = await lireEnDataUrl(fichier);
    if (dataUrl) {
      callback(dataUrl, { title: fichier.name });
    }
  }
}
