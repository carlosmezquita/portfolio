// Only project articles containing Mermaid fences load the vendored renderer.
const fences = [...document.querySelectorAll('article.project-article pre')].filter(pre =>
  pre.closest('.language-mermaid, .mermaid') || pre.querySelector('code.language-mermaid')
);

function scrollArticleOnDiagonalWheel(event) {
  // A horizontal scrollport can consume a whole trackpad gesture for a few pixels of sideways drift.
  const { deltaMode, deltaX, deltaY } = event;
  if (!deltaX || Math.abs(deltaY) <= Math.abs(deltaX) || !event.cancelable || event.defaultPrevented ||
      event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;

  let distance = deltaY;
  if (deltaMode === WheelEvent.DOM_DELTA_LINE) {
    distance *= parseFloat(getComputedStyle(event.currentTarget).lineHeight);
  } else if (deltaMode === WheelEvent.DOM_DELTA_PAGE) {
    distance *= document.documentElement.clientHeight;
  }
  event.preventDefault();
  window.scrollBy({ top: distance, behavior: 'instant' });
}

async function renderDiagrams() {
  const { default: mermaid } = await import('./mermaid-12.4.1/mermaid.esm.min.mjs');
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    htmlLabels: false,
    theme: 'base',
    flowchart: { look: 'classic', curve: 'linear', nodeSpacing: 12, rankSpacing: 42, padding: 8, minNodeWidth: 48 },
    state: { minNodeWidth: 72 },
    sequence: { mirrorActors: false, height: 52, actorMargin: 36 },
    themeCSS: `
      .edgeLabel .background { fill: #fbfbf7 !important; opacity: 1 !important; }
      .edgeLabel text { font-size: 14px; }
      .statediagram-state .label text { font-family: ui-monospace, Consolas, monospace; font-size: 15px; }
      .messageText { paint-order: stroke; stroke: #fbfbf7; stroke-width: 4px; stroke-linejoin: round; }
    `,
    themeVariables: {
      fontFamily: '"Instrument Sans", Arial, sans-serif',
      fontSize: '16px',
      dropShadow: 'none',
      nodeShadow: false,
      useGradient: false,
      primaryColor: '#e9ece7',
      primaryTextColor: '#172329',
      primaryBorderColor: '#54717b',
      secondaryColor: '#f5f4ef',
      tertiaryColor: '#fbfbf7',
      lineColor: '#405a65',
      edgeLabelBackground: '#fbfbf7',
      stateBkg: '#e9ece7',
      stateBorder: '#54717b',
      stateLabelColor: '#172329',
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
        graphic.style.maxWidth = Math.ceil(width * 1.15) + 'px';
        graphic.style.minWidth = Math.ceil(width * 0.82) + 'px';
        graphic.style.height = 'auto';
      }
      const figure = document.createElement('figure');
      figure.className = 'diagram-figure';
      viewport.before(figure);
      const caption = document.createElement('figcaption');
      caption.textContent = name;
      figure.append(caption, viewport);
      const details = document.createElement('details');
      details.className = 'diagram-source';
      const summary = document.createElement('summary');
      summary.textContent = 'Diagram source';
      figure.append(details);
      details.append(summary, original);

      // Only the diagrams that can actually pan need a keyboard stop.
      const updateScroll = () => {
        if (viewport.scrollWidth > viewport.clientWidth + 1) {
          viewport.tabIndex = 0;
          viewport.setAttribute('role', 'region');
          viewport.setAttribute('aria-label', name + ', scroll horizontally');
          viewport.addEventListener('wheel', scrollArticleOnDiagonalWheel, { passive: false });
        } else {
          viewport.removeAttribute('tabindex');
          viewport.removeAttribute('role');
          viewport.removeAttribute('aria-label');
          viewport.removeEventListener('wheel', scrollArticleOnDiagonalWheel);
        }
      };
      updateScroll();
      new ResizeObserver(updateScroll).observe(viewport);
    } catch (error) {
      viewport.remove();
      console.warn('Could not render project diagram ' + (index + 1), error);
    }
  }
}

if (fences.length) {
  renderDiagrams().catch(error => console.warn('Mermaid is unavailable. Showing diagram sources.', error));
}
