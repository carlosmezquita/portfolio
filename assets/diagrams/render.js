// Only project articles containing Mermaid fences load the vendored renderer.
const fences = [...document.querySelectorAll('article.project-article pre')].filter(pre =>
  pre.closest('.language-mermaid, .mermaid') || pre.querySelector('code.language-mermaid')
);

async function renderDiagrams() {
  const { default: mermaid } = await import('./mermaid-12.4.1/mermaid.esm.min.mjs');
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    htmlLabels: false,
    theme: 'base',
    themeVariables: {
      fontFamily: '"Instrument Sans", Arial, sans-serif',
      fontSize: '16px',
      primaryColor: '#e9ece7',
      primaryTextColor: '#172329',
      primaryBorderColor: '#54717b',
      secondaryColor: '#f5f4ef',
      tertiaryColor: '#fbfbf7',
      lineColor: '#405a65',
      edgeLabelBackground: '#f5f4ef',
      clusterBkg: '#fbfbf7',
      clusterBorder: '#7f8d87',
      actorBkg: '#e9ece7',
      actorBorder: '#54717b',
      actorTextColor: '#172329',
      signalColor: '#405a65',
      signalTextColor: '#172329',
      noteBkgColor: '#e8e1d0',
      noteTextColor: '#172329'
    }
  });

  await document.fonts.ready;
  for (const [index, pre] of fences.entries()) {
    const original = pre.closest('.highlighter-rouge') || pre;
    const viewport = document.createElement('div');
    viewport.className = 'article-diagram';
    original.before(viewport);
    try {
      const { svg } = await mermaid.render('project-diagram-' + (index + 1), pre.textContent.trim(), viewport);
      viewport.innerHTML = svg;
      const graphic = viewport.querySelector('svg');
      const name = graphic.querySelector('title')?.textContent || 'Diagram ' + (index + 1);
      if (!graphic.hasAttribute('aria-labelledby')) graphic.setAttribute('aria-label', name);
      // Let large diagrams scroll inside the reading column instead of shrinking labels to a few pixels.
      const width = graphic.viewBox.baseVal.width;
      if (width > 0) {
        graphic.style.width = '100%';
        graphic.style.maxWidth = Math.ceil(width) + 'px';
        graphic.style.minWidth = Math.ceil(width * 0.82) + 'px';
        graphic.style.height = 'auto';
      }
      viewport.tabIndex = 0;
      viewport.setAttribute('role', 'region');
      viewport.setAttribute('aria-label', name);

      const details = document.createElement('details');
      details.className = 'diagram-source';
      const summary = document.createElement('summary');
      summary.textContent = 'Diagram source';
      original.before(details);
      details.append(summary, original);
    } catch (error) {
      viewport.remove();
      console.warn('Could not render project diagram ' + (index + 1), error);
    }
  }
}

if (fences.length) {
  renderDiagrams().catch(error => console.warn('Mermaid is unavailable. Showing diagram sources.', error));
}
