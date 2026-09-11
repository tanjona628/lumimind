from enum import Enum


class Role(str, Enum):
    manager = "manager"
    apprenant = "apprenant"


class StatutCours(str, Enum):
    brouillon = "brouillon"
    valide_n1 = "valide_n1"
    evalue = "evalue"
    valide_n2 = "valide_n2"
    planifie = "planifie"
    publie = "publie"