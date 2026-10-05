import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { EditorModule } from '@tinymce/tinymce-angular';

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
  @Output() contenuSauvegarde = new EventEmitter<string>();

  // Variable liée au contenu du cours
  contenuCours: string = '<p>Saisissez le contenu de votre cours ici...</p>';
  chargementDocument = false;
  erreurLectureDocument = '';
  modeAffichage: 'apercu' | 'edition' = 'apercu';
  documentUrl: string | null = null;
  documentUrlSecurisee: SafeResourceUrl | null = null;

  constructor(private readonly sanitizer: DomSanitizer) {}

  ngOnChanges(): void {
    this.modeAffichage = 'apercu';
    this.libererApercu();
    this.preparerApercu();
    void this.chargerDocumentSelectionne();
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
    this.contenuCours = '<p>Saisissez le contenu de votre cours ici...</p>';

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

  // Configuration de TinyMCE
  tinyMceConfig = {
    height: 880,
    min_height: 600,
    menubar: true,
    base_url: '/tinymce',
    suffix: '.min',
    uploadcarePublicKey: "",
    plugins: [
      'advlist', 'autolink', 'lists', 'link', 'image', 'charmap', 'preview',
      'anchor', 'searchreplace', 'visualblocks', 'code', 'fullscreen',
      'insertdatetime', 'media', 'table', 'code', 'help', 'wordcount'
    ],
    toolbar:
      'undo redo | blocks | bold italic backcolor | ' +
      'alignleft aligncenter alignright alignjustify | ' +
      'bullist numlist outdent indent | removeformat | help',
    content_style: 'body { font-family:Helvetica,Arial,sans-serif; font-size:14px }',

  };

  sauvegarderCours(): void {
    this.contenuSauvegarde.emit(this.contenuCours);
  }
}
