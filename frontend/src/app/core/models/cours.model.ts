export interface CourseModule {
  id: string;
  cours_id: string;
  titre: string;
  ordre: number;
  page_pdf?: number | null;
  page_pdf_fin?: number | null;
  contenu_texte?: string | null;
  lecons: Lesson[];
}

export interface CourseAssignment {
  id: string;
  matricule: string | null;
  nom: string;
}

export type CourseDocumentFormat = 'pdf' | 'docx' | 'pptx' | 'xlsx';

export interface CourseDocument {
  id: string;
  nom: string;
  format: CourseDocumentFormat;
  ordre: number;
  url: string;
  source_modules: CourseModuleCreate[];
}

export interface Course {
  id: string;
  titre: string;
  description?: string;
  objectifs?: string;
  public_cible?: string;
  niveau?: string;
  ton?: string;
  pdf_url?: string | null;
  docx_url?: string | null;
  pptx_url?: string | null;
  xlsx_url?: string | null;
  processus_id: string;
  ligne_id: string | null;
  plan_id: string | null;
  fonction_id: string | null;
  processus_label?: string;
  assignation_id?: string | null;
  assignation_matricule?: string | null;
  assignation_nom?: string | null;
  assignation_ids?: string[];
  assignation_groupe_ids?: string[];
  assigner_tous_utilisateurs?: boolean;
  assignation_exclue_ids?: string[];
  assignations?: CourseAssignment[];
  statut: string;
  date_publication_prevue?: string | null;
  publie_le?: string | null;
  cree_par: string;
  cree_le: string;
  lecons?: Lesson[];
  modules?: CourseModule[];
  source_modules?: CourseModuleCreate[];
  documents?: CourseDocument[];
}

/** `cree_par` est renseigné par le backend à partir du jeton, pas par le client. */
export interface CourseModuleCreate {
  id?: string;
  titre: string;
  ordre: number;
  page_pdf?: number | null;
  page_pdf_fin?: number | null;
  contenu_texte?: string | null;
  lecons: CourseLessonCreate[];
}

export interface CourseLessonCreate {
  id?: string;
  titre: string;
  page_pdf?: number | null;
  page_pdf_fin?: number | null;
  contenu_texte?: string | null;
  duree_estimee?: number | null;
  sous_chapitres?: CourseLessonCreate[];
}

export type CourseCreate = Omit<Course, 'id' | 'statut' | 'cree_le' | 'cree_par' | 'lecons' | 'modules'> & {
  ligne_id: string | null;
  plan_id: string | null;
  fonction_id: string | null;
  assignation_ids?: string[];
  assignation_groupe_ids?: string[];
  assigner_tous_utilisateurs?: boolean;
  assignation_exclue_ids?: string[];
  modules?: CourseModuleCreate[];
};

export type CourseUpdate = Partial<
  Omit<Course, 'id' | 'statut' | 'cree_le' | 'cree_par' | 'modules'>
> & { modules?: CourseModuleCreate[] };

/** Métadonnées saisies par le formateur avant l'ouverture de l'éditeur. */
export interface CourseMetadata {
  titre: string;
  description: string;
  objectifs: string;
  modeCreation: 'manuelle' | 'pdf';
}

export interface Lesson {
  id: string;
  cours_id: string;
  titre: string;
  ordre: number;
  module_id?: string | null;
  parent_id?: string | null;
  page_pdf?: number | null;
  page_pdf_fin?: number | null;
  contenu_texte?: string;
  duree_estimee?: number;
  statut: string;
  sous_chapitres?: Lesson[];
}

export type LessonCreate = Omit<Lesson, 'id' | 'statut'>;
