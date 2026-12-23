import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { forkJoin, from, map, Observable, switchMap, tap, throwError, catchError } from 'rxjs';

import {
  ApiService,
  CourseQuizPendingParticipant,
  CourseQuizTrackingParticipant,
  Quiz,
} from '../../../services/api/api.services';
import type { CoursCatalogue } from './cours-catalogue.facade';
import { remplirModele, Resultat } from './export-qcm';

const DETAIL_TEMPLATE_URL = 'export/export_detaille.xlsx';

export type CourseDetailExportCourse = Pick<CoursCatalogue, 'id' | 'titre' | 'processusLabel'>;
export type CourseDetailExportQuiz = Pick<Quiz, 'id' | 'titre' | 'questions' | 'settings'>;

export function acceptedThresholdForQuiz(quiz: CourseDetailExportQuiz): number {
  const maxGrade = Number(quiz.settings?.maxScore ?? 20);
  const configuredThreshold = quiz.settings?.passingScore;
  const passingScore =
    configuredThreshold === undefined || configuredThreshold === null
      ? (maxGrade * Number(quiz.settings?.passingGrade ?? 50)) / 100
      : Number(configuredThreshold);
  if (
    !Number.isFinite(maxGrade) ||
    maxGrade <= 0 ||
    !Number.isFinite(passingScore) ||
    passingScore < 0 ||
    passingScore > maxGrade
  ) {
    throw new Error('La note seuil accepté du QCM est invalide.');
  }
  return passingScore;
}

function convertirMatricule(matricule: string): number {
  const trimmed = matricule.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`Le matricule « ${matricule} » doit être numérique pour l’export Excel.`);
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value > 999_999_999_999_999) {
    throw new Error(`Le matricule « ${matricule} » dépasse la précision numérique d’Excel.`);
  }
  return value;
}

function formaterDate(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formaterDuree(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '';
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainingSeconds = safeSeconds % 60;
  return [hours, minutes, remainingSeconds].map((part) => String(part).padStart(2, '0')).join(':');
}

export function convertirResultats(
  course: CourseDetailExportCourse,
  quiz: CourseDetailExportQuiz,
  participants: CourseQuizTrackingParticipant[],
  pendingParticipants: CourseQuizPendingParticipant[],
): Resultat[] {
  const total = Number(quiz.settings?.maxScore ?? 20);
  const seuil = acceptedThresholdForQuiz(quiz);
  const nombreQuestions = quiz.questions.length;

  const participantRows = participants.map((participant): Resultat => {
    if (participant.questions.length !== nombreQuestions) {
      throw new Error(
        'Le nombre de questions dans les réponses ne correspond pas au nombre de questions du QCM.',
      );
    }
    return {
      cours: course.titre,
      qcm: quiz.titre,
      processus: course.processusLabel,
      matricule: convertirMatricule(participant.matricule),
      nom: participant.nom_complet,
      dateDebut: formaterDate(participant.demarree_le),
      dateFin: formaterDate(participant.soumise_le),
      duree: formaterDuree(participant.temps_utilise_secondes),
      statut: 'Terminé',
      noteQcm: total,
      seuil,
      total: Math.round(((participant.note_sur_20 * total) / 20) * 100) / 100,
      questions: participant.questions.map((question) => question.points_obtenus ?? 0),
    };
  });

  const pendingRows = pendingParticipants.map((participant): Resultat => ({
    cours: course.titre,
    qcm: quiz.titre,
    processus: course.processusLabel,
    matricule: convertirMatricule(participant.matricule),
    nom: participant.nom_complet,
    dateDebut: '',
    dateFin: '',
    duree: '',
    statut: 'En attente',
    noteQcm: total,
    seuil,
    total: 0,
    questions: Array.from({ length: nombreQuestions }, () => 0),
  }));

  return [...participantRows, ...pendingRows];
}

function normalizeExportError(error: unknown): Error {
  if (error instanceof HttpErrorResponse && error.status === 404) {
    return new Error('Le modèle Excel d’export détaillé est introuvable.');
  }
  if (error instanceof Error) return error;
  return new Error('Impossible de générer le fichier Excel détaillé.');
}

@Injectable({ providedIn: 'root' })
export class CourseDetailExportService {
  private readonly document = inject(DOCUMENT);

  constructor(
    private readonly api: ApiService,
    private readonly http: HttpClient,
  ) {}

  export(
    course: CourseDetailExportCourse,
    quiz: CourseDetailExportQuiz,
    cycleId?: string,
  ): Observable<void> {
    const templateUrl = new URL(DETAIL_TEMPLATE_URL, this.document.baseURI).toString();
    return forkJoin({
      participants: this.api.getCourseQuizTrackingParticipants(course.id, quiz.id, cycleId),
      pendingParticipants: this.api.getCourseQuizPendingParticipants(course.id, quiz.id, cycleId),
    }).pipe(
      switchMap(({ participants, pendingParticipants }) => {
        const results = convertirResultats(course, quiz, participants, pendingParticipants);
        if (results.length < 2) {
          throw new Error('Il faut au moins 2 participants pour créer l’export Excel.');
        }
        if (quiz.questions.length < 1) {
          throw new Error('Il faut au moins 1 question pour créer l’export Excel.');
        }
        if (results.filter((result) => result.statut !== 'En attente').length < 2) {
          throw new Error('Il faut au moins 2 participants pour créer l’export Excel.');
        }
        return this.http
          .get(templateUrl, { responseType: 'arraybuffer' })
          .pipe(switchMap((template) => from(remplirModele(template, results))));
      }),
      tap((workbook) => this.download(workbook, course.titre, quiz.titre)),
      map(() => undefined),
      catchError((error: unknown) => throwError(() => normalizeExportError(error))),
    );
  }

  private download(workbook: Uint8Array, courseTitle: string, quizTitle: string): void {
    const browser = this.document.defaultView;
    if (!browser) {
      throw new Error('Le téléchargement Excel est indisponible dans cet environnement.');
    }

    const blobData = new ArrayBuffer(workbook.byteLength);
    new Uint8Array(blobData).set(workbook);
    const objectUrl = browser.URL.createObjectURL(
      new Blob([blobData], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    );
    const safeTitle = courseTitle.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim();
    const safeQuizTitle = quizTitle.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim();
    const link = this.document.createElement('a');
    link.href = objectUrl;
    link.download = `export détaillé - ${safeTitle || 'cours'} - ${safeQuizTitle || 'qcm'}.xlsx`;
    this.document.body.appendChild(link);
    link.click();
    link.remove();
    browser.setTimeout(() => browser.URL.revokeObjectURL(objectUrl), 0);
  }
}
