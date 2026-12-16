import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, forwardRef } from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  AssessmentQuestionDraft,
  SurveyConditionGroup,
  SurveyConditionOperator,
  SurveyConditionRule,
} from '../../../services/api/api.services';
import { SONDAGE_OTHER_OPTION_ID, typeSondageAvecOptions } from './question-type-preview/sondage-question-types';
import { isSurveyConditionGroup } from './survey-logic';

type SurveyConditionNode = SurveyConditionGroup | SurveyConditionRule;

const OPERATORS: Array<{ value: SurveyConditionOperator; label: string }> = [
  { value: '==', label: 'est égal à' },
  { value: '!=', label: 'est différent de' },
  { value: '>', label: 'est supérieur à' },
  { value: '<', label: 'est inférieur à' },
  { value: '>=', label: 'est supérieur ou égal à' },
  { value: '<=', label: 'est inférieur ou égal à' },
  { value: 'contains', label: 'contient' },
  { value: 'not_contains', label: 'ne contient pas' },
  { value: 'includes', label: 'inclut le choix' },
  { value: 'not_includes', label: 'n’inclut pas le choix' },
  { value: 'regex', label: 'correspond à l’expression régulière' },
];

@Component({
  selector: 'app-survey-condition-editor',
  standalone: true,
  imports: [CommonModule, FormsModule, forwardRef(() => SurveyConditionEditorComponent)],
  template: `
    @if (!condition) {
      <button
        type="button"
        class="rounded-[8px] border border-dashed border-[#cbdacf] px-[9px] py-[7px] text-caption font-semibold text-[#2e6d4d] disabled:cursor-not-allowed disabled:opacity-50"
        [disabled]="questions.length === 0"
        (click)="ajouterCondition()"
      >
        + Ajouter une règle conditionnelle
      </button>
    } @else {
      <div class="space-y-[8px] rounded-[10px] border border-[#e1ebe3] bg-[#fbfdfb] p-[9px]">
        <div class="flex flex-wrap items-center justify-between gap-[8px]">
          <label class="flex items-center gap-[6px] text-caption font-semibold text-[#44524c]">
            Afficher si
            <select
              class="rounded-[7px] border border-[#dfe9e1] bg-white px-[7px] py-[5px]"
              [ngModel]="condition.logic"
              (ngModelChange)="changerLogique($event)"
            >
              <option value="AND">toutes les règles sont vraies (ET)</option>
              <option value="OR">au moins une règle est vraie (OU)</option>
            </select>
          </label>
          @if (depth === 0) {
            <button type="button" class="text-caption font-semibold text-red-700" (click)="conditionChange.emit(null)">
              Supprimer la logique
            </button>
          }
        </div>

        @for (rule of condition.rules; track $index; let index = $index) {
          @if (isGroup(rule)) {
            <div class="rounded-[8px] border border-[#dfe9e1] bg-white p-[8px]">
              <div class="mb-[6px] flex items-center justify-between">
                <span class="text-caption font-bold text-[#44524c]">Scénario {{ index + 1 }}</span>
                <button type="button" class="text-caption text-red-700" (click)="supprimerRegle(index)">Supprimer</button>
              </div>
              <app-survey-condition-editor
                [condition]="asGroup(rule)"
                [questions]="questions"
                [depth]="depth + 1"
                (conditionChange)="remplacerRegle(index, $event)"
              />
            </div>
          } @else {
            <div class="grid gap-[6px] sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
              <select
                class="min-w-0 rounded-[7px] border border-[#dfe9e1] bg-white px-[7px] py-[6px] text-caption"
                aria-label="Question source"
                [ngModel]="asRule(rule).source"
                (ngModelChange)="changerSource(rule, $event)"
              >
                <option value="">Choisir une question</option>
                @for (question of sourcesDisponibles(rule); track question.id) {
                  <option
                    [value]="question.id"
                    [disabled]="sourceDejaUtilisee(rule, question.id)"
                  >
                    Q{{ questions.indexOf(question) + 1 }} · {{ question.title || 'Sans titre' }}
                  </option>
                }
              </select>
              <select
                class="min-w-0 rounded-[7px] border border-[#dfe9e1] bg-white px-[7px] py-[6px] text-caption"
                aria-label="Opérateur"
                [ngModel]="asRule(rule).op"
                (ngModelChange)="changerOperateur(rule, $event)"
              >
                @for (operator of operatorsFor(rule); track operator.value) {
                  <option [value]="operator.value">{{ operator.label }}</option>
                }
              </select>
              @if (optionsFor(rule).length > 0) {
                <select
                  class="min-w-0 rounded-[7px] border border-[#dfe9e1] bg-white px-[7px] py-[6px] text-caption"
                  aria-label="Valeur attendue"
                  [ngModel]="asRule(rule).value"
                  (ngModelChange)="changerValeur(rule, $event)"
                >
                  <option value="">Choisir une réponse</option>
                  @for (option of optionsFor(rule); track option.id; let optionIndex = $index) {
                    <option [value]="option.id">
                      {{ option.label.trim() || 'Réponse ' + (optionIndex + 1) }}
                    </option>
                  }
                </select>
              } @else {
                <input
                  class="min-w-0 rounded-[7px] border border-[#dfe9e1] bg-white px-[7px] py-[6px] text-caption"
                  aria-label="Valeur attendue"
                  [type]="estOperateurNumerique(asRule(rule).op) ? 'number' : 'text'"
                  [placeholder]="asRule(rule).op === 'regex' ? 'Ex. ^\\\\d{5}$' : 'Valeur attendue'"
                  [ngModel]="asRule(rule).value"
                  (ngModelChange)="changerValeur(rule, $event)"
                />
              }
              <button
                type="button"
                class="rounded-[7px] px-[7px] text-body-sm font-bold text-red-700 hover:bg-red-50"
                [attr.aria-label]="'Supprimer la règle ' + (index + 1)"
                (click)="supprimerRegle(index)"
              >×</button>
            </div>
          }
        }

        <div class="flex flex-wrap gap-[8px]">
          <button
            type="button"
            class="text-caption font-semibold text-[#2e6d4d] disabled:cursor-not-allowed disabled:opacity-50"
            [disabled]="!peutAjouterRegle()"
            title="Une question ne peut être utilisée qu’une fois dans cette logique."
            (click)="ajouterRegle()"
          >
            + Ajouter une condition
          </button>
          @if (depth < 7) {
            <button type="button" class="text-caption font-semibold text-[#2e6d4d]" (click)="ajouterScenario()">
              + Ajouter un scénario
            </button>
          }
        </div>
      </div>
    }
  `,
})
export class SurveyConditionEditorComponent {
  @Input() condition: SurveyConditionGroup | null = null;
  @Input() questions: AssessmentQuestionDraft[] = [];
  @Input() depth = 0;
  @Output() conditionChange = new EventEmitter<SurveyConditionGroup | null>();

  isGroup(node: SurveyConditionNode): boolean {
    return isSurveyConditionGroup(node);
  }

  asGroup(node: SurveyConditionNode): SurveyConditionGroup {
    return node as SurveyConditionGroup;
  }

  asRule(node: SurveyConditionNode): SurveyConditionRule {
    return node as SurveyConditionRule;
  }

  optionsFor(node: SurveyConditionNode): AssessmentQuestionDraft['options'] {
    const source = this.questions.find((question) => question.id === this.asRule(node).source);
    if (!source) return [];
    return source.allowOther && source.type !== 'RANKING' && typeSondageAvecOptions(source.type)
      ? [...source.options, { id: SONDAGE_OTHER_OPTION_ID, label: 'Autre' }]
      : source.options;
  }

  sourceDejaUtilisee(node: SurveyConditionNode, sourceId: string): boolean {
    if (!this.condition) return false;
    const currentRule = this.asRule(node);
    return this.condition.rules.some(
      (sibling) =>
        !this.isGroup(sibling) &&
        sibling !== currentRule &&
        this.asRule(sibling).source === sourceId,
    );
  }

  sourcesDisponibles(node: SurveyConditionNode): AssessmentQuestionDraft[] {
    const currentSource = this.asRule(node).source;
    return this.questions.filter(
      (question) =>
        question.id === currentSource || !this.sourceDejaUtilisee(node, question.id),
    );
  }

  peutAjouterRegle(): boolean {
    if (!this.condition) return this.questions.length > 0;
    return this.questions.some(
      (question) =>
        !this.condition?.rules.some(
          (rule) => !this.isGroup(rule) && this.asRule(rule).source === question.id,
        ),
    );
  }

  operatorsFor(node: SurveyConditionNode): Array<{ value: SurveyConditionOperator; label: string }> {
    const source = this.questions.find((question) => question.id === this.asRule(node).source);
    if (!source) return OPERATORS.slice(0, 2);

    const multiChoiceTypes = ['MULTIPLE_CHOICE', 'MULTIPLE_CHOICE_COMMENT'];
    const textTypes = ['SHORT_TEXT', 'LONG_TEXT', 'VERY_LONG_TEXT'];
    const numericTypes = ['NUMERIC', 'RATING', 'NPS'];
    return OPERATORS.filter(({ value }) => {
      if (['>', '<', '>=', '<='].includes(value)) return numericTypes.includes(source.type);
      if (['contains', 'not_contains', 'regex'].includes(value)) return textTypes.includes(source.type);
      if (['includes', 'not_includes'].includes(value)) return multiChoiceTypes.includes(source.type);
      return true;
    });
  }

  estOperateurNumerique(operator: SurveyConditionOperator): boolean {
    return ['>', '<', '>=', '<='].includes(operator);
  }

  ajouterCondition(): void {
    if (!this.questions.length) return;
    this.condition = {
      logic: 'AND',
      rules: [this.nouvelleRegle()],
    };
    this.emit();
  }

  ajouterRegle(): void {
    if (!this.condition) return this.ajouterCondition();
    const rule = this.nouvelleRegle(this.condition.rules);
    if (!rule.source) return;
    this.condition.rules.push(rule);
    this.emit();
  }

  ajouterScenario(): void {
    if (!this.condition || this.depth >= 7) return;
    this.condition.rules.push({
      logic: 'AND',
      rules: [this.nouvelleRegle()],
    });
    this.emit();
  }

  changerLogique(logic: 'AND' | 'OR'): void {
    if (!this.condition) return;
    this.condition.logic = logic;
    this.emit();
  }

  changerSource(node: SurveyConditionNode, source: string): void {
    if (source && this.sourceDejaUtilisee(node, source)) return;
    const rule = this.asRule(node);
    rule.source = source;
    const firstOption = this.optionsFor(rule)[0];
    rule.value = firstOption?.id ?? '';
    rule.op = this.operatorsFor(rule)[0]?.value ?? '==';
    this.emit();
  }

  changerOperateur(node: SurveyConditionNode, operator: SurveyConditionOperator): void {
    const rule = this.asRule(node);
    rule.op = operator;
    if (this.estOperateurNumerique(operator)) {
      const currentValue = Number(rule.value);
      rule.value = Number.isFinite(currentValue) ? currentValue : 0;
    } else if (typeof rule.value === 'number') {
      rule.value = String(rule.value);
    }
    this.emit();
  }

  changerValeur(node: SurveyConditionNode, value: string | number): void {
    const rule = this.asRule(node);
    rule.value = this.estOperateurNumerique(rule.op) ? Number(value) : String(value);
    this.emit();
  }

  supprimerRegle(index: number): void {
    if (!this.condition) return;
    this.condition.rules.splice(index, 1);
    if (this.condition.rules.length === 0) {
      this.conditionChange.emit(null);
      return;
    }
    this.emit();
  }

  remplacerRegle(index: number, replacement: SurveyConditionGroup | null): void {
    if (!this.condition) return;
    if (replacement) this.condition.rules[index] = replacement;
    else this.supprimerRegle(index);
    this.emit();
  }

  private nouvelleRegle(usedRules: SurveyConditionNode[] = []): SurveyConditionRule {
    const availableSource = this.questions.find(
      (question) =>
        !usedRules.some(
          (rule) => !this.isGroup(rule) && this.asRule(rule).source === question.id,
        ),
    );
    return {
      source: availableSource?.id ?? '',
      op: '==',
      value: availableSource?.options[0]?.id ?? '',
    };
  }

  private emit(): void {
    this.conditionChange.emit(this.condition);
  }
}
