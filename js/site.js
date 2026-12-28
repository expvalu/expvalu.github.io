// Timeline, commit chart and the projects carousel.
{
  // Entries open and close. Closed text stays out of the tab order.
  for (const button of document.querySelectorAll('.job > button')) {
    const more = document.getElementById(button.getAttribute('aria-controls'));
    const set = open => { button.setAttribute('aria-expanded', open); more.classList.toggle('shut', !open); more.inert = !open; };
    set(button.getAttribute('aria-expanded') === 'true');
    button.addEventListener('click', () => set(button.getAttribute('aria-expanded') !== 'true'));
  }

  // A link straight to a section lands before the demos above it are drawn, so land again once they are.
  if (performance.getEntriesByType('navigation')[0]?.type === 'navigate')
    addEventListener('DOMContentLoaded', () => document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' }));

  // What shipped, day by day. Bar height is how busy the day was.
  const chart = document.querySelector('.days'), row = chart.querySelector('div'), say = chart.querySelector('p');
  const most = Math.max(...DAYS.map(d => d[1])), months = { '09': 'Sep', 10: 'Oct', 11: 'Nov', 12: 'Dec' }, idle = say.innerHTML;
  const bars = DAYS.map(([, count]) => { const i = el('i'); i.style.height = count / most * 100 + '%'; row.append(i); return i; });
  let day = -1;
  const show = k => {
    if (k === day) return;
    bars[day]?.classList.remove('on');
    day = k;
    if (k < 0) { say.innerHTML = idle; return; }
    bars[k].classList.add('on');
    const [date, count, what] = DAYS[k], [m, d] = date.split('-');
    say.replaceChildren(el('b', { textContent: `${months[m]} ${+d}` }), count ? ` · ${what}` : ' · quiet day');
  };
  const over = e => { const r = row.getBoundingClientRect(); show(clamp(Math.floor((e.clientX - r.left) / r.width * DAYS.length), 0, DAYS.length - 1)); };
  row.addEventListener('pointermove', over);
  row.addEventListener('pointerdown', over);
  row.addEventListener('pointerleave', () => show(-1));
  row.addEventListener('blur', () => show(-1));
  row.addEventListener('keydown', e => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    show(clamp((day < 0 ? (step > 0 ? -1 : DAYS.length) : day) + step, 0, DAYS.length - 1));
  });

  // Projects: a native side-scroller with buttons on top
  const reel = document.querySelector('.reel'), slides = document.querySelector('.slides'), pages = [...slides.children];
  const now = reel.querySelector('b'), dots = [...reel.querySelectorAll('.bars button')], [prev, next] = reel.querySelectorAll('.turn');
  let page = 0;
  const fit = () => { slides.style.height = pages[page].offsetHeight + 'px'; };
  const mark = k => {
    page = k;
    now.textContent = '0' + (k + 1);
    dots.forEach((d, i) => d.setAttribute('aria-current', i === k));
    pages.forEach((p, i) => { p.inert = i !== k; });
    fit();
  };
  const go = k => {
    k = (k + pages.length) % pages.length;
    slides.scrollTo({ left: pages[k].offsetLeft - pages[0].offsetLeft, behavior: still ? 'auto' : 'smooth' });
    mark(k);
  };
  let settle = 0;
  slides.addEventListener('scroll', () => {
    clearTimeout(settle);
    settle = setTimeout(() => { const k = Math.round(slides.scrollLeft / (pages[1].offsetLeft - pages[0].offsetLeft)); if (k !== page) mark(clamp(k, 0, pages.length - 1)); }, 90);
  });
  prev.addEventListener('click', () => go(page - 1));
  next.addEventListener('click', () => go(page + 1));
  dots.forEach((d, i) => d.addEventListener('click', () => go(i)));
  reel.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') go(page - 1); if (e.key === 'ArrowRight') go(page + 1); });
  document.getElementById('to-cause').addEventListener('click', () => go(0));
  const fits = new ResizeObserver(fit);
  pages.forEach(p => fits.observe(p));
  mark(0);

  // Inside another page's frame, such as Claude's artifact viewer, a PDF can't open, so the resume shows on the page.
  const sheet = document.getElementById('sheet'), close = sheet.querySelector('button');
  for (const a of document.querySelectorAll('a[href="resume.pdf"]')) a.addEventListener('click', e => {
    if (window === window.top) return;           // a normal visit: let the PDF open
    e.preventDefault();
    sheet.querySelector('img').src = 'img/resume.png';
    sheet.showModal();
    sheet.scrollTop = 0;
  });
  close.addEventListener('click', () => sheet.close());
  sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
}
