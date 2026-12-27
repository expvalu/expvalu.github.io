// One board, three robots. The photos are the tabs.
{
  const canvas = document.getElementById('board'), side = document.getElementById('side'), panel = document.getElementById('bench');
  const tabs = [...document.querySelectorAll('.trio [role="tab"]')], make = { leadme: LeadMe, ember: Ember, infer: Infer }, made = {};
  let bot, steps = [], status, paused = still, toggle, was = '', wasPhase = -1;

  const sync = () => {
    if (bot.phase !== wasPhase) { wasPhase = bot.phase; steps.forEach((s, i) => s.classList.toggle('on', i === wasPhase)); }
    if (bot.line !== was) status.textContent = was = bot.line;
  };
  const board = stage(canvas, {
    step(dt) { if (paused) return false; bot.step(dt); sync(); },
    draw(ctx, w) { const k = w / 360; ctx.scale(k, k); bot.draw(ctx); }
  });
  const kick = () => { if (paused) hold(false); board.wake(); };
  function hold(on) { paused = on; toggle.textContent = on ? 'Play' : 'Pause'; if (!on) board.wake(); }

  function open(name, focus) {
    bot = made[name] ||= make[name]();
    for (const t of tabs) { const on = t.id === 'tab-' + name; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; if (on && focus) t.focus(); }
    panel.setAttribute('aria-labelledby', 'tab-' + name);
    canvas.setAttribute('aria-label', bot.label);
    canvas.style.touchAction = bot.drag ? 'none' : 'pan-y';
    canvas.style.cursor = bot.drag ? 'grab' : 'crosshair';
    steps = bot.loop.map(s => el('li', { textContent: s }));
    status = el('p', { className: 'say2' });
    toggle = el('button', { className: 'pill', type: 'button', onclick: () => hold(!paused) });
    const pills = bot.buttons.map(([label, run, sticky]) => {
      const b = el('button', { className: 'pill', type: 'button', textContent: label });
      if (sticky) b.setAttribute('aria-pressed', !!run.on);
      b.onclick = () => { if (sticky) { run.on = !run.on; b.setAttribute('aria-pressed', run.on); run(run.on); } else run(); kick(); sync(); };
      return b;
    });
    side.replaceChildren(
      el('h3', { textContent: bot.title }), el('p', { className: 'meta', textContent: bot.award }), el('p', { textContent: bot.about }),
      el('ol', { className: 'loop' }, ...steps), status, el('div', { className: 'pills' }, ...pills, toggle),
      el('p', { className: 'links' }, ...bot.links.map(([text, href]) => el('a', { href, textContent: text + ' ↗' })))
    );
    was = ''; wasPhase = -1;
    sync();
    hold(paused);
    board.paint();
  }

  tabs.forEach((t, i) => {
    t.addEventListener('click', () => open(t.id.slice(4)));
    t.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); open(tabs[(i + d + 3) % 3].id.slice(4), true); } });
  });
  let down = null;
  canvas.addEventListener('pointerdown', e => {
    down = [e.clientX, e.clientY];
    if (bot.drag) { bot.tap(...at(canvas, e, 360)); canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; kick(); }
  });
  canvas.addEventListener('pointermove', e => { if (bot.drag && down) bot.move(...at(canvas, e, 360)); });
  const up = e => {
    if (bot.drag) { bot.drop(); canvas.style.cursor = 'grab'; }
    else if (down && e.type === 'pointerup' && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 9) { bot.tap(...at(canvas, e, 360)); kick(); }
    down = null;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  open('ember');
}
