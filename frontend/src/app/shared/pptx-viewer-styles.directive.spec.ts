import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { PptxViewerStylesDirective } from './pptx-viewer-styles.directive';

@Component({
  standalone: true,
  imports: [PptxViewerStylesDirective],
  template: '<div appPptxViewerStyles></div>',
})
class TestHostComponent {}

describe('PptxViewerStylesDirective', () => {
  afterEach(() => {
    document.querySelector('link[data-pptx-viewer-styles]')?.remove();
  });

  it('loads the viewer stylesheet only when the directive is instantiated', async () => {
    expect(document.querySelector('link[data-pptx-viewer-styles]')).toBeNull();

    await TestBed.configureTestingModule({ imports: [TestHostComponent] }).compileComponents();
    const fixture = TestBed.createComponent(TestHostComponent);
    expect(document.querySelector('link[data-pptx-viewer-styles]')).toBeNull();

    fixture.detectChanges();
    const link = document.querySelector<HTMLLinkElement>('link[data-pptx-viewer-styles]');
    expect(link).not.toBeNull();
    expect(link?.href).toContain('/assets/pptx-angular-viewer.css');

    link?.dispatchEvent(new Event('load'));
    await fixture.whenStable();
    expect(fixture.nativeElement.firstElementChild.style.visibility).toBe('visible');

    fixture.destroy();
  });
});
