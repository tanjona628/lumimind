import {
  Component,
  ChangeDetectorRef,
  EventEmitter,
  Input,
  NgZone,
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
import {
  normaliserHabillageImages,
  normaliserHtmlPdfEditable,
} from './utils/texte-document';
import { surlignerBlocsCode } from './utils/surlignage-code';
import {
  creerConfigTinyMce,
} from './editeur.config';
import type { EditeurTinyMcePourImage } from './editeur.config';

const ENTITES_HTML: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

interface CadreRognageImage {
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
}

type MouvementRognage = 'deplacer' | 'redimensionner' | null;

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
  @Input() lectureSeule = false;
  @Input() contenuInitial = '';
  @Input() ouvrirEnEdition = false;
  @Input() titreCours = '';
  @Input() modulesCours: ModuleCours[] = [];
  @Input() selectionCode = '';
  @Input() pdfNavigationVersion = 0;
  @Input() modeContenuModule = false;
  @Input() navigationFixeLecture = false;
  @Output() contenuSauvegarde = new EventEmitter<string>();
  @Output() leconSelectionnee = new EventEmitter<string>();
  @Output() retourImportDocument = new EventEmitter<void>();

  // Variable liée au contenu du cours
  contenuCours: string = '<p>Saisissez le contenu de votre cours ici...</p>';
  chargementDocument = false;
  erreurLectureDocument = '';
  erreurRognageImage = '';
  modeAffichage: 'apercu' | 'edition' = 'apercu';
  documentUrl: string | null = null;
  documentUrlSecurisee: SafeResourceUrl | null = null;
  rognageImageOuvert = false;
  sourceImageRognage = '';
  altImageRognage = '';
  largeurApercuRognage = 0;
  hauteurApercuRognage = 0;
  cadreRognage: CadreRognageImage = { x: 0, y: 0, largeur: 1, hauteur: 1 };
  private imageSelectionneeRognage: HTMLImageElement | null = null;
  private editeurImageRognage: EditeurTinyMcePourImage | null = null;
  private mouvementRognage: MouvementRognage = null;
  private positionInitialeRognage: { x: number; y: number; cadre: CadreRognageImage } | null = null;
  private readonly zone = inject(NgZone);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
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
      this.contenuCours = normaliserHabillageImages(
        normaliserHtmlPdfEditable(this.contenuInitial),
      ) || '<p></p>';
    }

    if (changes['ouvrirEnEdition']) {
      this.modeAffichage =
        this.lectureSeule || this.typeDocument === 'pdf' || this.typeDocument === 'docx'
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
    return this.modulesCours.flatMap((module) => {
      if (module.lecons.length) return leconsTerminales(module.lecons);
      if (!this.modeContenuModule) return [];
      return [{
        code: module.code,
        titre: module.titre,
        complete: !!module.contenu?.trim(),
        contenu: module.contenu ?? '',
        pagePdf: module.pagePdf,
        pagePdfFin: module.pagePdfFin,
      }];
    });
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
      module.code === this.leconApercue?.code ||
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
    const contenuBrut =
      this.leconApercue?.contenu || '<p>Cette leçon ne contient pas encore de contenu.</p>';
    const contenu = surlignerBlocsCode(
      normaliserHabillageImages(normaliserHtmlPdfEditable(contenuBrut)),
    );
    const contenuNettoye = isPlatformBrowser(this.platformId)
      ? DOMPurify.sanitize(contenu)
      : (this.sanitizer.sanitize(SecurityContext.HTML, contenu) ?? '');
    return this.sanitizer.bypassSecurityTrustHtml(contenuNettoye);
  }

  get contenuDocumentSecurise(): SafeHtml {
    const contenu = surlignerBlocsCode(
      normaliserHabillageImages(normaliserHtmlPdfEditable(this.contenuCours)),
    );
    const contenuNettoye = isPlatformBrowser(this.platformId)
      ? DOMPurify.sanitize(contenu)
      : (this.sanitizer.sanitize(SecurityContext.HTML, contenu) ?? '');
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
    if (this.lectureSeule) return;
    if (this.modeAffichage === 'edition') {
      this.contenuSauvegarde.emit(this.contenuCours);
    }
    this.modeAffichage = 'apercu';
  }

  modifierDocument(): void {
    if (this.lectureSeule) return;
    this.modeAffichage = 'edition';
  }

  ouvrirOuModifierDocument(): void {
    if (this.lectureSeule) return;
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
    this.contenuCours = normaliserHabillageImages(
      normaliserHtmlPdfEditable(this.contenuInitial),
    ) || '<p>Saisissez le contenu de votre cours ici...</p>';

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

  readonly tinyMceConfig = creerConfigTinyMce(
    (image, editeur) => this.zone.run(() => this.ouvrirRognageImage(image, editeur)),
  );

  private ouvrirRognageImage(
    image: HTMLImageElement,
    editeur: EditeurTinyMcePourImage,
  ): void {
    const wrapper = image.closest<HTMLElement>('[data-rognage-image="true"]');
    this.imageSelectionneeRognage = image;
    this.editeurImageRognage = editeur;
    this.sourceImageRognage = image.currentSrc || image.src;
    this.altImageRognage = image.alt;
    const valeurCadre = (cle: string, defaut: number): number => {
      const valeur = Number(wrapper?.dataset[cle] ?? defaut);
      return Number.isFinite(valeur) ? valeur : defaut;
    };
    const x = this.limiter(valeurCadre('rognageX', 0), 0, 0.92);
    const y = this.limiter(valeurCadre('rognageY', 0), 0, 0.92);
    this.cadreRognage = {
      x,
      y,
      largeur: this.limiter(valeurCadre('rognageLargeur', 1), 0.08, 1 - x),
      hauteur: this.limiter(valeurCadre('rognageHauteur', 1), 0.08, 1 - y),
    };
    this.erreurRognageImage = '';
    this.rognageImageOuvert = true;
    this.changeDetectorRef.markForCheck();

    const apercu = new Image();
    apercu.onload = () => {
      this.zone.run(() => {
        const echelle = Math.min(1, 760 / apercu.naturalWidth, 420 / apercu.naturalHeight);
        this.largeurApercuRognage = apercu.naturalWidth * echelle;
        this.hauteurApercuRognage = apercu.naturalHeight * echelle;
        this.changeDetectorRef.markForCheck();
      });
    };
    apercu.onerror = () => {
      this.zone.run(() => {
        this.erreurRognageImage = 'Impossible de charger cette image pour la rogner.';
        this.fermerRognageImage();
      });
    };
    apercu.src = this.sourceImageRognage;
  }

  commencerRognage(event: PointerEvent, mouvement: Exclude<MouvementRognage, null>): void {
    event.preventDefault();
    event.stopPropagation();
    const surface = (event.currentTarget as HTMLElement).closest<HTMLElement>('.surface-rognage');
    if (!surface) return;
    surface.setPointerCapture(event.pointerId);
    this.mouvementRognage = mouvement;
    this.positionInitialeRognage = {
      x: event.clientX,
      y: event.clientY,
      cadre: { ...this.cadreRognage },
    };
  }

  deplacerCadreRognage(event: PointerEvent): void {
    if (!this.mouvementRognage || !this.positionInitialeRognage) return;
    const surface = event.currentTarget as HTMLElement;
    const bounds = surface.getBoundingClientRect();
    const deltaX = (event.clientX - this.positionInitialeRognage.x) / bounds.width;
    const deltaY = (event.clientY - this.positionInitialeRognage.y) / bounds.height;
    const initial = this.positionInitialeRognage.cadre;
    if (this.mouvementRognage === 'deplacer') {
      this.cadreRognage = {
        ...initial,
        x: this.limiter(initial.x + deltaX, 0, 1 - initial.largeur),
        y: this.limiter(initial.y + deltaY, 0, 1 - initial.hauteur),
      };
      return;
    }
    const largeur = this.limiter(initial.largeur + deltaX, 0.08, 1 - initial.x);
    const hauteur = this.limiter(initial.hauteur + deltaY, 0.08, 1 - initial.y);
    this.cadreRognage = { ...initial, largeur, hauteur };
  }

  terminerRognage(event: PointerEvent): void {
    const surface = event.currentTarget as HTMLElement;
    if (surface.hasPointerCapture(event.pointerId)) {
      surface.releasePointerCapture(event.pointerId);
    }
    this.mouvementRognage = null;
    this.positionInitialeRognage = null;
  }

  ajusterCadreRognage(event: KeyboardEvent): void {
    const pas = event.shiftKey ? 0.05 : 0.01;
    const largeur = this.limiter(
      this.cadreRognage.largeur + (event.key === 'ArrowRight' ? pas : event.key === 'ArrowLeft' ? -pas : 0),
      0.08,
      1 - this.cadreRognage.x,
    );
    const hauteur = this.limiter(
      this.cadreRognage.hauteur + (event.key === 'ArrowDown' ? pas : event.key === 'ArrowUp' ? -pas : 0),
      0.08,
      1 - this.cadreRognage.y,
    );
    if (largeur !== this.cadreRognage.largeur || hauteur !== this.cadreRognage.hauteur) {
      event.preventDefault();
      this.cadreRognage = { ...this.cadreRognage, largeur, hauteur };
    }
  }

  reinitialiserCadreRognage(): void {
    this.cadreRognage = { x: 0, y: 0, largeur: 1, hauteur: 1 };
  }

  appliquerRognageImage(): void {
    const image = this.imageSelectionneeRognage;
    const editeur = this.editeurImageRognage;
    if (!image || !editeur || !image.naturalWidth || !image.naturalHeight) return;
    editeur.undoManager.transact(() => this.enregistrerCadreRognage(image));
    editeur.selection.select(image);
    editeur.nodeChanged();
    this.fermerRognageImage();
  }

  fermerRognageImage(): void {
    this.rognageImageOuvert = false;
    this.imageSelectionneeRognage = null;
    this.editeurImageRognage = null;
    this.mouvementRognage = null;
    this.positionInitialeRognage = null;
  }

  private enregistrerCadreRognage(image: HTMLImageElement): void {
    const documentImage = image.ownerDocument;
    let wrapper = image.closest<HTMLElement>('[data-rognage-image="true"]');
    const largeurComplete = Number(wrapper?.dataset['imageLargeur'])
      || image.getBoundingClientRect().width
      || image.naturalWidth;
    const hauteurComplete = largeurComplete * image.naturalHeight / image.naturalWidth;
    if (!wrapper) {
      wrapper = documentImage.createElement('span');
      wrapper.dataset['rognageImage'] = 'true';
      image.replaceWith(wrapper);
      wrapper.append(image);
    }
    wrapper.draggable = false;
    image.draggable = false;

    const { x, y, largeur, hauteur } = this.cadreRognage;
    wrapper.dataset['rognageX'] = String(x);
    wrapper.dataset['rognageY'] = String(y);
    wrapper.dataset['rognageLargeur'] = String(largeur);
    wrapper.dataset['rognageHauteur'] = String(hauteur);
    wrapper.dataset['imageLargeur'] = String(largeurComplete);
    wrapper.dataset['imageHauteur'] = String(hauteurComplete);
    wrapper.style.display = 'inline-block';
    wrapper.style.position = 'relative';
    wrapper.style.overflow = 'hidden';
    wrapper.style.width = `${largeurComplete * largeur}px`;
    wrapper.style.height = `${hauteurComplete * hauteur}px`;
    wrapper.style.verticalAlign = 'middle';
    wrapper.style.lineHeight = '0';
    image.style.display = 'block';
    image.style.width = `${largeurComplete}px`;
    image.style.height = `${hauteurComplete}px`;
    image.style.maxWidth = 'none';
    image.style.transform = `translate(${-largeurComplete * x}px, ${-hauteurComplete * y}px)`;
    image.style.verticalAlign = 'top';
  }

  private limiter(valeur: number, minimum: number, maximum: number): number {
    return Math.max(minimum, Math.min(maximum, valeur));
  }

  emettreContenu(): void {
    this.contenuSauvegarde.emit(this.contenuCours);
  }
}
