export interface ParametrageOption {
  id: string | number;
  label: string;
}

/** Libellé du processus servant de garde-fou : seul PRODUCTION exige une classification PLPF complète. */
export const PROCESSUS_PRODUCTION = 'PRODUCTION';
