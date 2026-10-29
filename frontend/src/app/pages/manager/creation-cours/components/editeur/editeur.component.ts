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
import { EditorModule, TINYMCE_SCRIPT_SRC } from '@tinymce/tinymce-angular';
import DOMPurify from 'dompurify';
import { LeconCours, ModuleCours, leconsTerminales } from '../../creation-cours.models';
import { DocxViewerComponent } from '../docx-viewer/docx-viewer.component';
import { normaliserHtmlPdfEditable } from './utils/texte-document';
import {
  creerConfigTinyMce,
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
  imports: [FormsModule, EditorModule, DocxViewerComponent],
  providers: [{ provide: TINYMCE_SCRIPT_SRC, useValue: '/tinymce/tinymce.min.js' }],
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
  @Input() pdfNavigationVersion = 0;
  @Input() modeContenuModule = false;
  @Output() contenuSauvegarde = new EventEmitter<string>();
  @Output() leconSelectionnee = new EventEmitter<string>();
  @Output() retourImportDocument = new EventEmitter<void>();

  // Variable liée au contenu du cours
  contenuCours: string = '<p>Saisissez le contenu de votre cours ici...</p>';
  chargementDocument = false;
  erreurLectureDocument = '';
  modeAffichage: 'apercu' | 'edition' = 'apercu';
  documentUrl: string | null = null;
  documentUrlSecurisee: SafeResourceUrl | null = null;
  private readonly platformId = inject(PLATFORM_ID);

  constructor(
    private readonly sanitizer: DomSanitizer,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['documentSelection']) {
      this.libererApercu();
      this.preparerApercu();
      this.actualiserDestinationPdf();
      if (this.documentSelection) {
        void this.chargerDocumentSelectionne();
      } else {
        this.chargementDocument = false;
        this.erreurLectureDocument = '';
      }
    }

    if (changes['contenuInitial']) {
      this.contenuCours = normaliserHtmlPdfEditable(this.contenuInitial) || '<p></p>';
    }

    if (changes['ouvrirEnEdition']) {
      this.modeAffichage =
        this.typeDocument === 'pdf' || this.typeDocument === 'docx'
          ? 'apercu'
          : this.ouvrirEnEdition ? 'edition' : 'apercu';
    }

    if (changes['modeContenuModule'] && this.modeContenuModule) {
      this.modeAffichage = 'edition';
    }

    if (changes['selectionCode'] || changes['modulesCours'] || changes['pdfNavigationVersion']) {
      this.actualiserDestinationPdf();
    }
  }

  get leconsCours(): LeconCours[] {
    return this.modulesCours.flatMap((module) => leconsTerminales(module.lecons));
  }

  get leconApercue(): LeconCours | undefined {
    const leconSelectionne = this.leconsCours.find((lecon) => lecon.code === this.selectionCode);
    if (leconSelectionne) {
      return leconSelectionne;
    }

    const leconParentSelectionnee = this.trouverLecon(this.modulesCours, this.selectionCode);
    if (leconParentSelectionnee) {
      return leconsTerminales([leconParentSelectionnee])[0];
    }

    const moduleSelectionne = this.modulesCours.find((module) => module.code === this.selectionCode);
    return (moduleSelectionne ? leconsTerminales(moduleSelectionne.lecons)[0] : undefined)
      ?? this.leconsCours[0];
  }

  private trouverLecon(modules: ModuleCours[], code: string): LeconCours | undefined {
    const chercher = (lecons: LeconCours[]): LeconCours | undefined => {
      for (const lecon of lecons) {
        if (lecon.code === code) return lecon;
        const enfant = chercher(lecon.sousChapitres ?? []);
        if (enfant) return enfant;
      }
      return undefined;
    };
    return modules.map((module) => chercher(module.lecons)).find(Boolean);
  }

  get pagePdfSelectionne(): number | undefined {
    const leconSelectionne = this.leconsCours.find((lecon) => lecon.code === this.selectionCode);
    if (leconSelectionne?.pagePdf) {
      return leconSelectionne.pagePdf;
    }

    const moduleSelectionne = this.modulesCours.find((module) => module.code === this.selectionCode);
    return moduleSelectionne?.pagePdf ?? this.leconApercue?.pagePdf;
  }

  get moduleApercu(): ModuleCours | undefined {
    return this.modulesCours.find((module) =>
      this.leconsCours.some(
        (lecon) => lecon.code === this.leconApercue?.code && this.contientLecon(module, lecon.code),
      ),
    );
  }

  private contientLecon(module: ModuleCours, code: string): boolean {
    const chercher = (lecons: LeconCours[]): boolean =>
      lecons.some(
        (lecon) => lecon.code === code || chercher(lecon.sousChapitres ?? []),
      );
    return chercher(module.lecons);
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
    const contenuNettoye = isPlatformBrowser(this.platformId)
      ? DOMPurify.sanitize(contenu)
      : (this.sanitizer.sanitize(SecurityContext.HTML, contenu) ?? '');
    return this.sanitizer.bypassSecurityTrustHtml(contenuNettoye);
  }

  get contenuDocumentSecurise(): SafeHtml {
    const contenuNettoye = isPlatformBrowser(this.platformId)
      ? DOMPurify.sanitize(this.contenuCours)
      : (this.sanitizer.sanitize(SecurityContext.HTML, this.contenuCours) ?? '');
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

  get typeDocument(): 'texte' | 'pdf' | 'docx' | 'video' | 'audio' | 'image' | 'autre' {
    if (this.modeContenuModule) return 'texte';

    const nom = this.documentSelection?.name.toLowerCase() ?? '';
    const typeMime = this.documentSelection?.type.toLowerCase() ?? '';
    const extension = nom.split('.').pop() ?? '';

    if (['txt', 'md', 'csv'].includes(extension) || typeMime.startsWith('text/')) return 'texte';
    if (extension === 'pdf' || typeMime === 'application/pdf') return 'pdf';
    if (extension === 'docx') return 'docx';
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

  ouvrirOuModifierDocument(): void {
    if (this.typeDocument === 'pdf') {
      this.retourImportDocument.emit();
      return;
    }
    this.modifierDocument();
  }

  private preparerApercu(): void {
    if (!this.documentSelection || this.typeDocument === 'texte') return;

    this.documentUrl = URL.createObjectURL(this.documentSelection);
    this.documentUrlSecurisee = this.sanitizer.bypassSecurityTrustResourceUrl(this.documentUrl);
  }

  private actualiserDestinationPdf(): void {
    if (!this.documentUrl || this.typeDocument !== 'pdf') return;
    const page = this.pagePdfSelectionne;
    const url = page ? `${this.documentUrl}#page=${page}` : this.documentUrl;
    this.documentUrlSecurisee = this.sanitizer.bypassSecurityTrustResourceUrl(url);
  }

  private libererApercu(): void {
    if (this.documentUrl) URL.revokeObjectURL(this.documentUrl);
    this.documentUrl = null;
    this.documentUrlSecurisee = null;
  }

  private async chargerDocumentSelectionne(): Promise<void> {
    this.erreurLectureDocument = '';
    this.contenuCours = normaliserHtmlPdfEditable(this.contenuInitial) || '<p>Saisissez le contenu de votre cours ici...</p>';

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

  readonly tinyMceConfig = creerConfigTinyMce();

  emettreContenu(): void {
    this.contenuSauvegarde.emit(this.contenuCours);
  }
}
