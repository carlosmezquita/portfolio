const layout = document.querySelector('.article-layout');
const article = layout.querySelector('.project-article');
const index = layout.querySelector('.article-index');

function sectionLabel(heading) {
  return heading.textContent.trim() || heading.querySelector('img[alt]')?.alt.trim() || '';
}
const headings = [...article.querySelectorAll('h2, h3, h4, h5, h6')].filter(heading =>
  sectionLabel(heading) && heading.closest('article') === article &&
  !heading.closest('nav, aside, blockquote, details, figure, table, li, .footnotes, .no_toc, [hidden], [aria-hidden="true"]')
);

function linkSections() {
  const rootList = index.querySelector('ol');
  const ancestors = [];
  const links = [];

  for (const heading of headings) {
    const label = sectionLabel(heading);
    const level = Number(heading.tagName[1]);
    // Jekyll assigns heading IDs. Also support headings supplied as raw HTML.
    if (!heading.id || document.getElementById(heading.id) !== heading) {
      const slug = heading.id || label.toLowerCase().replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '') || 'section';
      let id = slug;
      for (let suffix = 2; document.getElementById(id); suffix++) id = slug + '-' + suffix;
      heading.id = id;
    }
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;

    while (ancestors.length && ancestors.at(-1).level >= level) ancestors.pop();
    const parent = ancestors.at(-1);
    let list = rootList;
    if (parent) {
      if (!parent.children) parent.children = parent.item.appendChild(document.createElement('ol'));
      list = parent.children;
    }
    const item = list.appendChild(document.createElement('li'));
    const link = item.appendChild(document.createElement('a'));
    link.href = '#' + encodeURIComponent(heading.id);
    link.textContent = label;
    ancestors.push({ level, item });
    links.push(link);
  }
  return links;
}

function activateIndex() {
  const links = linkSections();
  const disclosure = index.querySelector('details');
  const list = disclosure.querySelector('ol');
  const desktop = matchMedia('(min-width: 60rem)');
  let active;
  let frame;
  let destination = -1;
  let reachedDestination = false;

  function updateLocation() {
    frame = null;
    const readingLine = desktop.matches ? 32 : index.querySelector('summary').offsetHeight + 32;
    let section = -1;
    for (let i = 0; i < headings.length && headings[i].getBoundingClientRect().top <= readingLine; i++) section = i;
    const atEnd = scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    if (atEnd) section = headings.length - 1;
    // Several short sections can share the last possible scroll position. Keep
    // an explicit fragment selected there until the reader scrolls away.
    if (destination >= 0) {
      const heading = headings[destination];
      const top = heading.getBoundingClientRect().top;
      const margin = parseFloat(getComputedStyle(heading).scrollMarginTop) || 0;
      if (Math.abs(top - margin) <= 2 || (atEnd && top >= margin - 2 && top < innerHeight)) {
        section = destination;
        reachedDestination = true;
      } else if (reachedDestination) {
        destination = -1;
      }
    }
    const link = links[section];
    if (active === link) return;
    active?.removeAttribute('aria-current');
    active = link;
    if (!link) return;
    link.setAttribute('aria-current', 'location');
    if (!disclosure.open || list.scrollHeight <= list.clientHeight) return;

    const bounds = list.getBoundingClientRect();
    const item = link.getBoundingClientRect();
    if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
    if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
  }

  function scheduleUpdate() {
    if (frame == null) frame = requestAnimationFrame(updateLocation);
  }

  function selectDestination(section) {
    destination = section;
    reachedDestination = false;
    scheduleUpdate();
  }

  function useFragment() {
    selectDestination(headings.indexOf(document.querySelector(':target')));
  }

  function placeIndex() {
    if (desktop.matches) {
      layout.prepend(index);
    } else {
      // Keep the title and introduction together before the mobile disclosure.
      let section = headings[0];
      while (section.parentElement !== article) section = section.parentElement;
      section.before(index);
    }
    disclosure.open = desktop.matches;
    scheduleUpdate();
  }

  index.hidden = false;
  layout.classList.add('with-index');
  placeIndex();
  useFragment();
  window.addEventListener('hashchange', useFragment);
  desktop.addEventListener('change', placeIndex);
  index.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    selectDestination(links.indexOf(link));
    if (!desktop.matches) disclosure.open = false;
  });
  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate);
  new ResizeObserver(scheduleUpdate).observe(article);
}

if (index && headings.length > 1) activateIndex();
