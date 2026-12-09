import { Quiz } from '../../../../services/api/api.services';

function normaliserNomCours(
  titre: string | null | undefined,
  separateur: '-' | '_',
  conserverCasse = false,
): string {
  const nom = (titre ?? 'cours')
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, separateur)
    .replace(new RegExp(`^\\${separateur}+|\\${separateur}+$`, 'g'), '');
  if (conserverCasse) return nom;
  return nom
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr');
}

export function nomQuizDuCours(titreCours: string | null | undefined): string {
  return `QCM_${normaliserNomCours(titreCours, '_', true) || 'cours'}`;
}

export function estNomQuizDuCours(
  titreQuiz: string,
  titreCours: string | null | undefined,
): boolean {
  const ancienNomCours = normaliserNomCours(titreCours, '_')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr');
  const titreNormalise = titreQuiz.toLocaleLowerCase('fr');
  return (
    titreQuiz === nomQuizDuCours(titreCours) ||
    titreNormalise === `qcm-${ancienNomCours}` ||
    titreNormalise === `quiz-${ancienNomCours}`
  );
}

export function titreQuizParDefautDuCours(
  titreCours: string | null | undefined,
  quizsDuCours: Pick<Quiz, 'titre'>[],
): string {
  const nomCours = normaliserNomCours(titreCours, '_', true) || 'cours';
  const ancienNomCours = normaliserNomCours(titreCours, '-')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr');
  const prefixes = [
    `QCM_${nomCours}_`,
    `qcm-${ancienNomCours}-`,
    `quiz-${ancienNomCours}-`,
  ];
  const numerosExistants = quizsDuCours.map((quiz) => {
    const prefixe = prefixes.find((candidate) =>
      quiz.titre.toLocaleLowerCase('fr').startsWith(candidate.toLocaleLowerCase('fr')),
    );
    const numero = prefixe ? quiz.titre.slice(prefixe.length) : '';
    return /^\d+$/.test(numero) ? Number(numero) : 0;
  });
  const prochainNumero = Math.max(quizsDuCours.length, ...numerosExistants) + 1;
  return `QCM_${nomCours}_${prochainNumero}`;
}
