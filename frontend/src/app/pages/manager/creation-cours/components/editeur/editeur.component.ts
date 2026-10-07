import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  PLATFORM_ID,
  SecurityContext,
  SimpleChanges,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml, SafeResourceUrl } from '@angular/platform-browser';
import { isPlatformBrowser } from '@angular/common';
import { EditorModule } from '@tinymce/tinymce-angular';
import DOMPurify from 'dompurify';
import { LeconCours, ModuleCours } from '../../creation-cours.models';
import { FileUploadService } from '../../../../../core/api/file-upload.service';
import { environment } from '../../../../../../environments/env.dev';
import {
  choisirFichier,
  creerConfigTinyMce,
  FilePickerCallback,
  FilePickerHandler,
  normaliserUrlMedia,
  normaliserUrlsMedia,
} from './editeur.config';

const LIMITE_MEDIA_OCTETS = 10 * 1024 * 1024;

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
  chargementMedia = false;
  erreurLectureDocument = '';
  modeAffichage: 'apercu' | 'edition' = 'apercu';
  documentUrl: string | null = null;
  documentUrlSecurisee: SafeResourceUrl | null = null;
  private readonly platformId = inject(PLATFORM_ID);

  constructor(
    private readonly sanitizer: DomSanitizer,
    private readonly fileUpload: FileUploadService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['documentSelection']) {
      this.libererApercu();
      this.preparerApercu();
      if (this.documentSelection) {
        void this.chargerDocumentSelectionne();
      } else {
        this.chargementDocument = false;
        this.erreurLectureDocument = '';
      }
    }

    if (changes['contenuInitial']) {
      this.contenuCours = normaliserUrlsMedia(this.contenuInitial || '<p></p>', environment.apiUrl);
    }

    if (changes['ouvrirEnEdition']) {
      this.modeAffichage = this.ouvrirEnEdition ? 'edition' : 'apercu';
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

  get contenuApercuSecurise(): SafeHtml {
    const contenu =
      this.leconApercue?.contenu || '<p>Cette leçon ne contient pas encore de contenu.</p>';
    const contenuNormalise = normaliserUrlsMedia(contenu, environment.apiUrl);
    const contenuNettoye = isPlatformBrowser(this.platformId)
      ? DOMPurify.sanitize(contenuNormalise)
      : (this.sanitizer.sanitize(SecurityContext.HTML, contenuNormalise) ?? '');
    return this.sanitizer.bypassSecurityTrustHtml(contenuNettoye);
  }

  get contenuDocumentSecurise(): SafeHtml {
    const contenuNormalise = normaliserUrlsMedia(this.contenuCours, environment.apiUrl);
    const contenuNettoye = isPlatformBrowser(this.platformId)
      ? DOMPurify.sanitize(contenuNormalise)
      : (this.sanitizer.sanitize(SecurityContext.HTML, contenuNormalise) ?? '');
    return this.sanitizer.bypassSecurityTrustHtml(contenuNettoye);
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

    if (fichier.size > LIMITE_MEDIA_OCTETS) {
      this.erreurLectureDocument = 'Le fichier média doit faire 10 Mio ou moins.';
      return;
    }

    this.chargementMedia = true;
    this.erreurLectureDocument = '';
    this.fileUpload.upload(fichier).subscribe({
      next: ({ url, filename }) =>
        callback(normaliserUrlMedia(url, environment.apiUrl), { title: filename }),
      error: (error) => {
        this.erreurLectureDocument =
          error.error?.detail ??
          `Le téléversement ${image ? 'de l’image' : 'du média'} a échoué.`;
        this.chargementMedia = false;
      },
      complete: () => {
        this.chargementMedia = false;
      },
    });
  }

  sauvegarderCours(): void {
    this.contenuSauvegarde.emit(this.contenuCours);
  }
}
