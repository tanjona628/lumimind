import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { EditorModule } from '@tinymce/tinymce-angular';
import { LeconCours, ModuleCours } from '../../creation-cours.models';
import { FileUploadService } from '../../../../../core/api/file-upload.service';
import { environment } from '../../../../../../environments/env.dev';
import {
  choisirFichier,
  creerConfigTinyMce,
  FilePickerCallback,
  FilePickerHandler,
  lireEnDataUrl,
  normaliserUrlsMedia,
} from './editeur.config';

const ENTITES_HTML: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

@Component({
  selector: 'app-editeur-cours',
  standalone: true,
  imports: [FormsModule, EditorModule],
  templateUrl: './editeur.component.html',
  styleUrls: ['./editeur.component.scss'],
})
export class EditeurComponent implements OnChanges, OnDestroy {
  @Input() documentSelection: File | null = null;
  @Input() contenuInitial = '';
  @Input() ouvrirEnEdition = false;
  @Input() titreCours = '';
  @Input() modulesCours: ModuleCours[] = [];
  @Input() selectionCode = '';
  @Output() contenuSauvegarde = new EventEmitter<string>();
  @Output() leconSelectionnee = new EventEmitter<string>();

  // Variable liée au contenu du cours
  contenuCours: string = '<p>Saisissez le contenu de votre cours ici...</p>';
  chargementDocument = false;
  erreurLectureDocument = '';
  modeAffichage: 'apercu' | 'edition' = 'apercu';
  documentUrl: string | null = null;
  documentUrlSecurisee: SafeResourceUrl | null = null;

  constructor(
    private readonly sanitizer: DomSanitizer,
    private readonly fileUpload: FileUploadService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['ouvrirEnEdition']) {
      this.modeAffichage = this.ouvrirEnEdition ? 'edition' : 'apercu';
    }

    if (changes['documentSelection']) {
      this.libererApercu();
      this.preparerApercu();
    }

    if (changes['contenuInitial']) {
      this.contenuCours = normaliserUrlsMedia(this.contenuInitial || '<p></p>', environment.apiUrl);
    }

    if (changes['documentSelection'] && this.documentSelection && !this.ouvrirEnEdition) {
      void this.chargerDocumentSelectionne();
    } else if (changes['documentSelection'] && !this.documentSelection) {
      this.chargementDocument = false;
      this.erreurLectureDocument = '';
    }
  }

  get leconsCours(): LeconCours[] {
    return this.modulesCours.flatMap((module) => module.lecons);
  }

  get leconApercue(): LeconCours | undefined {
    return this.leconsCours.find((lecon) => lecon.code === this.selectionCode) ?? this.leconsCours[0];
  }

  get moduleApercu(): ModuleCours | undefined {
    return this.modulesCours.find((module) =>
      module.lecons.some((lecon) => lecon.code === this.leconApercue?.code),
    );
  }

  get positionLeconApercue(): number {
    return this.leconsCours.findIndex((lecon) => lecon.code === this.leconApercue?.code);
  }

  get progressionApercue(): number {
    return this.leconsCours.length
      ? Math.round(((this.positionLeconApercue + 1) / this.leconsCours.length) * 100)
      : 0;
  }

  naviguerApercu(decalage: number): void {
    const lecon = this.leconsCours[this.positionLeconApercue + decalage];
    if (lecon) {
      this.leconSelectionnee.emit(lecon.code);
    }
  }

  ngOnDestroy(): void {
    this.libererApercu();
  }

  get typeDocument(): 'texte' | 'pdf' | 'video' | 'audio' | 'image' | 'autre' {
    const nom = this.documentSelection?.name.toLowerCase() ?? '';
    const typeMime = this.documentSelection?.type.toLowerCase() ?? '';
    const extension = nom.split('.').pop() ?? '';

    if (['txt', 'md', 'csv'].includes(extension) || typeMime.startsWith('text/')) return 'texte';
    if (extension === 'pdf' || typeMime === 'application/pdf') return 'pdf';
    if (typeMime.startsWith('video/') || ['mp4', 'webm', 'ogv', 'mov', 'm4v'].includes(extension)) return 'video';
    if (typeMime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a'].includes(extension)) return 'audio';
    if (typeMime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(extension)) return 'image';
    return 'autre';
  }

  get formatDocument(): string {
    const extension = this.documentSelection?.name.split('.').pop();
    return extension ? extension.toUpperCase() : 'Fichier';
  }

  get nomDocumentSelectionne(): string {
    return this.documentSelection?.name ?? 'document';
  }

  afficherApercu(): void {
    if (this.modeAffichage === 'edition') {
      this.contenuSauvegarde.emit(this.contenuCours);
    }
    this.modeAffichage = 'apercu';
  }

  modifierDocument(): void {
    this.modeAffichage = 'edition';
  }

  private preparerApercu(): void {
    if (!this.documentSelection || this.typeDocument === 'texte') return;

    this.documentUrl = URL.createObjectURL(this.documentSelection);
    this.documentUrlSecurisee = this.sanitizer.bypassSecurityTrustResourceUrl(this.documentUrl);
  }

  private libererApercu(): void {
    if (this.documentUrl) URL.revokeObjectURL(this.documentUrl);
    this.documentUrl = null;
    this.documentUrlSecurisee = null;
  }

  private async chargerDocumentSelectionne(): Promise<void> {
    this.erreurLectureDocument = '';
    this.contenuCours = this.contenuInitial || '<p>Saisissez le contenu de votre cours ici...</p>';

    if (!this.documentSelection || this.typeDocument !== 'texte') {
      this.chargementDocument = false;
      return;
    }

    this.chargementDocument = true;

    try {
      const texte = await this.documentSelection.text();
      const contenu = texte
        .replace(/[&<>"']/g, (caractere) => ENTITES_HTML[caractere])
        .replace(/\r?\n(?:[ \t]*\r?\n)+/g, '</p><p>')
        .replace(/\r?\n/g, '<br>');
      this.contenuCours = `<p>${contenu}</p>`.replace(/<p><\/p>/g, '<p><br></p>');
    } catch {
      this.erreurLectureDocument = 'Impossible de lire ce document. Vérifiez son format et réessayez.';
    } finally {
      this.chargementDocument = false;
    }
  }

  private readonly filePickerHandler: FilePickerHandler = (callback, _value, meta) => {
    void this.selectionnerMedia(callback, meta['filetype'] === 'image');
  };
  readonly tinyMceConfig = creerConfigTinyMce(this.filePickerHandler);

  private async selectionnerMedia(callback: FilePickerCallback, image: boolean): Promise<void> {
    const fichier = await choisirFichier(
      image ? 'image/png,image/jpeg,image/gif,image/webp,image/avif' : 'video/*,audio/*',
    );
    if (!fichier) {
      return;
    }

    if (image) {
      this.fileUpload.upload(fichier).subscribe({
        next: ({ url, filename }) => {
          this.erreurLectureDocument = '';
          callback(url, { title: filename });
        },
        error: (error) => {
          this.erreurLectureDocument =
            error.error?.detail ?? 'Le téléversement de l’image a échoué.';
        },
      });
      return;
    }

    const dataUrl = await lireEnDataUrl(fichier);
    if (dataUrl) {
      callback(dataUrl, { title: fichier.name });
    } else {
      this.erreurLectureDocument = 'Impossible de lire ce fichier média.';
    }
  }

  sauvegarderCours(): void {
    this.contenuSauvegarde.emit(this.contenuCours);
  }
}
