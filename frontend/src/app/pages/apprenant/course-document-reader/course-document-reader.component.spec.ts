import '@angular/compiler';
import { ChangeDetectorRef, SimpleChange } from '@angular/core';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ApiService, Course, CourseDocument } from '../../../services/api/api.services';
import { PptxViewerLoaderService } from '../../../shared/pptx-viewer-loader.service';
import { CreationCoursDocumentService } from '../../manager/creation-cours/services/documents/creation-cours-document.service';
import { CourseDocumentReaderComponent } from './course-document-reader.component';

describe('CourseDocumentReaderComponent', () => {
  it('switches document content and its table of contents independently', () => {
    const firstDocument: CourseDocument = {
      id: 'document-1',
      nom: 'guide-a.pdf',
      format: 'pdf',
      ordre: 1,
      url: '/documents/document-1',
      source_modules: [
        {
          titre: 'Introduction A',
          ordre: 1,
          lecons: [{ titre: 'Chapitre A', sous_chapitres: [] }],
        },
      ],
    };
    const secondDocument: CourseDocument = {
      id: 'document-2',
      nom: 'guide-b.pdf',
      format: 'pdf',
      ordre: 2,
      url: '/documents/document-2',
      source_modules: [
        {
          titre: 'Introduction B',
          ordre: 1,
          lecons: [{ titre: 'Chapitre B', sous_chapitres: [] }],
        },
      ],
    };
    const course = {
      id: 'course-1',
      titre: 'Formation',
      documents: [firstDocument, secondDocument],
    } as Course;
    const getCourseDocumentById = vi.fn((_courseId: string, _documentId: string) =>
      of(new Blob(['%PDF-1.7'], { type: 'application/pdf' })),
    );
    const api = { getCourseDocumentById } as unknown as ApiService;
    const reader = new CourseDocumentReaderComponent(
      api,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
      { preload: vi.fn() } as unknown as PptxViewerLoaderService,
      { extrairePlanExcel: vi.fn() } as unknown as CreationCoursDocumentService,
    );
    reader.course = course;

    reader.ngOnChanges({ course: new SimpleChange(null, course, true) });
    expect(reader.documentSelectionne?.id).toBe('document-1');
    expect(reader.modulesDocument(firstDocument).map((module) => module.titre)).toEqual([
      'Introduction A',
    ]);

    reader.selectionnerDocumentParId(secondDocument.id);

    expect(reader.documentSelectionne?.id).toBe('document-2');
    expect(reader.modulesDocument(secondDocument).map((module) => module.titre)).toEqual([
      'Introduction B',
    ]);
    expect(getCourseDocumentById.mock.calls.map(([, documentId]) => documentId)).toEqual([
      'document-1',
      'document-2',
    ]);
  });

  it('builds a table of contents from an Excel document without source modules', async () => {
    const document: CourseDocument = {
      id: 'document-xlsx',
      nom: 'support.xlsx',
      format: 'xlsx',
      ordre: 1,
      url: '/documents/document-xlsx',
      source_modules: [],
    };
    const course = {
      id: 'course-1',
      titre: 'Formation',
      documents: [document],
    } as Course;
    const api = {
      getCourseDocumentById: vi.fn(() => of(new Blob(['workbook']))),
    } as unknown as ApiService;
    const documentService = {
      extrairePlanExcel: vi.fn().mockResolvedValue([
        {
          titre: 'support',
          lecons: [{ titre: 'Introduction' }, { titre: 'Exercices' }],
        },
      ]),
    } as unknown as CreationCoursDocumentService;
    const reader = new CourseDocumentReaderComponent(
      api,
      { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
      { preload: vi.fn() } as unknown as PptxViewerLoaderService,
      documentService,
    );
    reader.course = course;

    reader.ngOnChanges({ course: new SimpleChange(null, course, true) });
    await vi.waitFor(() =>
      expect(reader.modulesDocument(document).map((module) => module.titre)).toEqual(['support']),
    );
    expect(
      reader.lecons(reader.modulesDocument(document)[0]).map((lesson) => lesson.titre),
    ).toEqual(['Introduction', 'Exercices']);
  });
});
