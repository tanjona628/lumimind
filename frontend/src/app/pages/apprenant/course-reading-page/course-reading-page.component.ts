import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize, take } from 'rxjs';

import { CourseModule, Lesson } from '../../../core/models/cours.model';
import { EditeurComponent } from '../../manager/creation-cours/components/editeur/editeur.component';
import { LeconCours, ModuleCours, leconsTerminales } from '../../manager/creation-cours/creation-cours.models';
import { ApiService, Course } from '../../../services/api/api.services';
import { CourseDocumentReaderComponent } from '../course-document-reader/course-document-reader.component';

interface SommaireItem {
  code: string;
  titre: string;
  profondeur: number;
  type: 'module' | 'lecon';
  parentCode: string | null;
  extensible: boolean;
  selectionnable: boolean;
  codesTerminaux: string[];
  pagePdf?: number;
}

@Component({
  selector: 'app-course-reading-page',
  standalone: true,
  imports: [CommonModule, CourseDocumentReaderComponent, EditeurComponent],
  templateUrl: './course-reading-page.component.html',
  styleUrl: './course-reading-page.component.css',
})
export class CourseReadingPageComponent implements OnInit {
  course: Course | null = null;
  chargement = true;
  erreur = '';
  erreurSuivi = '';
  coursManuel = false;
  modulesManuels: ModuleCours[] = [];
  selectionCode = '';
  sommaireManuel: SommaireItem[] = [];
  private readonly sommaireDeplie = new Set<string>();
  private readonly leconsConsultees = new Set<string>();

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly api: ApiService,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    const courseId = this.route.snapshot.paramMap.get('courseId');
    if (!courseId) {
      void this.router.navigate(['/apprenant']);
      return;
    }

    this.api
      .getCourse(courseId)
      .pipe(
        take(1),
        finalize(() => {
          this.chargement = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (course) => {
          this.course = course;
          this.coursManuel = this.estCoursManuel(course);
          this.modulesManuels = this.adapterModules(course.modules ?? []);
          this.sommaireManuel = this.creerSommaire(this.modulesManuels);
          this.selectionCode = this.premiereSelectionManuelle(this.modulesManuels);
          if (this.selectionCode) this.leconsConsultees.add(this.selectionCode);
          this.api
            .recordCourseConsultation(course.id)
            .pipe(take(1))
            .subscribe({
              error: (error) => {
                this.erreurSuivi =
                  error.error?.detail ?? 'La consultation des consignes n’a pas pu être enregistrée.';
                this.cdr.markForCheck();
              },
            });
          this.cdr.markForCheck();
        },
        error: (error) => {
          this.erreur =
            error.error?.detail ??
            'Impossible de charger ces consignes. Vérifiez vos accès puis réessayez.';
          this.cdr.markForCheck();
        },
      });
  }

  retourAuxCours(): void {
    const espaceRetour = this.route.snapshot.queryParamMap?.get('retour');
    if (espaceRetour === 'admin' || espaceRetour === 'manager') {
      void this.router.navigate([`/${espaceRetour}`], {
        state: { menuActif: 'Mes consignes & QCM' },
      });
      return;
    }

    void this.router.navigate(['/apprenant']);
  }

  selectionnerLecon(code: string): void {
    if (!this.sommaireManuel.some((item) => item.code === code && item.selectionnable)) return;
    this.selectionCode = code;
    this.leconsConsultees.add(code);
  }

  activerSommaire(item: SommaireItem): void {
    if (item.extensible) {
      if (this.sommaireDeplie.has(item.code)) this.sommaireDeplie.delete(item.code);
      else this.sommaireDeplie.add(item.code);
      return;
    }
    if (item.selectionnable) this.selectionnerLecon(item.code);
  }

  estSommaireDeplie(code: string): boolean {
    return this.sommaireDeplie.has(code);
  }

  estLeconConsultee(item: SommaireItem): boolean {
    return item.codesTerminaux.length > 0 &&
      item.codesTerminaux.every((code) => this.leconsConsultees.has(code));
  }

  get sommaireVisible(): SommaireItem[] {
    return this.sommaireManuel.filter((item) => {
      let parentCode = item.parentCode;
      while (parentCode) {
        if (!this.sommaireDeplie.has(parentCode)) return false;
        parentCode =
          this.sommaireManuel.find((parent) => parent.code === parentCode)?.parentCode ?? null;
      }
      return true;
    });
  }

  get nombreLeconsTerminales(): number {
    return this.sommaireManuel.filter((item) => item.selectionnable).length;
  }

  get nombreLeconsConsultees(): number {
    return this.sommaireManuel.filter(
      (item) => item.selectionnable && this.leconsConsultees.has(item.code),
    ).length;
  }

  get progressionLecture(): number {
    return this.nombreLeconsTerminales
      ? Math.round((this.nombreLeconsConsultees / this.nombreLeconsTerminales) * 100)
      : 0;
  }

  private estCoursManuel(course: Course): boolean {
    return (
      !!course.modules?.length &&
      !course.documents?.length &&
      !course.pdf_url &&
      !course.docx_url &&
      !course.pptx_url &&
      !course.xlsx_url
    );
  }

  private adapterModules(modules: CourseModule[]): ModuleCours[] {
    return modules.map((module) => ({
      id: module.id,
      code: module.id,
      titre: module.titre,
      contenu: module.contenu_texte ?? '',
      pagePdf: module.page_pdf ?? undefined,
      pagePdfFin: module.page_pdf_fin ?? undefined,
      lecons: this.adapterLecons(module.lecons ?? [], module.id),
    }));
  }

  private adapterLecons(lecons: Lesson[], parentCode: string): LeconCours[] {
    return lecons.map((lecon, index) => {
      const code = lecon.id || `${parentCode}.${index + 1}`;
      return {
        id: lecon.id,
        code,
        titre: lecon.titre,
        complete: !!lecon.contenu_texte?.trim(),
        contenu: lecon.contenu_texte ?? '',
        pagePdf: lecon.page_pdf ?? undefined,
        pagePdfFin: lecon.page_pdf_fin ?? undefined,
        sousChapitres: this.adapterLecons(lecon.sous_chapitres ?? [], code),
      };
    });
  }

  private premiereSelectionManuelle(modules: ModuleCours[]): string {
    for (const module of modules) {
      if (!module.lecons.length) return module.code;
      const premiereLecon = leconsTerminales(module.lecons)[0];
      if (premiereLecon) return premiereLecon.code;
    }
    return '';
  }

  private creerSommaire(modules: ModuleCours[]): SommaireItem[] {
    this.sommaireDeplie.clear();
    const items: SommaireItem[] = [];
    for (const module of modules) {
      const codesTerminaux = module.lecons.length
        ? this.codesTerminaux(module.lecons)
        : [module.code];
      items.push({
        code: module.code,
        titre: module.titre,
        profondeur: 0,
        type: 'module',
        parentCode: null,
        extensible: module.lecons.length > 0,
        selectionnable: module.lecons.length === 0,
        codesTerminaux,
        pagePdf: module.pagePdf,
      });
      if (module.lecons.length) {
        this.sommaireDeplie.add(module.code);
        this.ajouterLeconsAuSommaire(module.lecons, module.code, 1, items);
      }
    }
    return items;
  }

  private ajouterLeconsAuSommaire(
    lecons: LeconCours[],
    parentCode: string,
    profondeur: number,
    items: SommaireItem[],
  ): void {
    for (const lecon of lecons) {
      const enfants = lecon.sousChapitres ?? [];
      const codesTerminaux = enfants.length ? this.codesTerminaux(enfants) : [lecon.code];
      items.push({
        code: lecon.code,
        titre: lecon.titre,
        profondeur,
        type: 'lecon',
        parentCode,
        extensible: enfants.length > 0,
        selectionnable: enfants.length === 0,
        codesTerminaux,
        pagePdf: lecon.pagePdf,
      });
      if (enfants.length) {
        this.sommaireDeplie.add(lecon.code);
        this.ajouterLeconsAuSommaire(enfants, lecon.code, profondeur + 1, items);
      }
    }
  }

  private codesTerminaux(lecons: LeconCours[]): string[] {
    return lecons.flatMap((lecon) =>
      lecon.sousChapitres?.length
        ? this.codesTerminaux(lecon.sousChapitres)
        : [lecon.code],
    );
  }
}
