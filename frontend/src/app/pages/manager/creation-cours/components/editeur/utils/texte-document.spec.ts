import { JSDOM } from 'jsdom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  normaliserHabillageImages,
  normaliserHtmlPdfEditable,
} from './texte-document';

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

  describe('normaliserHabillageImages', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('supprime les anciens décalages tout en conservant le côté de l’habillage', () => {
      const dom = new JSDOM();
      vi.stubGlobal('DOMParser', dom.window.DOMParser);
      const contenu = '<p><img src="graphique.png" style="float:left;position:absolute;left:120px;top:-35px;transform:translate(20px, 30px);margin:-35px 48px 1em 120px;z-index:1"></p>';

      const resultat = normaliserHabillageImages(contenu);
      const image = new dom.window.DOMParser()
        .parseFromString(resultat, 'text/html')
        .querySelector('img');

      expect(image?.style.float).toBe('left');
      expect(image?.style.position).toBe('static');
      expect(image?.style.transform).toBe('');
      expect(image?.style.margin).toBe('0px 1em 1em 0px');
      expect(image?.style.left).toBe('');
      expect(image?.style.top).toBe('');
      dom.window.close();
    });

    it('ne modifie pas la géométrie interne des images rognées', () => {
      const dom = new JSDOM();
      vi.stubGlobal('DOMParser', dom.window.DOMParser);
      const contenu = '<span data-rognage-image="true" style="float:right;position:static;margin:-20px 10px 1em 1em"><img src="graphique.png" style="transform:translate(-20px, -10px)"></span>';

      const resultat = normaliserHabillageImages(contenu);
      const documentHtml = new dom.window.DOMParser().parseFromString(resultat, 'text/html');
      const cadre = documentHtml.querySelector<HTMLElement>('[data-rognage-image="true"]');
      const image = documentHtml.querySelector('img');

      expect(cadre?.style.float).toBe('right');
      expect(cadre?.style.margin).toBe('0px 0px 1em 1em');
      expect(image?.style.transform).toBe('translate(-20px, -10px)');
      dom.window.close();
    });
  });
});
