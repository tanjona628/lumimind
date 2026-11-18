import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiService } from '../../../services/api/api.services';
import { CoursCatalogue } from './cours-catalogue.facade';
import { CoursPage } from './cours.page';

describe('CoursPage', () => {
  let component: CoursPage;
  let fixture: ComponentFixture<CoursPage>;
  let api: ApiService;

  beforeEach(async () => {
    const apiMock = {
      getCourses: vi.fn(() => of([])),
      getQuizzes: vi.fn(() => of([{ id: 'quiz-1', cours_id: 'c1' }])),
      deleteCourse: vi.fn(() => of({ message: 'Cours supprimé' })),
      getProcessus: vi.fn(() => of([
        { id: 'p1', label: 'Processus production' },
        { id: 'p2', label: 'Processus support' },
      ])),
      getLignesProduction: vi.fn(() => of([
        { id: 'l1', label: 'Ligne A' },
        { id: 'l2', label: 'Ligne B' },
      ])),
      getPlans: vi.fn(() => of([{ id: 'pl1', label: 'Plan 1' }])),
      getFonctions: vi.fn(() => of([{ id: 'f1', label: 'Fonction 1' }])),
    };

    await TestBed.configureTestingModule({
      imports: [CoursPage],
      providers: [
        {
          provide: ApiService,
          useValue: apiMock,
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CoursPage);
    component = fixture.componentInstance;
    api = TestBed.inject(ApiService);
    await fixture.whenStable();
  });

  it('deletes a course even when it has associated quizzes', () => {
    const course = { id: 'c1', titre: 'Cours avec quiz' } as any;
    component.chargerQuizsCours();
    component.demanderSuppression(course);
    component.confirmerSuppression();

    expect(api.deleteCourse).toHaveBeenCalledWith('c1');
    expect(component.coursASupprimer).toBeNull();
  });

  it('opens the course quiz list before starting a new quiz', () => {
    vi.spyOn(api, 'getQuizzes').mockReturnValue(
      of([
        {
          id: 'quiz-1',
          titre: 'Quiz du cours',
          description: '',
          cours_id: 'c1',
          module_id: 'module-1',
          questions: [
            {
              enonce: 'Question 1',
              type_question: 'QCM',
              propositions: ['A', 'B'],
              reponse_correcte: 'A',
              points: 1,
            },
            {
              enonce: 'Question 2',
              type_question: 'QCM',
              propositions: ['C', 'D'],
              reponse_correcte: 'C',
              points: 1,
            },
          ],
          niveau: 'INTERMEDIAIRE',
          langue: 'fr',
          statut: 'BROUILLON',
          cree_par: 'manager-1',
          cree_le: '2026-11-13T00:00:00Z',
        },
        {
          id: 'course-quiz-1',
          titre: 'Quiz complet',
          description: '',
          cours_id: 'c1',
          module_id: null,
          questions: [
            {
              enonce: 'Question générale',
              type_question: 'QCM',
              propositions: ['A', 'B'],
              reponse_correcte: 'A',
              points: 1,
            },
          ],
          niveau: 'INTERMEDIAIRE',
          langue: 'fr',
          statut: 'BROUILLON',
          cree_par: 'manager-1',
          cree_le: '2026-11-13T00:00:00Z',
        },
      ]),
    );
    const course = {
      id: 'c1',
      titre: 'Cours test',
      description: '',
      statut: 'BROUILLON',
      categorie: '',
      ligneId: '',
      planId: '',
      fonctionId: '',
      processusLabel: '',
      ligneLabel: '',
      planLabel: '',
      fonctionLabel: '',
      duree: '',
      objectifs: [],
      modules: [],
      image: '',
      courseModules: [],
    } satisfies CoursCatalogue;
    component.selectedCourse = course;

    component.chargerQuizsCours();

    expect(component.nombreQuestionsCours('c1')).toBe(2);
    expect(component.nombreQuiz('c1')).toBe(1);
    expect(component.nombreElementsAssocies('c1')).toBe(2);
    component.ouvrirBanqueQuestionsCours();
    expect(component.quizsDuCoursOuverts).toBe(true);
    expect(component.demarrerCreationQuizInitiale).toBe(false);

    component.fermerQuizsCours();
    component.selectedCourse = course;
    vi.mocked(api.getQuizzes).mockReturnValue(of([]));
    component.ouvrirCreationQuizCours();

    expect(component.demarrerCreationQuizInitiale).toBe(false);
    expect(component.modeQuestionsCours).toBe('quiz');
  });

  it('filters courses by selected PLPF process', () => {
    component.cours.set([
      { id: 'c1', titre: 'Cours production', description: '', statut: 'BROUILLON', categorie: 'p1', ligneId: 'l1', planId: 'pl1', fonctionId: 'f1', processusLabel: 'Production', ligneLabel: 'Ligne A', planLabel: 'Plan 1', fonctionLabel: 'Fonction 1', duree: '', objectifs: [], modules: [], image: '' },
      { id: 'c2', titre: 'Cours support', description: '', statut: 'BROUILLON', categorie: 'p2', ligneId: 'l2', planId: '', fonctionId: '', processusLabel: 'Support', ligneLabel: 'Ligne B', planLabel: '', fonctionLabel: '', duree: '', objectifs: [], modules: [], image: '' },
    ]);

    component.filtreProcessus = 'p1';

    expect(component.coursFiltres.map((cours) => cours.id)).toEqual(['c1']);
  });

  it('filters courses by ligne, plan and fonction', () => {
    component.cours.set([
      { id: 'c1', titre: 'Cours ligne A', description: '', statut: 'BROUILLON', categorie: 'p1', ligneId: 'l1', planId: 'pl1', fonctionId: 'f1', processusLabel: 'Production', ligneLabel: 'Ligne A', planLabel: 'Plan 1', fonctionLabel: 'Fonction 1', duree: '', objectifs: [], modules: [], image: '' },
      { id: 'c2', titre: 'Cours ligne B', description: '', statut: 'BROUILLON', categorie: 'p1', ligneId: 'l2', planId: '', fonctionId: '', processusLabel: 'Production', ligneLabel: 'Ligne B', planLabel: '', fonctionLabel: '', duree: '', objectifs: [], modules: [], image: '' },
    ]);

    component.filtreProcessus = 'p1';
    component.filtreLigne = 'l2';

    expect(component.coursFiltres.map((cours) => cours.id)).toEqual(['c2']);
  });

  it('resets the deeper PLPF filters when the process changes', () => {
    component.filtreProcessus = 'p1';
    component.filtreLigne = 'l1';
    component.filtrePlan = 'pl1';
    component.filtreFonction = 'f1';

    component.onFiltreProcessusChange('p2');

    expect(component.filtreLigne).toBe('');
    expect(component.filtrePlan).toBe('');
    expect(component.filtreFonction).toBe('');
  });

  it('keeps a user-visible search field in the PLPF selector', () => {
    const selection = fixture.nativeElement.querySelector('app-plpf-select');

    expect(selection).not.toBeNull();
    expect(selection.getAttribute('placeholder')).toBe('Sélectionner un processus');
  });
});
