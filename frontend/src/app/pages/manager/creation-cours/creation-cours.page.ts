import { Component, inject, Input } from '@angular/core';

import { CourseCreate, CourseMetadata } from '../../../core/models/cours.model';
import { LeconCours, ModuleCours } from './creation-cours.models';
import { CONTENU_GENERE_PROVISOIRE, MODULES_DEMO } from './data/modules-demo';
import { PlpfSelection } from '../shared/plpf-selection.service';
import { CoursSavingService } from './services/cours-saving.service';
import { ArborescenceComponent } from './components/arborescence/arborescence.component';
import { EditeurComponent } from './components/editeur/editeur.component';

@Component({
  selector: 'app-creation-cours',
  standalone: true,
  imports: [ArborescenceComponent, EditeurComponent],
  templateUrl: './creation-cours.page.html',
  styleUrl: './creation-cours.page.scss',
})
export class CreationCoursPage {
  /** Classification validée à l'étape 1 de la création. */
  @Input() selection: PlpfSelection | null = null;

  /** Métadonnées saisies à l'étape 2 de la création. */
  @Input() metadonnees: CourseMetadata | null = null;

  private readonly saving = inject(CoursSavingService);

  niveau = 'Intermédiaire';
  ton = 'Pédagogique';
  demandeIa =
    "Construis une progression pratique avec des exemples terrain, une vérification des acquis à la fin de chaque module et un niveau adapté aux opérateurs débutants.";

  selectionCode = '1.1';
  arborescenceGeneree = false;
  documentSelection: File | null = null;
  editorOuvert = false;
  iaOuvert = false;
  enregistrement = false;
  message = '';

  modules: ModuleCours[] = structuredClone(MODULES_DEMO);

  get leconSelectionnee(): LeconCours | undefined {
    return this.modules
      .flatMap((module) => module.lecons)
      .find((lecon) => lecon.code === this.selectionCode);
  }

  get nombreLecons(): number {
    return this.modules.reduce((total, module) => total + module.lecons.length, 0);
  }

  get nombreLeconsCompletes(): number {
    return this.modules.reduce(
      (total, module) => total + module.lecons.filter((lecon) => lecon.complete).length,
      0,
    );
  }

  get documentSelectionNom(): string {
    return this.documentSelection?.name ?? 'Aucun document';
  }

  /** Libellés PLPF, pour le rappel de classification affiché en en-tête. */
  get branchePlpf(): string {
    const libelles = this.selection?.libelles;
    if (!libelles) {
      return '';
    }

    return [libelles.processus, libelles.ligne, libelles.plan, libelles.fonction]
      .filter((libelle) => libelle.trim().length > 0)
      .join(' > ');
  }

  ouvrirEditeur(): void {
    this.editorOuvert = true;
    this.iaOuvert = false;
  }

  ouvrirInterfaceIa(): void {
    this.iaOuvert = true;
    this.editorOuvert = false;
  }

  onDocumentSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];

    if (!file) {
      return;
    }

    this.documentSelection = file;
    this.editorOuvert = false;
    this.iaOuvert = false;
  }

  selectionnerLecon(code: string): void {
    this.selectionCode = code;
  }

  mettreAJourContenu(contenu: string): void {
    const lecon = this.leconSelectionnee;
    if (lecon) {
      lecon.contenu = contenu;
      lecon.complete = Boolean(contenu.trim());
    }
  }

  genererLecon(): void {
    const lecon = this.leconSelectionnee;
    if (lecon) {
      lecon.contenu = CONTENU_GENERE_PROVISOIRE;
      lecon.complete = true;
    }
  }

  /** Verrouille le bouton tant qu'un enregistrement est en cours. */
  get enregistrementPossible(): boolean {
    return !this.enregistrement && this.nombreLeconsCompletes > 0;
  }

  sauvegarderCours(): void {
    this.message = '';

    if (!this.selection || !this.metadonnees) {
      this.message = 'Classification PLPF ou métadonnées manquantes : reprenez la création depuis le menu.';
      return;
    }

    this.enregistrement = true;
    const course: CourseCreate = {
      processus_id: this.selection.processus_id,
      ligne_id: this.selection.ligne_id,
      plan_id: this.selection.plan_id,
      fonction_id: this.selection.fonction_id,
      titre: this.metadonnees.titre,
      description: this.metadonnees.description,
      objectifs: this.metadonnees.objectifs,
      public_cible: this.metadonnees.public_cible,
      niveau: this.niveau,
      ton: this.ton,
    };

    this.saving.sauvegarder(course, this.modules).subscribe({
      next: ({ cours, lecons }) => {
        this.enregistrement = false;
        this.message = `Cours « ${cours.titre} » enregistré avec ${lecons.length} leçon(s).`;
      },
      error: (error) => {
        this.enregistrement = false;
        this.message = error?.error?.detail || 'Erreur lors de la création du cours.';
      },
    });
  }
}
