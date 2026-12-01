const article = document.querySelector('.project-article');

// Kramdown preserves GitHub alert markers on the first line of a quote.
// Keep its rendered paragraphs, links and code when turning that line into a label.
for (const quote of article.querySelectorAll('blockquote')) {
  const paragraph = quote.firstElementChild;
  const first = paragraph?.firstChild;
  if (paragraph?.tagName !== 'P' || first?.nodeType !== Node.TEXT_NODE) continue;
  const marker = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\r?\n|$)/i.exec(first.data);
  if (!marker) continue;
  const next = first.nextSibling;
  if (!marker[0].endsWith('\n') && next && next.nodeName !== 'BR') continue;

  const kind = marker[1].toLowerCase();
  const title = document.createElement('p');
  title.className = 'markdown-alert-title';
  title.textContent = kind[0].toUpperCase() + kind.slice(1);
  first.deleteData(0, marker[0].length);
  if (!first.data && next?.nodeName === 'BR') next.remove();
  if (!paragraph.children.length && !paragraph.textContent.trim()) paragraph.remove();
  quote.classList.add('markdown-alert', 'markdown-alert-' + kind);
  quote.setAttribute('role', 'note');
  quote.prepend(title);
}

// The Pages converter wraps parsed TeX in \(…\) or \[…\]. Rely on its
// Markdown parsing so prices, code examples and escaped punctuation stay literal.
const equations = [];
const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
while (walker.nextNode()) {
  const node = walker.currentNode;
  if (!node.data.includes('\\(') && !node.data.includes('\\[')) continue;
  if (node.parentElement.closest('code, pre, kbd, samp, math, svg, script, style, textarea, nav')) continue;
  const matches = [...node.data.matchAll(/\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g)];
  if (matches.length) equations.push({ node, matches });
}
const mathFences = article.querySelectorAll('pre > code.language-math, .language-math pre > code');

async function typesetMath() {
  // The pinned Mermaid distribution already carries KaTeX. MathML needs no font downloads.
  const { render } = await import('./diagrams/mermaid-12.4.1/chunks/mermaid.esm.min/katex-HEAVHIDR.mjs');
  function formula(source, displayMode) {
    const wrapper = document.createElement('span');
    wrapper.className = displayMode ? 'article-math-block' : 'article-math-inline';
    try {
      render(source, wrapper, { displayMode, output: 'mathml', trust: false });
      return wrapper;
    } catch (error) {
      console.warn('Could not typeset article equation.', error);
      return null;
    }
  }

  for (const { node, matches } of equations) {
    const content = document.createDocumentFragment();
    let after = 0;
    for (const match of matches) {
      const [literal, inline, block] = match;
      content.append(node.data.slice(after, match.index), formula(block ?? inline, block !== undefined) ?? literal);
      after = match.index + literal.length;
    }
    content.append(node.data.slice(after));
    node.replaceWith(content);
  }
  for (const code of mathFences) {
    const result = formula(code.textContent.trim(), true);
    if (result) (code.closest('.highlighter-rouge') || code.parentElement).replaceWith(result);
  }
}

if (equations.length || mathFences.length) {
  typesetMath().catch(error => console.warn('Math renderer unavailable. Showing TeX source.', error));
}
