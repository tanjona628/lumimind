import '@angular/compiler';
import { ChangeDetectorRef, SimpleChange } from '@angular/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ModuleCours } from '../../creation-cours.models';
import { ArborescenceService } from '../../services/structure/arborescence.service';
import { CreationCoursHelpersService } from '../../services/structure/creation-cours-helpers.service';
import { CreationCoursWorkspaceComponent } from './creation-cours-workspace.component';

describe('CreationCoursWorkspaceComponent', () => {
  let workspace: CreationCoursWorkspaceComponent;

  beforeEach(() => {
    workspace = new CreationCoursWorkspaceComponent(
      new ArborescenceService(),
      new CreationCoursHelpersService(),
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
  });

  it('passe au rognage PDF et prépare le fichier depuis le bouton du document', () => {
    const preparerRognage = vi.fn();
    workspace.peutRognerPdf = true;
    workspace.preparerRognage.subscribe(preparerRognage);

    workspace.modifierDepuisDocument();

    expect(workspace.vue).toBe('rognage');
    expect(preparerRognage).toHaveBeenCalledOnce();
  });

  it('ouvre l’éditeur uniquement à la demande du bouton Modifier', () => {
    workspace.vue = 'source';

    workspace.modifierDepuisDocument();

    expect(workspace.vue).toBe('editeur');
  });

  it('ne permet pas de sélectionner les éléments de la table des matières depuis l’éditeur', () => {
    workspace.vue = 'editeur';
    workspace.selectionCode = '01.1';
    const selectionChange = vi.fn();
    workspace.selectionCodeChange.subscribe(selectionChange);

    expect(workspace.selectionArborescenceAutorisee).toBe(false);
    workspace.selectionnerLecon('01.2');

    expect(workspace.selectionCode).toBe('01.1');
    expect(selectionChange).not.toHaveBeenCalled();
  });

  it('permet de sélectionner un sous-chapitre depuis l’éditeur manuel', () => {
    workspace.modeCreationManuelle = true;
    workspace.vue = 'editeur';
    workspace.modulesGestion = [
      {
        code: '01',
        titre: 'Module 1',
        lecons: [
          {
            code: '01.1',
            titre: 'Chapitre 1',
            contenu: '',
            complete: false,
            sousChapitres: [
              {
                code: '01.1.1',
                titre: 'Sous-chapitre 1',
                contenu: '',
                complete: false,
              },
            ],
          },
        ],
      },
    ];
    workspace.selectionCode = '01.1';
    const selectionChange = vi.fn();
    workspace.selectionCodeChange.subscribe((code) => {
      selectionChange(code);
      workspace.selectionCode = code;
    });

    expect(workspace.selectionArborescenceAutorisee).toBe(true);
    workspace.selectionnerLecon('01.1.1');

    expect(selectionChange).toHaveBeenCalledWith('01.1.1');
    expect(workspace.leconSelectionnee?.code).toBe('01.1.1');
    expect(workspace.editeurDisponible).toBe(true);
  });

  it.each(['xlsx', 'pptx'] as const)(
    'ne permet pas de sélectionner les éléments de la table des matières dans l’aperçu %s',
    (vue) => {
      workspace.vue = vue;
      workspace.selectionCode = '01.1';
      const selectionChange = vi.fn();
      workspace.selectionCodeChange.subscribe(selectionChange);

      expect(workspace.selectionArborescenceAutorisee).toBe(false);
      workspace.selectionnerLecon('01.2');

      expect(workspace.selectionCode).toBe('01.1');
      expect(workspace.vue).toBe(vue);
      expect(selectionChange).not.toHaveBeenCalled();
    },
  );

  it('utilise la structure manuelle comme table des matières et émet ses modifications', () => {
    const structureManuelle: ModuleCours[] = [
      {
        code: '01',
        titre: 'Module 1',
        lecons: [{ code: '01.1', titre: 'Chapitre 1', contenu: '', complete: false }],
      },
    ];
    workspace.modeCreationManuelle = true;
    workspace.modulesGestion = structureManuelle;
    workspace.selectionCode = '01.1';
    const modulesMisAJour = vi.fn();
    const modulesImportesMisAJour = vi.fn();
    workspace.modulesGestionChange.subscribe(modulesMisAJour);
    workspace.modulesChange.subscribe(modulesImportesMisAJour);

    expect(workspace.modulesArborescence).toBe(structureManuelle);
    expect(workspace.leconSelectionnee?.titre).toBe('Chapitre 1');
    expect(workspace.afficherGestionModules).toBe(false);
    workspace.recevoirChangementArborescence({
      modules: structureManuelle,
      selectionCode: '01.1',
    });

    expect(modulesMisAJour).toHaveBeenCalledWith(structureManuelle);
    expect(modulesImportesMisAJour).not.toHaveBeenCalled();
  });

  it('fournit les chapitres manuels à l’aperçu du cours', () => {
    const structureManuelle: ModuleCours[] = [
      {
        code: '01',
        titre: 'Module 1',
        lecons: [{ code: '01.1', titre: 'Chapitre 1', contenu: '<p>Texte</p>', complete: true }],
      },
    ];
    workspace.modeCreationManuelle = true;
    workspace.modulesGestion = structureManuelle;
    workspace.selectionCode = '01.1';

    expect(workspace.leconSelectionnee?.contenu).toBe('<p>Texte</p>');
    expect(workspace.modulesArborescence).toEqual(structureManuelle);
  });

  it('ouvre l’éditeur seulement après le clic sur un élément terminal', () => {
    workspace.modeCreationManuelle = true;

    expect(workspace.editeurDisponible).toBe(false);

    workspace.modulesGestion = [{ code: '01', titre: 'Module 1', lecons: [] }];
    expect(workspace.editeurDisponible).toBe(false);
    workspace.selectionnerLecon('01');
    workspace.selectionCode = '01';

    expect(workspace.editeurDisponible).toBe(true);

    workspace.modulesGestion = [{
      code: '01',
      titre: 'Module 1',
      lecons: [{
        code: '01.1',
        titre: 'Chapitre 1',
        contenu: '',
        complete: false,
        sousChapitres: [{
          code: '01.1.1',
          titre: 'Sous-chapitre 1',
          contenu: '',
          complete: false,
        }],
      }],
    }];
    workspace.selectionCode = '01.1';
    workspace.selectionnerLecon('01.1');

    expect(workspace.editeurDisponible).toBe(false);

    workspace.selectionCode = '01.1.1';
    workspace.selectionnerLecon('01.1.1');

    expect(workspace.editeurDisponible).toBe(true);
    expect(workspace.leconSelectionnee?.code).toBe('01.1.1');
  });

  it('enregistre directement le PDF depuis l’écran de sélection sans ouvrir le rognage', () => {
    workspace.vue = 'source';
    workspace.peutRognerPdf = true;
    workspace.modules = [
      {
        code: '01',
        titre: 'Module PDF',
        lecons: [{ code: '01.1', titre: 'Chapitre PDF', contenu: '', complete: false }],
      },
    ];
    const sauvegardeDirecte = vi.fn();
    const preparerRognage = vi.fn();
    workspace.sauvegardePdfDirecteDemandee.subscribe(sauvegardeDirecte);
    workspace.preparerRognage.subscribe(preparerRognage);

    workspace.enregistrerDepuisStructure();

    expect(sauvegardeDirecte).toHaveBeenCalledOnce();
    expect(preparerRognage).not.toHaveBeenCalled();
    expect(workspace.vue).toBe('source');
  });

  it('autorise l’enregistrement direct d’un PDF sans structure depuis la vue source', () => {
    workspace.vue = 'source';
    workspace.peutRognerPdf = true;
    const sauvegardeDirecte = vi.fn();
    workspace.sauvegardePdfDirecteDemandee.subscribe(sauvegardeDirecte);

    workspace.enregistrerDepuisStructure();

    expect(sauvegardeDirecte).toHaveBeenCalledOnce();
  });

  it('sauvegarde directement depuis le lecteur PDF sans lancer le rognage', () => {
    workspace.vue = 'pdf';
    workspace.peutRognerPdf = true;
    workspace.modules = [
      {
        code: '01',
        titre: 'Module PDF',
        lecons: [{ code: '01.1', titre: 'Chapitre PDF', contenu: '', complete: false }],
      },
    ];
    const sauvegarde = vi.fn();
    const structureValidee = vi.fn();
    const preparerRognage = vi.fn();
    workspace.sauvegardeDepuisApercuDemandee.subscribe(sauvegarde);
    workspace.structureValidee.subscribe(structureValidee);
    workspace.preparerRognage.subscribe(preparerRognage);

    workspace.sauvegarderDepuisApercu();

    expect(sauvegarde).toHaveBeenCalledOnce();
    expect(structureValidee).toHaveBeenCalledOnce();
    expect(preparerRognage).not.toHaveBeenCalled();
    expect(workspace.vue).toBe('pdf');
  });

  it('propage un changement de document depuis le lecteur sans revenir à l’import', () => {
    const firstFile = new File(['PDF A'], 'cours-a.pdf');
    const secondFile = new File(['PDF B'], 'cours-b.pdf');
    const selection = vi.fn();
    workspace.vue = 'pdf';
    workspace.sourcesDocuments = [
      { fichier: firstFile, modules: [] },
      { fichier: secondFile, modules: [] },
    ];
    workspace.documentSelection = firstFile;
    workspace.documentApercuSelectionne.subscribe(selection);

    workspace.selectionnerDocumentDepuisApercu(secondFile);

    expect(workspace.documentSelection).toBe(secondFile);
    expect(workspace.vue).toBe('pdf');
    expect(selection).toHaveBeenCalledWith(secondFile);
  });

  it('garde la table des matières multi-document en lecture seule', () => {
    workspace.vue = 'docx';
    workspace.sourcesDocuments = [
      { fichier: new File(['docx-a'], 'cours-a.docx'), modules: [] },
      { fichier: new File(['pptx-b'], 'cours-b.pptx'), modules: [] },
    ];
    workspace.modules = [{
      code: '01',
      titre: 'Document A',
      lecons: [{ code: '01.1', titre: 'Chapitre', complete: false, contenu: '' }],
    }];
    const selectionCodeChange = vi.fn();
    workspace.selectionCodeChange.subscribe(selectionCodeChange);

    workspace.selectionnerLecon('01.1');

    expect(workspace.modulesArborescence).toBe(workspace.modules);
    expect(workspace.arborescenceLectureSeule).toBe(true);
    expect(workspace.afficherGestionModules).toBe(false);
    expect(selectionCodeChange).toHaveBeenCalledWith('01.1');
    expect(workspace.vue).toBe('docx');
  });

  it('n’ouvre plus l’aperçu A4 des pages du module lors de la sélection d’un module', () => {
    const pdfDemandee = vi.fn();
    workspace.pdfDemandee.subscribe(pdfDemandee);

    workspace.selectionnerModuleStructure('01');

    expect(workspace.vue).toBe('editeur');
    expect(pdfDemandee).not.toHaveBeenCalled();
  });

  it('ouvre le lecteur PDF pour un aperçu local et transmet le fichier à la page', () => {
    const fichierPdf = new File(['%PDF'], 'cours.pdf', { type: 'application/pdf' });
    const apercuDemande = vi.fn();
    workspace.pdfApercuDocumentDemandee.subscribe(apercuDemande);

    workspace.afficherApercuPdfDocument(fichierPdf);

    expect(workspace.vue).toBe('pdf');
    expect(apercuDemande).toHaveBeenCalledWith(fichierPdf);
  });

  it('ouvre le lecteur PDF quand la source du cours est chargée', () => {
    workspace.vue = 'source';
    workspace.pdfSource = new Blob(['pdf']);

    workspace.ngOnChanges({
      pdfNavigationVersion: new SimpleChange(0, 1, false),
    });

    expect(workspace.vue).toBe('pdf');
  });

  it('garde la table des matières en lecture seule et ne lance pas l’éditeur dans le lecteur PDF', () => {
    workspace.vue = 'pdf';
    workspace.modules = [{
      code: '01',
      titre: 'QCM LUMI-MIND',
      lecons: [{ code: '01.1', titre: 'Page 1', contenu: '', complete: false, pagePdf: 1 }],
    }];
    const selection = vi.fn();
    workspace.selectionCodeChange.subscribe(selection);

    workspace.selectionnerLecon('01.1');

    expect(workspace.arborescenceLectureSeule).toBe(true);
    expect(workspace.vue).toBe('pdf');
    expect(selection).not.toHaveBeenCalled();
  });

  it('ouvre le lecteur PowerPoint pour un aperçu local PPTX', () => {
    const contenu = new ArrayBuffer(8);
    const apercuDemande = vi.fn();
    workspace.pptxApercuDocumentDemandee.subscribe(apercuDemande);

    workspace.afficherApercuPptxDocument(contenu);

    expect(workspace.vue).toBe('pptx');
    expect(workspace.vueParcoursDocument).toBe('pptx');
    expect(apercuDemande).toHaveBeenCalledWith(contenu);
  });

  it('masque la gestion des sources en dehors du rognage', () => {
    workspace.vue = 'pptx';
    expect(workspace.afficherGestionModules).toBe(false);

    workspace.vue = 'xlsx';
    expect(workspace.afficherGestionModules).toBe(false);

    workspace.vue = 'source';
    expect(workspace.afficherGestionModules).toBe(false);
  });

  it('masque aussi la gestion des sources d’un document Office tout en validant son plan', () => {
    workspace.vue = 'source';
    workspace.documentSelection = new File(['xlsx'], 'support.xlsx');
    workspace.modules = [
      {
        code: '01',
        titre: 'Feuille',
        lecons: [{ code: '01.1', titre: 'Leçon', contenu: '', complete: false }],
      },
    ];

    expect(workspace.afficherGestionModules).toBe(false);
    expect(workspace.structureSuffisante).toBe(true);
  });

  it('n’affiche pas le panneau de récupération des sources pour un DOCX', () => {
    workspace.vue = 'editeur';
    workspace.documentSelection = new File(['docx'], 'cours.docx');

    expect(workspace.afficherGestionModules).toBe(false);
  });

  it('n’affiche les sources récupérées d’un PDF qu’au moment du rognage', () => {
    workspace.documentSelection = new File(['PDF'], 'cours.pdf', { type: 'application/pdf' });
    workspace.peutRognerPdf = true;

    expect(workspace.afficherGestionModules).toBe(false);

    workspace.vue = 'rognage';
    expect(workspace.afficherGestionModules).toBe(true);
  });

  it('requires a course structure before allowing a PDF course to be saved', () => {
    workspace.vue = 'source';
    workspace.modulesGestion = [];
    workspace.documentSelection = new File(['PDF'], 'cours.pdf', { type: 'application/pdf' });
    workspace.peutRognerPdf = true;

    expect(workspace.afficherGestionModules).toBe(false);
    expect(workspace.structureSuffisante).toBe(false);
  });

  it('does not save a PDF course without a module structure', () => {
    workspace.vue = 'source';
    const sauvegarde = vi.fn();
    workspace.sauvegardeDemandee.subscribe(sauvegarde);

    workspace.enregistrerDepuisStructure();

    expect(sauvegarde).not.toHaveBeenCalled();
  });

  it('ouvre l’aperçu DOCX local dans le parcours du document', () => {
    workspace.afficherApercuDocx();

    expect(workspace.vue).toBe('docx');
    expect(workspace.vueParcoursDocument).toBe('docx');
  });

  it('ouvre l’aperçu XLSX et transmet son fichier au parcours', () => {
    const fichier = new File(['xlsx-bytes'], 'tableur.xlsx');
    const documentApercuChange = vi.fn();
    workspace.documentApercuChange.subscribe(documentApercuChange);

    workspace.afficherApercuXlsx(fichier);

    expect(workspace.vue).toBe('xlsx');
    expect(workspace.vueParcoursDocument).toBe('xlsx');
    expect(documentApercuChange).toHaveBeenCalledWith(fichier);
  });

  it('emet le contenu de l’éditeur avant de demander la sauvegarde', () => {
    const ordre: string[] = [];
    (workspace as any).editeurCours = {
      emettreContenu: () => ordre.push('contenu'),
    };
    workspace.sauvegardeDemandee.subscribe(() => ordre.push('sauvegarde'));

    workspace.sauvegarder();

    expect(ordre).toEqual(['contenu', 'sauvegarde']);
  });

  it('emet le contenu de l’éditeur PDF avant de demander la sauvegarde', () => {
    const ordre: string[] = [];
    workspace.modeEditionModulesPdf = true;
    (workspace as any).editeurModulesPdf = {
      emettreContenu: () => ordre.push('contenu'),
    };
    workspace.sauvegardeDemandee.subscribe(() => ordre.push('sauvegarde'));

    workspace.sauvegarder();

    expect(ordre).toEqual(['contenu', 'sauvegarde']);
  });

  it('revient au flux de structuration après l’import d’un plan', () => {
    const planImporte = vi.fn();
    workspace.planImporte.subscribe(planImporte);
    workspace.vue = 'editeur';
    const modules = [
      {
        code: '01',
        titre: 'Module importé',
        lecons: [{ code: '01.1', titre: 'Chapitre importé', complete: false, contenu: '' }],
      },
    ];

    workspace.selectionnerPlan(modules);

    expect(planImporte).toHaveBeenCalledWith(modules);
    expect(workspace.vue).toBe('source');
  });

  it('conserve l’aperçu ouvert quand le plan du document est importé', () => {
    workspace.vue = 'pdf';

    workspace.selectionnerPlan([]);

    expect(workspace.vue).toBe('pdf');
  });

  it('enregistre immédiatement le DOCX après la validation de sa structure', () => {
    workspace.vue = 'source';
    workspace.documentSelection = new File(['docx'], 'cours.docx');
    workspace.documentSelectionPeutExtraire = true;
    workspace.peutImporterContenusDocx = true;
    workspace.modules = [
      {
        code: '01',
        titre: 'Module retenu',
        lecons: [{ code: '01.1', titre: 'Chapitre retenu', complete: false, contenu: '' }],
      },
    ];
    const sauvegardeDepuisApercu = vi.fn();
    workspace.sauvegardeDepuisApercuDemandee.subscribe(sauvegardeDepuisApercu);

    workspace.enregistrerDepuisStructure();

    expect(workspace.vue).toBe('source');
    expect(sauvegardeDepuisApercu).toHaveBeenCalledOnce();
  });

  it('déclenche la sauvegarde directe du DOCX depuis le bouton global', () => {
    workspace.vue = 'source';
    workspace.documentSelection = new File(['docx'], 'cours.docx');
    workspace.documentSelectionPeutExtraire = true;
    workspace.peutImporterContenusDocx = true;
    workspace.modules = [
      {
        code: '01',
        titre: 'Module DOCX',
        lecons: [{ code: '01.1', titre: 'Chapitre DOCX', complete: false, contenu: '' }],
      },
    ];
    const structureValidee = vi.fn();
    const sauvegardeDepuisApercu = vi.fn();
    workspace.structureValidee.subscribe(structureValidee);
    workspace.sauvegardeDepuisApercuDemandee.subscribe(sauvegardeDepuisApercu);

    expect(workspace.structureSuffisante).toBe(true);

    workspace.enregistrerGlobalement();

    expect(workspace.vue).toBe('source');
    expect(structureValidee).toHaveBeenCalledOnce();
    expect(sauvegardeDepuisApercu).toHaveBeenCalledOnce();
  });

  it('migre toute la table vers les sources récupérées sans quitter la sélection', () => {
    const lecon = {
      code: '01.1',
      titre: 'Page 1',
      complete: true,
      contenu: '<p>Contenu de la page</p>',
      sousChapitres: [
        {
          code: '01.1.1',
          titre: 'Section',
          complete: true,
          contenu: '<p>Contenu de la section</p>',
          sousChapitres: [],
        },
      ],
    };
    const modules = [{ code: '01', titre: 'Cours', lecons: [lecon] }];
    const migration = vi.fn();
    const selectionChange = vi.fn();
    workspace.modules = modules;
    workspace.modulesTableDesMatieres = modules;
    workspace.modulesGestionChange.subscribe(migration);
    workspace.selectionCodeChange.subscribe(selectionChange);

    workspace.demanderMigrationTableDesMatieres();

    expect(migration).toHaveBeenCalledOnce();
    const migres = migration.mock.calls[0][0];
    expect(migres).toEqual(modules);
    expect(migres).not.toBe(modules);
    expect(migres[0].lecons[0]).not.toBe(lecon);
    expect(migres[0].lecons[0].sousChapitres![0]).not.toBe(lecon.sousChapitres![0]);
    expect(selectionChange).toHaveBeenCalledWith('01.1.1');
    expect(workspace.vue).toBe('source');
  });

  it('demande confirmation avant de remplacer les sources déjà récupérées', () => {
    workspace.modulesTableDesMatieres = [
      {
        code: '01',
        titre: 'Cours',
        lecons: [{ code: '01.1', titre: 'Page 1', complete: true, contenu: 'Contenu' }],
      },
    ];
    workspace.modulesGestion = [{ code: '02', titre: 'Source existante', lecons: [] }];
    const migration = vi.fn();
    workspace.modulesGestionChange.subscribe(migration);

    workspace.demanderMigrationTableDesMatieres();

    expect(workspace.confirmationMigrationTableOuverte).toBe(true);
    expect(migration).not.toHaveBeenCalled();

    workspace.confirmerMigrationTableDesMatieres();

    expect(workspace.confirmationMigrationTableOuverte).toBe(false);
    expect(migration).toHaveBeenCalledOnce();
  });

  it('ne redirige pas le PDF depuis une sélection dans la table des matières brute', () => {
    const pdfDemandee = vi.fn();
    const selectionChange = vi.fn();
    workspace.pdfDemandee.subscribe(pdfDemandee);
    workspace.selectionCodeChange.subscribe(selectionChange);
    workspace.pdfUrl = 'https://example.com/cours.pdf';
    workspace.modules = [
      {
        code: '01',
        titre: 'Module',
        lecons: [
          {
            code: '01.1',
            titre: 'Chapitre',
            complete: false,
            contenu: '',
            pagePdf: 18,
          },
        ],
      },
    ];

    workspace.selectionnerLecon('01.1');

    expect(selectionChange).toHaveBeenCalledWith('01.1');
    expect(workspace.vue).toBe('editeur');
    expect(pdfDemandee).not.toHaveBeenCalled();
  });

  it('demande une page sans changer la cible ni la sélection courante', () => {
    workspace.selectionCode = '02.1';
    workspace.codeCibleNavigationPdf = '02.1';
    const selectionChange = vi.fn();
    workspace.selectionCodeChange.subscribe(selectionChange);

    workspace.selectionnerPageRognage({ code: '01.1', page: 18 });

    expect(selectionChange).not.toHaveBeenCalled();
    expect(workspace.selectionCode).toBe('02.1');
    expect(workspace.codeCibleNavigationPdf).toBe('02.1');
    expect(workspace.pageNavigationDemandee).toEqual({
      code: '01.1',
      page: 18,
      version: 1,
    });
  });

  it('sélectionner un élément restaure sa plage et quitte l’aperçu d’une page', () => {
    const selectionChange = vi.fn();
    workspace.vue = 'rognage';
    workspace.selectionCode = '02.1';
    workspace.codeCibleNavigationPdf = '02.1';
    workspace.pageNavigationDemandee = { code: '02.1', page: 18, version: 1 };
    workspace.selectionCodeChange.subscribe(selectionChange);

    workspace.selectionnerLecon('01.1');

    expect(workspace.codeCibleNavigationPdf).toBe('02.1');
    expect(workspace.pageNavigationDemandee).toBeNull();
    expect(selectionChange).toHaveBeenCalledWith('01.1');
  });

  it('change le destinataire sans modifier l’élément affiché dans le PDF', () => {
    workspace.vue = 'rognage';
    workspace.selectionCode = '01.1';
    workspace.codeCibleNavigationPdf = '01.1';
    workspace.ciblesRognage = [
      { code: '01.1', titre: 'Source' },
      { code: '02.1', titre: 'Destinataire' },
    ];
    const selectionChange = vi.fn();
    workspace.selectionCodeChange.subscribe(selectionChange);

    workspace.selectionnerCibleRedirection('02.1');

    expect(workspace.codeCibleNavigationPdf).toBe('02.1');
    expect(workspace.selectionCode).toBe('01.1');
    expect(selectionChange).not.toHaveBeenCalled();
  });

  it('reste dans le rognage quand un élément de la structure validée est ajouté', () => {
    const modulesGestionChange = vi.fn();
    workspace.vue = 'rognage';
    workspace.modulesGestionChange.subscribe(modulesGestionChange);
    const modules = [{ code: '01', titre: 'Module', lecons: [] }];

    workspace.recevoirChangementArborescence({
      modules,
      selectionCode: '01.1',
      ouvrirEditeur: true,
    });

    expect(modulesGestionChange).toHaveBeenCalledWith(modules);
    expect(workspace.vue).toBe('rognage');
  });

  it('affiche la structure validée dans l’arborescence de l’éditeur PDF', () => {
    const source = [{ code: 'TOC', titre: 'Table des matières', lecons: [] }];
    const structureValidee = [{ code: '01', titre: 'Module validé', lecons: [] }];
    workspace.modeEditionModulesPdf = true;
    workspace.modules = source;
    workspace.modulesGestion = structureValidee;

    expect(workspace.modulesArborescence).toBe(structureValidee);
    expect(workspace.titreArborescence).toBe('Source retenue');
  });

  it('conserve la table des matières source dans l’arborescence pendant le rognage', () => {
    const modulesSource = [{ code: '01', titre: 'Module source', lecons: [] }];
    workspace.vue = 'rognage';
    workspace.modules = modulesSource;
    workspace.modulesGestion = [{ code: '02', titre: 'Source retenue', lecons: [] }];

    expect(workspace.modulesArborescence).toBe(modulesSource);
    expect(workspace.titreArborescence).toBe('Table des matières');
  });

  it('affiche la table des matières du document sélectionné', () => {
    const fichierA = new File(['PDF A'], 'guide-a.pdf');
    const fichierB = new File(['PDF B'], 'guide-b.pdf');
    workspace.vue = 'source';
    workspace.sourcesDocuments = [
      {
        fichier: fichierA,
        modules: [{ code: '01', titre: 'Introduction', lecons: [] }],
      },
      {
        fichier: fichierB,
        modules: [{ code: '02', titre: 'Pratique', lecons: [] }],
      },
    ];
    workspace.documentSelection = fichierA;

    expect(workspace.modulesArborescence.map((document) => document.titre)).toEqual([
      'guide-a.pdf',
    ]);
    expect(workspace.modulesArborescence.map((document) => document.lecons[0].titre)).toEqual([
      'Introduction',
    ]);
    expect(workspace.nombreModulesArborescence).toBe(1);

    workspace.documentSelection = fichierB;

    expect(workspace.modulesArborescence.map((document) => document.titre)).toEqual([
      'guide-b.pdf',
    ]);
    expect(workspace.modulesArborescence.map((document) => document.lecons[0].titre)).toEqual([
      'Pratique',
    ]);
  });

  it('sélectionne le document associé au chapitre de son arborescence', () => {
    const fichier = new File(['PDF'], 'guide.pdf');
    const documentSelectionne = vi.fn();
    const codeSelectionne = vi.fn();
    workspace.vue = 'source';
    workspace.sourcesDocuments = [
      {
        fichier,
        modules: [{ code: '01', titre: 'Introduction', lecons: [] }],
      },
    ];
    workspace.documentSelectionne.subscribe(documentSelectionne);
    workspace.selectionCodeChange.subscribe(codeSelectionne);
    const chapitreCode = workspace.modulesArborescence[0].lecons[0].code;

    workspace.selectionnerLecon(chapitreCode);

    expect(documentSelectionne).toHaveBeenCalledWith(fichier);
    expect(codeSelectionne).toHaveBeenCalledWith('01');
    expect(workspace.vue).toBe('editeur');
  });

  it('applique les changements d’arborescence PDF à la structure validée', () => {
    const modulesGestionChange = vi.fn();
    const modulesChange = vi.fn();
    const modules = [{ code: '01', titre: 'Module', lecons: [] }];
    workspace.modeEditionModulesPdf = true;
    workspace.modulesGestionChange.subscribe(modulesGestionChange);
    workspace.modulesChange.subscribe(modulesChange);

    workspace.recevoirChangementArborescence({ modules });

    expect(modulesGestionChange).toHaveBeenCalledWith(modules);
    expect(modulesChange).not.toHaveBeenCalled();
  });

  it('ouvre le contenu du premier sous-chapitre d’un parent dans l’éditeur', () => {
    const selectionChange = vi.fn();
    const pdfDemandee = vi.fn();
    workspace.selectionCodeChange.subscribe(selectionChange);
    workspace.pdfDemandee.subscribe(pdfDemandee);
    workspace.pdfUrl = 'https://example.com/cours.pdf';
    workspace.modules = [
      {
        code: '01',
        titre: 'Module',
        lecons: [
          {
            code: '01.1',
            titre: 'Chapitre parent',
            complete: true,
            contenu: 'Texte parent à ignorer',
            sousChapitres: [
              {
                code: '01.1.1',
                titre: 'Sous-chapitre avec contenu',
                complete: true,
                contenu: '<p>Texte extrait</p>',
                pagePdf: 18,
              },
            ],
          },
        ],
      },
    ];

    workspace.selectionnerLecon('01.1');

    expect(selectionChange).toHaveBeenCalledWith('01.1.1');
    expect(workspace.vue).toBe('editeur');
    expect(pdfDemandee).not.toHaveBeenCalled();
  });

  it('conserve la sélection exacte de la leçon dans l’éditeur de rognages', () => {
    const selectionChange = vi.fn();
    workspace.selectionCodeChange.subscribe(selectionChange);
    workspace.modeEditionModulesPdf = true;
    workspace.modulesGestion = [
      {
        code: '01',
        titre: 'Module',
        lecons: [
          {
            code: '01.1',
            titre: 'Chapitre rogné',
            complete: false,
            contenu: '<figure data-rognage="true"></figure>',
          },
        ],
      },
    ];

    workspace.selectionnerLecon('01.1');

    expect(selectionChange).toHaveBeenCalledWith('01.1');
  });

  it('ouvre le contenu extrait de la leçon dans l’éditeur PDF', () => {
    const selectionChange = vi.fn();
    workspace.selectionCodeChange.subscribe(selectionChange);
    workspace.modeEditionModulesPdf = true;
    workspace.modulesGestion = [
      {
        code: '01',
        titre: 'Module',
        lecons: [
          {
            code: '01.1',
            titre: 'Chapitre extrait',
            complete: true,
            contenu: '<p>Texte extrait du PDF</p>',
          },
        ],
      },
    ];

    workspace.selectionnerLecon('01.1');

    expect(selectionChange).toHaveBeenCalledWith('01.1');
  });

  it('préserve le destinataire choisi au retour dans le rognage', () => {
    const preparerRognage = vi.fn();
    workspace.preparerRognage.subscribe(preparerRognage);
    workspace.peutRognerPdf = true;
    workspace.fichierSourceExtrait = new File(['pdf'], 'source.pdf', { type: 'application/pdf' });
    workspace.vue = 'editeur';
    workspace.selectionCode = '02.1';
    workspace.codeCibleNavigationPdf = '01.1';
    workspace.ciblesRognage = [
      { code: '01.1', titre: 'Première cible' },
      { code: '02.1', titre: 'Cible sélectionnée dans l’éditeur' },
    ];

    workspace.retournerAuRognage();

    expect(workspace.vue).toBe('rognage');
    expect(workspace.codeCibleNavigationPdf).toBe('01.1');
    expect(preparerRognage).not.toHaveBeenCalled();
  });

  it('ouvre explicitement l’éditeur après la sauvegarde des rognages', () => {
    workspace.vue = 'rognage';
    workspace.versionOuvertureEditeur = 1;

    workspace.ngOnChanges({
      versionOuvertureEditeur: new SimpleChange(0, 1, false),
    });

    expect(workspace.vue).toBe('editeur');
  });

  it('ouvre l’éditeur DOCX sur les feuilles de la structure validée', () => {
    workspace.modules = [
      {
        code: 'TOC',
        titre: 'Table des matières',
        lecons: [{ code: 'TOC.1', titre: 'Titre source', complete: false, contenu: '' }],
      },
    ];
    workspace.modulesGestion = [
      {
        code: '01',
        titre: 'Module validé',
        lecons: [
          {
            code: '01.1',
            titre: 'Chapitre validé',
            complete: true,
            contenu: '<p>Texte extrait du DOCX</p>',
          },
        ],
      },
    ];
    workspace.selectionCode = '01.1';
    workspace.modeEditionDocx = true;
    workspace.ngOnChanges({
      modeEditionDocx: new SimpleChange(false, true, false),
    });

    expect(workspace.vue).toBe('editeur');
    expect(workspace.leconSelectionnee?.code).toBe('01.1');
    expect(workspace.leconSelectionnee?.contenu).toContain('Texte extrait du DOCX');
  });

  it('transmet les changements d’arborescence et leur sélection', () => {
    const modulesChange = vi.fn();
    const selectionChange = vi.fn();
    const modules: ModuleCours[] = [{ code: '01', titre: 'Module', lecons: [] }];
    workspace.modulesChange.subscribe(modulesChange);
    workspace.selectionCodeChange.subscribe(selectionChange);

    workspace.recevoirChangementArborescence({
      modules,
      selectionCode: '01',
      ouvrirEditeur: true,
    });

    expect(modulesChange).toHaveBeenCalledWith({
      modules,
      selectionCode: '01',
      ouvrirEditeur: true,
    });
    expect(selectionChange).toHaveBeenCalledWith('01');
    expect(workspace.vue).toBe('editeur');
  });

  it('ouvre la source documentaire et transmet le fichier sélectionné', () => {
    const documentSelectionne = vi.fn();
    const fichier = new File(['pdf'], 'cours.pdf', { type: 'application/pdf' });
    workspace.documentSelectionne.subscribe(documentSelectionne);
    workspace.vue = 'editeur';

    workspace.selectionnerDocument(fichier);

    expect(workspace.vue).toBe('source');
    expect(documentSelectionne).toHaveBeenCalledWith(fichier);
  });

  it('revient au choix du document source sans remplacer le fichier avant sélection', () => {
    const retourImportDocument = vi.fn();
    const documentSelectionne = vi.fn();
    workspace.vue = 'editeur';
    workspace.retourImportDocument.subscribe(retourImportDocument);
    workspace.documentSelectionne.subscribe(documentSelectionne);

    workspace.retournerAImportDocument();

    expect(workspace.vue).toBe('source');
    expect(retourImportDocument).toHaveBeenCalledOnce();
    expect(documentSelectionne).not.toHaveBeenCalled();
  });

  it('conserve la vue source après le chargement de l’aperçu DOCX pour permettre son import', () => {
    const documentApercuChange = vi.fn();
    const fichier = new File(['docx'], 'cours.docx');
    workspace.documentApercuChange.subscribe(documentApercuChange);
    workspace.vue = 'source';

    workspace.recevoirDocument(fichier);

    expect(documentApercuChange).toHaveBeenCalledWith(fichier);
    expect(workspace.vue).toBe('source');
  });

  it('enregistre depuis la source sans ouvrir le rognage', () => {
    const preparerRognage = vi.fn();
    const sauvegardeDemandee = vi.fn();
    const sauvegardePdfDirecteDemandee = vi.fn();
    const structureValidee = vi.fn();
    workspace.preparerRognage.subscribe(preparerRognage);
    workspace.sauvegardeDemandee.subscribe(sauvegardeDemandee);
    workspace.sauvegardePdfDirecteDemandee.subscribe(sauvegardePdfDirecteDemandee);
    workspace.structureValidee.subscribe(structureValidee);
    workspace.documentSelection = new File(['pdf'], 'cours.pdf', { type: 'application/pdf' });
    workspace.peutRognerPdf = true;
    workspace.modulesGestion = [
      {
        code: '01',
        titre: 'Module',
        lecons: [{ code: '01.1', titre: 'Chapitre', contenu: '', complete: false }],
      },
    ];

    workspace.enregistrerDepuisStructure();

    expect(workspace.vue).toBe('source');
    expect(preparerRognage).not.toHaveBeenCalled();
    expect(structureValidee).not.toHaveBeenCalled();
    expect(sauvegardeDemandee).not.toHaveBeenCalled();
    expect(sauvegardePdfDirecteDemandee).toHaveBeenCalledOnce();
  });

  it('ouvre le rognage uniquement après la demande de modification', () => {
    const fichier = new File(['pdf'], 'cours.pdf', { type: 'application/pdf' });
    workspace.documentSelection = fichier;
    workspace.fichierSourceExtrait = fichier;
    workspace.peutRognerPdf = true;

    workspace.retournerAuRognage();

    expect(workspace.vue).toBe('rognage');
  });

  it('enregistre directement la structure d’un cours PDF existant depuis la source', () => {
    const preparerRognage = vi.fn();
    const sauvegardeDemandee = vi.fn();
    const sauvegardePdfDirecteDemandee = vi.fn();
    workspace.courseId = 'course-existing';
    workspace.peutRognerPdf = true;
    workspace.modulesGestion = [
      {
        code: '01',
        titre: 'Module',
        lecons: [{ code: '01.1', titre: 'Chapitre', contenu: '', complete: false }],
      },
    ];
    workspace.preparerRognage.subscribe(preparerRognage);
    workspace.sauvegardeDemandee.subscribe(sauvegardeDemandee);
    workspace.sauvegardePdfDirecteDemandee.subscribe(sauvegardePdfDirecteDemandee);

    workspace.enregistrerDepuisStructure();

    expect(workspace.vue).toBe('source');
    expect(preparerRognage).not.toHaveBeenCalled();
    expect(sauvegardeDemandee).not.toHaveBeenCalled();
    expect(sauvegardePdfDirecteDemandee).toHaveBeenCalledOnce();
  });

  it('retourne à la structure sans quitter le workspace', () => {
    workspace.vue = 'rognage';

    workspace.retournerStructure();

    expect(workspace.vue).toBe('source');
  });

  it('bloque la sauvegarde sans module ou chapitre', () => {
    const sauvegardeDemandee = vi.fn();
    const structureValidee = vi.fn();
    workspace.sauvegardeDemandee.subscribe(sauvegardeDemandee);
    workspace.structureValidee.subscribe(structureValidee);

    workspace.enregistrerDepuisStructure();

    expect(sauvegardeDemandee).not.toHaveBeenCalled();
    expect(structureValidee).not.toHaveBeenCalled();
  });

  it('n’active pas la sauvegarde avec un plan importé mais aucune structure déposée', () => {
    workspace.modules = [
      {
        code: '01',
        titre: 'Module importé',
        lecons: [{ code: '01.1', titre: 'Chapitre importé', contenu: '', complete: false }],
      },
    ];
    workspace.modulesGestion = [];

    expect(workspace.structureSuffisante).toBe(false);
  });
});
