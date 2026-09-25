import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ModuleCours } from '../../creation-cours.models';

@Component({
  selector: 'app-arborescence-cours',
  standalone: true,
  templateUrl: './arborescence.component.html',
  styles: [
    `
      :host {
        display: block;
        height: 100%;
        min-height: 0;
        overflow: hidden;
        background: #f8fafc;
        border-left: 1px solid rgba(15, 23, 42, 0.08);
      }

      .explorer-shell {
        display: flex;
        flex-direction: column;
        height: 100%;
        background: #f8fafc;
        color: #0f172a;
      }

      .explorer-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 12px 12px 10px;
        border-bottom: 1px solid rgba(15, 23, 42, 0.08);
        background: #f8fafc;
      }

      .explorer-title {
        margin: 0;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        color: #475569;
      }

      .explorer-badge {
        font-size: 9px;
        color: #64748b;
        font-weight: 700;
      }

      .explorer-body {
        flex: 1;
        min-height: 0;
        overflow: auto;
        padding: 10px 8px 12px;
      }

      .tree {
        display: flex;
        flex-direction: column;
        gap: 2px;
        font-size: 12px;
      }

      .tree-row {
        display: flex;
        align-items: center;
        width: 100%;
        gap: 7px;
        padding: 6px 8px 6px 6px;
        border-radius: 6px;
        background: transparent;
        color: #1e293b;
        text-align: left;
        border: 1px solid transparent;
      }

      .tree-row:hover {
        background: rgba(15, 23, 42, 0.03);
      }

      .tree-row.selected {
        background: rgba(148, 163, 184, 0.16);
        border-color: rgba(148, 163, 184, 0.28);
      }

      .tree-row.module-row {
        font-weight: 700;
      }

      .tree-row.lesson-row {
        margin-left: 16px;
        padding-left: 10px;
        font-weight: 500;
      }

      .tree-chevron {
        width: 12px;
        flex: 0 0 12px;
        font-size: 10px;
        color: #64748b;
        text-align: center;
      }

      .tree-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 14px;
        height: 14px;
        font-size: 11px;
        color: #64748b;
      }

      .tree-label {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .tree-count {
        font-size: 10px;
        color: #64748b;
        flex: 0 0 auto;
      }

      .tree-children {
        display: flex;
        flex-direction: column;
        margin-left: 16px;
        padding-left: 8px;
        border-left: 1px solid rgba(148, 163, 184, 0.28);
      }

      .explorer-footer {
        padding: 10px 12px 12px;
        border-top: 1px solid rgba(15, 23, 42, 0.08);
      }

      .add-module {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        padding: 9px 10px;
        border: 1px dashed rgba(148, 163, 184, 0.5);
        border-radius: 8px;
        background: transparent;
        color: #475569;
        font-size: 12px;
        font-weight: 600;
      }
    `,
  ],
})
export class ArborescenceComponent {
  @Input() modules: ModuleCours[] = [];
  @Input() selectionCode = '';
  @Input() arborescenceGeneree = false;
  @Output() leconSelectionnee = new EventEmitter<string>();
  modulesOuverts = new Set<string>();

  ngOnChanges(): void {
    if (!this.modulesOuverts.size) {
      this.modulesOuverts = new Set(this.modules.map((module) => module.code));
    }
  }

  toggleModule(code: string): void {
    if (this.modulesOuverts.has(code)) this.modulesOuverts.delete(code);
    else this.modulesOuverts.add(code);
  }
}
