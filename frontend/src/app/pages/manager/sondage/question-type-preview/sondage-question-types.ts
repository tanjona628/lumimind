import type { AssessmentQuestionType } from '../../../../services/api/api.services';

export const SONDAGE_OTHER_OPTION_ID = '__OTHER__';

export interface SondageQuestionTypeDefinition {
  type: AssessmentQuestionType;
  category: string;
  label: string;
  description: string;
}

export const SONDAGE_QUESTION_TYPES: SondageQuestionTypeDefinition[] = [
  {
    type: 'SINGLE_CHOICE',
    category: 'Choix unique',
    label: 'Liste (boutons radio)',
    description: 'Une seule réponse parmi plusieurs propositions.',
  },
  {
    type: 'DROPDOWN',
    category: 'Choix unique',
    label: 'Liste (menu déroulant)',
    description: 'Une seule réponse choisie dans une liste compacte.',
  },
  {
    type: 'SINGLE_CHOICE_COMMENT',
    category: 'Choix unique',
    label: 'Liste avec commentaire',
    description: 'Un choix unique accompagné d’une zone de commentaire.',
  },
  {
    type: 'YES_NO',
    category: 'Choix unique',
    label: 'Oui / Non',
    description: 'Une réponse binaire Oui ou Non.',
  },
  {
    type: 'FIVE_RADIO',
    category: 'Choix unique',
    label: '5 boutons radio',
    description: 'Une seule réponse parmi cinq boutons alignés.',
  },
  {
    type: 'GENDER',
    category: 'Choix unique',
    label: 'Genre',
    description: 'Un choix parmi les catégories de genre proposées.',
  },
  {
    type: 'MULTIPLE_CHOICE',
    category: 'Choix multiples',
    label: 'Choix multiples',
    description: 'Plusieurs réponses peuvent être cochées.',
  },
  {
    type: 'MULTIPLE_CHOICE_COMMENT',
    category: 'Choix multiples',
    label: 'Choix multiples avec commentaires',
    description: 'Plusieurs réponses, avec un commentaire associé aux choix.',
  },
  {
    type: 'SHORT_TEXT',
    category: 'Texte',
    label: 'Zone de texte court',
    description: 'Une réponse libre sur une seule ligne.',
  },
  {
    type: 'LONG_TEXT',
    category: 'Texte',
    label: 'Zone de texte long',
    description: 'Une réponse libre sur plusieurs lignes.',
  },
  {
    type: 'MULTIPLE_SHORT_TEXT',
    category: 'Texte',
    label: 'Multiples zones de texte court',
    description: 'Plusieurs champs courts, chacun avec son propre libellé.',
  },
  {
    type: 'VERY_LONG_TEXT',
    category: 'Texte',
    label: 'Zone de texte très long',
    description: 'Une grande zone destinée à une réponse détaillée.',
  },
  {
    type: 'NUMERIC',
    category: 'Saisie spécifique',
    label: 'Entrée numérique',
    description: 'Une valeur numérique avec des limites configurables.',
  },
  {
    type: 'DATETIME',
    category: 'Saisie spécifique',
    label: 'Date et heure',
    description: 'Une date avec une heure précise.',
  },
  {
    type: 'FILE_UPLOAD',
    category: 'Saisie spécifique',
    label: 'Envoi de fichier',
    description: 'Un fichier téléversé selon les formats et la taille autorisés.',
  },
  {
    type: 'MULTIPLE_NUMERIC',
    category: 'Saisie spécifique',
    label: 'Multiples entrées numériques',
    description: 'Plusieurs valeurs numériques avec un libellé par champ.',
  },
  {
    type: 'MATRIX',
    category: 'Évaluation',
    label: 'Tableau',
    description: 'Une réponse par ligne dans un tableau à choix.',
  },
  {
    type: 'RANKING',
    category: 'Évaluation',
    label: 'Classement',
    description: 'Les éléments sont ordonnés selon une préférence.',
  },
  {
    type: 'MATRIX_5_RADIO',
    category: 'Évaluation',
    label: 'Tableau (5 boutons radio)',
    description: 'Chaque ligne reçoit une réponse sur une échelle de cinq points.',
  },
  {
    type: 'MATRIX_10_RADIO',
    category: 'Évaluation',
    label: 'Tableau (10 boutons radio)',
    description: 'Chaque ligne reçoit une réponse sur une échelle de dix points.',
  },
  {
    type: 'MATRIX_INCREASE_NOCHANGE_DECREASE',
    category: 'Évaluation',
    label: 'Tableau (Augmenter / Sans changement / Diminuer)',
    description: 'Chaque ligne est évaluée comme en hausse, stable ou en baisse.',
  },
  {
    type: 'MATRIX_YES_NO_NA',
    category: 'Évaluation',
    label: 'Tableau (Oui / Non / Indifférent)',
    description: 'Chaque ligne reçoit une réponse Oui, Non ou Indifférent.',
  },
  {
    type: 'MATRIX_NUMBERS',
    category: 'Évaluation',
    label: 'Tableau (Nombres)',
    description: 'Une valeur numérique est saisie pour chaque ligne.',
  },
  {
    type: 'MATRIX_TEXTS',
    category: 'Évaluation',
    label: 'Tableau (Textes)',
    description: 'Une réponse textuelle est saisie pour chaque ligne.',
  },
  {
    type: 'MATRIX_DOUBLE_SCALE',
    category: 'Évaluation',
    label: 'Tableau à double échelle',
    description: 'Chaque ligne reçoit une réponse sur deux échelles distinctes.',
  },
  {
    type: 'MATRIX_BY_COLUMN',
    category: 'Évaluation',
    label: 'Tableau par colonne',
    description: 'Les choix sont organisés en colonnes et comparés par ligne.',
  },
  {
    type: 'TEXT_DISPLAY',
    category: 'Affichage et fonctions spéciales',
    label: 'Affichage de texte',
    description: 'Affiche un texte ou une consigne sans attendre de réponse.',
  },
  {
    type: 'LANGUAGE_CHANGE',
    category: 'Affichage et fonctions spéciales',
    label: 'Changement de langue',
    description: 'Permet de changer la langue du questionnaire.',
  },
  {
    type: 'EQUATION',
    category: 'Affichage et fonctions spéciales',
    label: 'Équation',
    description: 'Calcule une valeur à partir d’une formule configurée.',
  },
];

export const SONDAGE_TYPE_CATEGORIES = [
  ...new Set(SONDAGE_QUESTION_TYPES.map((definition) => definition.category)),
].map((nom) => ({
  nom,
  types: SONDAGE_QUESTION_TYPES
    .filter((definition) => definition.category === nom)
    .map((definition) => definition.type),
}));

const TYPES_AVEC_OPTIONS: ReadonlySet<AssessmentQuestionType> = new Set([
  'SINGLE_CHOICE',
  'SINGLE_CHOICE_COMMENT',
  'DROPDOWN',
  'YES_NO',
  'FIVE_RADIO',
  'GENDER',
  'MULTIPLE_CHOICE',
  'MULTIPLE_CHOICE_COMMENT',
  'RANKING',
]);

const TYPES_MATRICE: ReadonlySet<AssessmentQuestionType> = new Set([
  'MATRIX',
  'MATRIX_5_RADIO',
  'MATRIX_10_RADIO',
  'MATRIX_INCREASE_NOCHANGE_DECREASE',
  'MATRIX_YES_NO_NA',
  'MATRIX_NUMBERS',
  'MATRIX_TEXTS',
  'MATRIX_DOUBLE_SCALE',
  'MATRIX_BY_COLUMN',
]);

export function getSondageQuestionTypeDefinition(
  type: AssessmentQuestionType,
): SondageQuestionTypeDefinition | undefined {
  return SONDAGE_QUESTION_TYPES.find((definition) => definition.type === type);
}

export function typeSondageAvecOptions(type: AssessmentQuestionType): boolean {
  return TYPES_AVEC_OPTIONS.has(type);
}

export function typeSondageMatrice(type: AssessmentQuestionType): boolean {
  return TYPES_MATRICE.has(type);
}

export function typeSondageMultiChamp(type: AssessmentQuestionType): boolean {
  return type === 'MULTIPLE_SHORT_TEXT' || type === 'MULTIPLE_NUMERIC';
}
