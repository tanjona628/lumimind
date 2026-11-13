import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { surlignerBlocsCode } from './surlignage-code';

describe('surlignerBlocsCode', () => {
  const parseur = new JSDOM('').window.DOMParser;

  it('colorise les blocs de code avec une langue déclarée', () => {
    const resultat = surlignerBlocsCode(
      '<pre><code class="language-javascript">const reponse = 42;</code></pre>',
      new parseur(),
    );

    expect(resultat).toContain('<span class="hljs-keyword">const</span>');
    expect(resultat).toContain('<span class="hljs-number">42</span>');
  });

  it('détecte le langage des blocs collés sans indication de langue', () => {
    const resultat = surlignerBlocsCode(
      '<pre><code>&lt;?php echo "bonjour"; ?&gt;</code></pre>',
      new parseur(),
    );

    expect(resultat).toContain('class="hljs-');
    expect(resultat).toContain('bonjour');
  });

  it('échappe la sortie générée et conserve le texte des blocs non détectés', () => {
    const html = '<pre><code>&lt;script&gt;alert(1)&lt;/script&gt;</code></pre>';
    const resultat = surlignerBlocsCode(html, new parseur());

    expect(new parseur().parseFromString(resultat, 'text/html').body.textContent)
      .toBe('<script>alert(1)</script>');
    expect(resultat).not.toContain('<script>');
  });
});
