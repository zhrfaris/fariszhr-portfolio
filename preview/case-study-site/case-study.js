
/* Reusable section progression. The article is the only source of truth. */
(() => {
  const rail = document.querySelector('.toc');
  const sections = Array.from(document.querySelectorAll('.article > .chapter'));
  if (!rail || !sections.length) return;
  const links = sections.map((section, i) => {
    const heading = section.querySelector('h2');
    const label = section.dataset.navLabel || heading?.textContent.trim() || 'Section ' + (i + 1);
    if (!section.id) section.id = 'chapter-' + (i + 1);
    const link = document.createElement('a');
    link.href = '#' + encodeURIComponent(section.id);
    link.setAttribute('aria-label', label);
    const mark = document.createElement('span');
    mark.className = 'nav-mark';
    mark.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.className = 'nav-label';
    text.textContent = label;
    link.append(mark, text);
    return link;
  });
  rail.replaceChildren(...links);
  const compact = matchMedia('(min-width:651px) and (max-width:1000px)');
  function syncTitles() {
    links.forEach(link => {
      if (compact.matches) link.title = link.getAttribute('aria-label');
      else link.removeAttribute('title');
    });
  }
  function update() {
    const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    let active = 0;
    sections.forEach((section, i) => {
      if (section.getBoundingClientRect().top <= 125) active = i;
    });
    if (atBottom && window.scrollY > 0) active = sections.length - 1;
    links.forEach((link, i) => {
      if (i === active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
      link.dataset.passed = String(i < active);
    });
  }
  let pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; update(); });
  }
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('load', schedule, { once: true });
  compact.addEventListener('change', syncTitles);
  syncTitles();
  update();
})();
