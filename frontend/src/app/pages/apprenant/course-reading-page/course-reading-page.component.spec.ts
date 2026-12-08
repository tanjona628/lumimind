import '@angular/compiler';
import { ChangeDetectorRef } from '@angular/core';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { Course } from '../../../services/api/api.services';
import { CourseReadingPageComponent } from './course-reading-page.component';

describe('CourseReadingPageComponent', () => {
  function creerComposant() {
    const course: Course = {
      id: 'course-manual',
      titre: 'Sécurité des équipements',
      processus_id: 'process-1',
      ligne_id: null,
      plan_id: null,
      fonction_id: null,
      statut: 'PUBLIE',
      cree_par: 'manager-1',
      cree_le: '2026-01-01T00:00:00Z',
      documents: [],
      modules: [
        {
          id: 'module-1',
          cours_id: 'course-manual',
          titre: 'Module 01',
          ordre: 1,
          lecons: [
            {
              id: 'chapter-1',
              cours_id: 'course-manual',
              titre: 'Chapitre 1',
              ordre: 1,
              statut: 'PUBLIE',
              sous_chapitres: [
                {
                  id: 'lesson-1',
                  cours_id: 'course-manual',
                  titre: 'Première leçon',
                  ordre: 1,
                  statut: 'PUBLIE',
                  contenu_texte: '<p>Contenu 1</p>',
                },
                {
                  id: 'lesson-2',
                  cours_id: 'course-manual',
                  titre: 'Deuxième leçon',
                  ordre: 2,
                  statut: 'PUBLIE',
                  contenu_texte: '<p>Contenu 2</p>',
                },
              ],
            },
          ],
        },
      ],
    };
    const api = {
      getCourse: vi.fn(() => of(course)),
      recordCourseConsultation: vi.fn(() => of(undefined)),
    };
    const route = { snapshot: { paramMap: { get: () => course.id } } };
    const component = new CourseReadingPageComponent(
      route as never,
      { navigate: vi.fn() } as never,
      api as never,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
    );
    component.ngOnInit();
    return component;
  }

  it('builds a real hierarchical outline and tracks opened lessons', () => {
    const component = creerComposant();

    expect(component.sommaireVisible.map((item) => item.titre)).toEqual([
      'Module 01',
      'Chapitre 1',
      'Première leçon',
      'Deuxième leçon',
    ]);
    expect(component.selectionCode).toBe('lesson-1');
    expect(component.nombreLeconsConsultees).toBe(1);
    expect(component.nombreLeconsTerminales).toBe(2);
    expect(component.progressionLecture).toBe(50);

    const nextLesson = component.sommaireManuel.find((item) => item.code === 'lesson-2');
    expect(nextLesson).toBeDefined();
    component.activerSommaire(nextLesson!);

    expect(component.selectionCode).toBe('lesson-2');
    expect(component.nombreLeconsConsultees).toBe(2);
    expect(component.progressionLecture).toBe(100);
  });

  it('collapses a parent node without losing the selected lesson', () => {
    const component = creerComposant();

    component.activerSommaire(component.sommaireManuel[0]);

    expect(component.sommaireVisible.map((item) => item.code)).toEqual(['module-1']);
    expect(component.selectionCode).toBe('lesson-1');
  });

  it('returns managers to the consignes submenu instead of the standalone learner page', () => {
    const navigate = vi.fn();
    const route = {
      snapshot: {
        queryParamMap: {
          get: (name: string) => (name === 'retour' ? 'admin' : null),
        },
      },
    };
    const component = new CourseReadingPageComponent(
      route as never,
      { navigate } as never,
      {} as never,
      { markForCheck: vi.fn() } as never,
    );

    component.retourAuxCours();

    expect(navigate).toHaveBeenCalledWith(['/admin'], {
      state: { menuActif: 'Mes consignes & QCM' },
    });
  });
});
