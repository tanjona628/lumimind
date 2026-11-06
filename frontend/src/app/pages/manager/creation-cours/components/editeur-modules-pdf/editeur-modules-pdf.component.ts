import { ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges, ViewChild } from '@angular/core';
import { EditeurComponent } from '../editeur/editeur.component';
import { LeconCours, ModuleCours } from '../../creation-cours.models';
import { CreationCoursModuleEditorService } from '../../services/workflow/creation-cours-module-editor.service';

@Component({
  selector: 'app-editeur-modules-pdf',
  standalone: true,
  imports: [EditeurComponent],
  templateUrl: './editeur-modules-pdf.component.html',
  styleUrl: './editeur-modules-pdf.component.css',
})
export class EditeurModulesPdfComponent implements OnChanges, OnDestroy {
  @ViewChild(EditeurComponent) private editeur?: EditeurComponent;
  @Input() titreCours = '';
  @Input() modules: ModuleCours[] = [];
  @Input() modulesGestion: ModuleCours[] = [];
  @Input() selectionCode = '';
  @Input() pdfNavigationVersion = 0;
  @Output() modulesChange = new EventEmitter<{
    modules: ModuleCours[];
    modulesGestion: ModuleCours[];
  }>();
  @Output() leconSelectionnee = new EventEmitter<string>();
  @Output() retourImportDocument = new EventEmitter<void>();

  contenuEditeur = '';
  erreur = '';
  chargement = false;
  private moduleEnCours: string | null = null;
  private codeContenuEditeur: string | null = null;
  private requeteContenu = 0;

  constructor(
    private readonly moduleEditor: CreationCoursModuleEditorService,
    private readonly changeDetectorRef: ChangeDetectorRef,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    const structureArrivee = !!(changes['modules'] || changes['modulesGestion']) &&
      !!this.trouverElement(this.selectionCode);
    if (this.selectionCode && (changes['selectionCode'] || structureArrivee) &&
      this.moduleEnCours !== this.selectionCode) {
      void this.ouvrirModule(this.selectionCode);
    }
  }

  ngOnDestroy(): void {
    this.requeteContenu++;
    this.moduleEditor.libererUrls();
  }

  private async ouvrirModule(moduleCode: string): Promise<void> {
    const element = this.trouverElement(moduleCode);
    if (!element) {
      this.erreur = 'L’élément sélectionné est introuvable.';
      this.changeDetectorRef.markForCheck();
      return;
    }

    this.requeteContenu++;
    const requete = this.requeteContenu;
    if (this.moduleEnCours) {
      this.editeur?.emettreContenu();
    }

    this.moduleEnCours = moduleCode;
    this.codeContenuEditeur = moduleCode;
    this.erreur = '';
    this.contenuEditeur = element.contenu ?? '';
    this.changeDetectorRef.markForCheck();

    try {
      const contenu = await this.moduleEditor.preparerContenu(element);
      if (requete !== this.requeteContenu) return;
      this.contenuEditeur = contenu.contenuEditeur;
    } catch (error) {
      if (requete !== this.requeteContenu) return;
      this.erreur = error instanceof Error ? error.message : 'Impossible de charger le module.';
    }
    if (requete === this.requeteContenu) this.changeDetectorRef.markForCheck();
  }

  private emettreModulesMisAJour(moduleCode: string, contenu: string): void {
    const mettreAJourLecons = (lecons: LeconCours[]): LeconCours[] => lecons.map((lecon) => ({
      ...lecon,
      contenu: lecon.code === moduleCode ? contenu : lecon.contenu,
      sousChapitres: mettreAJourLecons(lecon.sousChapitres ?? []),
    }));
    const mettreAJour = (modules: ModuleCours[]): ModuleCours[] => modules.map((module) => ({
      ...module,
      contenu: module.code === moduleCode ? contenu : module.contenu,
      lecons: mettreAJourLecons(module.lecons),
    }));
    this.modulesChange.emit({
      modules: mettreAJour(this.modules),
      modulesGestion: mettreAJour(this.modulesGestion),
    });
  }

  mettreAJourContenu(contenu: string): void {
    this.contenuEditeur = contenu;
    const code = this.codeContenuEditeur ?? this.selectionCode;
    this.emettreModulesMisAJour(code, this.moduleEditor.rendrePersistant(contenu));
  }

  emettreContenu(): void {
    this.editeur?.emettreContenu();
  }

  private trouverElement(code: string): ModuleCours | LeconCours | undefined {
    const chercherLecon = (lecons: LeconCours[]): LeconCours | undefined => {
      for (const lecon of lecons) {
        if (lecon.code === code) return lecon;
        const sousChapitre = chercherLecon(lecon.sousChapitres ?? []);
        if (sousChapitre) return sousChapitre;
      }
      return undefined;
    };
    for (const module of this.modulesGestion) {
      if (module.code === code) return module;
      const lecon = chercherLecon(module.lecons);
      if (lecon) return lecon;
    }
    return undefined;
  }
}
