import { JSDOM } from 'jsdom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { normaliserHtmlPdfEditable } from './texte-document';

describe('normaliserHtmlPdfEditable', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('retire la géométrie PDF et conserve les paragraphes et styles de texte', () => {
    const dom = new JSDOM();
    vi.stubGlobal('DOMParser', dom.window.DOMParser);
    const contenu = '<div class="pdf-crop-page"><div><p style="position:absolute;left:12pt;top:24pt;width:300pt"><strong>Texte</strong></p><p style="position:absolute;top:40pt"><em>Suite</em></p></div></div>';

    const resultat = normaliserHtmlPdfEditable(contenu);

    expect(resultat).toContain('<p><strong>Texte</strong></p>');
    expect(resultat).toContain('<p><em>Suite</em></p>');
    expect(resultat).not.toContain('pdf-crop-page');
    expect(resultat).not.toContain('position');
    dom.window.close();
  });
});
