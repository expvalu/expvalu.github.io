// The command search I wrote in Go for the OpenAI CLI, ported to the browser.
// Original: internal/commandsuggest in github.com/openai/openai-cli (Apache-2.0).
// The original also reads each command's long help text when nothing below matches.
function makeSearch(cat) {
  const isWord = c => c !== undefined && c !== '' && /[\p{L}\p{N}\p{M}]/u.test(c);
  const fields = s => s.split(/\s+/).filter(Boolean);
  const parts = s => s.split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
  const cut = (s, sep) => { const i = s.indexOf(sep); return i < 0 ? [s, '', false] : [s.slice(0, i), s.slice(i + sep.length), true]; };
  const prose = t => {
    t = t.toLowerCase();
    if (!/:\/\/|www\.|\]\(/.test(t)) return t;
    return fields(t).map(w => w.includes('](') ? w.slice(0, w.indexOf('](')) : /:\/\/|www\./.test(w) ? '' : w).join(' ');
  };
  // 0 for a whole word, 1 for a prefix, -1 for no match
  const wordIn = (text, word) => {
    let best = -1, at = 0;
    for (;;) {
      const i = text.indexOf(word, at);
      if (i < 0 || at >= text.length) return best;
      if (i === 0 || !isWord(text[i - 1])) {
        if (i + word.length === text.length || !isWord(text[i + word.length])) return 0;
        best = 1;
      }
      at = i + word.length;
    }
  };
  const plural = (a, b) => {
    if (a.length > b.length) [a, b] = [b, a];
    if (a.length < 3) return false;
    if (b.length === a.length + 1 && b === a + 's') return !/(us|ss)$/.test(b);
    if (b.length === a.length + 2 && b === a + 'es') return /(ch|sh|s|x)$/.test(a);
    return a.endsWith('y') && b.endsWith('ies') && a.slice(0, -1) === b.slice(0, -3);
  };
  const oneEdit = (a, b) => {
    if (a.length < b.length) [a, b] = [b, a];
    if (a.length - b.length > 1) return false;
    let i = 0;
    while (i < b.length && a[i] === b[i]) i++;
    if (i === a.length) return true;
    if (a.length !== b.length) return a.slice(i + 1) === b.slice(i);
    return a.slice(i + 1) === b.slice(i + 1) || (i + 1 < a.length && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  };
  const article = w => w === 'the' || w === 'a' || w === 'an';
  const noun = (n, op) => {
    if (op === 'list') n = n.replace(/^all /, '');
    for (const p of ['the ', 'my ', 'a ', 'an ']) if (n.startsWith(p)) n = n.slice(p.length);
    return op === 'create' ? n.replace(/^new /, '') : n;
  };
  const conversion = text => {
    const [verb, rest, ok] = cut(text, ' ');
    if (!ok) return '';
    let from, to, hit;
    if (/^(converts?|turn|transforms?|translates?|change)$/.test(verb)) {
      [from, to, hit] = cut(rest, ' into ');
      if (!hit) [from, to, hit] = cut(rest, ' to ');
    } else if (/^(generates?|produces?)$/.test(verb)) [to, from, hit] = cut(rest, ' from ');
    return hit && from && to ? noun(from, '') + ' to ' + noun(to, '') : '';
  };
  const heading = q => conversion(q) || (q.includes(' to ') ? q : '');

  const verbs = new Set(cat.filter(c => c.path).map(c => c.path.split(' ').pop()));
  const entries = cat.map(c => {
    const command = ('openai ' + c.text).toLowerCase(), [path, args, flags] = cut(command, ' -');
    const routeWords = c.path ? parts(c.path) : [];
    return {
      path, args: flags ? '-' + args : args, prose: prose(c.desc), routeWords, length: command.length,
      resourceWords: c.path ? routeWords.length - parts(c.path.split(' ').pop()).length : 0,
      direction: c.path ? conversion(c.desc.toLowerCase().split(/[.;\n]/)[0]) : '',
      phrases: (c.phrases || []).map(p => ({ any: p[0] === '~', text: p.replace(/^~/, '').toLowerCase() })).map(p => ({ ...p, terms: p.text.split(' ') }))
    };
  });

  const resourceRequest = q => {
    q = q.replace(/\?$/, '');
    for (const p of ['how do i ', 'how can i ', 'i want to ', 'please ']) if (q.startsWith(p)) q = q.slice(p.length);
    let [verb, subject, ok] = cut(q, ' ');
    if (!ok) return null;
    let op = verb;
    if (verb === 'look') { if (!subject.startsWith('up ')) return null; subject = subject.slice(3); op = 'retrieve'; }
    else if (verb === 'enumerate') op = 'list';
    else if (verb === 'find') { if (subject.startsWith('all ')) op = 'list'; else if (subject.endsWith(' by id')) op = 'retrieve'; }
    else if (verb === 'start') { if (/^(a )?new /.test(subject)) op = 'create'; }
    else if (/^(show|see|display|get|fetch)$/.test(verb)) {
      subject = subject.replace(/^me /, '');
      const object = cut(cut(subject, ' in ')[0], ' for ')[0];
      const many = object.startsWith('all ') || (object.endsWith('s') && !/(ss|us)$/.test(object) && !/^an? /.test(object));
      op = many && !subject.endsWith(' by id') ? 'list' : 'retrieve';
    } else if (/^(make|add)$/.test(verb)) op = 'create';
    else if (/^(modify|change|edit)$/.test(verb)) op = 'update';
    else if (verb === 'remove') op = 'delete';
    if (!verbs.has(verb) && !verbs.has(op)) return null;
    if (subject.startsWith('-') || subject.includes(' -') || /[^\p{L}\p{N}\p{M}\- ]/u.test(subject)) return null;
    if (op === 'retrieve') subject = subject.replace(/ by id$/, '');
    let [object, parent, scoped] = cut(subject, ' in ');
    if (!scoped) [object, parent, scoped] = cut(subject, ' for ');
    object = noun(object, op);
    if (!object) return null;
    if (scoped) { parent = noun(parent, ''); if (!parent) return null; object = parent + ' ' + object; }
    return { verb, op, resource: fields(object.replace(/-/g, ' ')) };
  };
  const matchResource = (r, c, e, rank) => {
    if (!c.path || r.resource.length > e.resourceWords) return false;
    const name = c.path.split(' ').pop(), literal = r.verb === name;
    if (!literal && r.op !== name) return false;
    const start = e.resourceWords - r.resource.length;
    if (!r.resource.every((w, i) => w === e.routeWords[start + i] || plural(w, e.routeWords[start + i]))) return false;
    rank[0] = start; if (!literal) rank[1] = 1; rank[5] = e.length;
    return true;
  };
  const NONE = 0, RESOURCE = 1, REORDERED = 2, PREFIX = 3, EXACT = 4, ROUTE = 5;
  const matchPhrase = (p, q, words) => {
    if (p.text === q) return EXACT;
    if (p.text.startsWith(q)) return PREFIX;
    if (!p.any || words.length > p.terms.length) return NONE;
    const terms = p.terms.slice(), bare = s => s.replace(/s$/, '');
    let content = 0;
    for (let i = 0; i < words.length; i++) {
      if (!article(words[i])) content++;
      const at = terms.findIndex(t => bare(t) === bare(words[i]) || (i === words.length - 1 && t.startsWith(words[i])));
      if (at < 0) return NONE;
      terms.splice(at, 1);
    }
    return content < 2 ? NONE : REORDERED;
  };
  const rankWords = (e, q, words, rank) => {
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      let s = wordIn(e.path, w);
      if (s !== 0 && !words.slice(0, i).includes(w) && e.routeWords.some(t => plural(t, w))) s = 0;
      if (s < 0) {
        s = wordIn(e.args, w);
        if (s >= 0) rank[1]++;
        else { s = wordIn(e.prose, w); if (s === 1 && w.length < 3) return false; rank[0]++; }
      }
      if (s < 0) return false;
      rank[2] += s;
    }
    if (rank[0] === 0) { if (!e.routeWords.length) rank[3] = 1; rank[5] = e.length; }
    if (e.path !== q && !e.path.endsWith(' ' + q)) rank[4] = wordIn(e.path, q) < 0 ? 2 : 1;
    return true;
  };
  const literal = (q, words, dir) => {
    const out = [], route = q.replace(/^openai /, ''), req = resourceRequest(route);
    entries.forEach((e, i) => {
      const c = cat[i], rank = [0, 0, 0, 0, 0, 0];
      let task = NONE;
      if (c.path && c.path === route) task = ROUTE;
      else if (c.title && c.title.toLowerCase() === q) task = EXACT;
      else if (words.length > 1) for (const p of e.phrases) {
        task = Math.max(task, matchPhrase(p, q, words));
        if (dir && !p.any && p.text === dir) task = EXACT;
      }
      if (!task && dir && e.direction === dir) { task = RESOURCE; rankWords(e, q, words, rank); }
      if (!task && req && matchResource(req, c, e, rank)) task = RESOURCE;
      if (task || rankWords(e, q, words, rank)) out.push({ i, task, rank });
    });
    return out;
  };
  // Relax conversational wording only when the literal search found nothing.
  const relax = q => {
    if (q.startsWith('-') || q.includes(' -')) return q;
    const original = q;
    q = q.replace(/['’]s /g, ' ');
    if (/[^\p{L}\p{N}\p{M} \-?]/u.test(q)) return original;
    q = q.replace(/\?$/, '');
    for (const p of ['how do i ', 'how can i ', 'i want to ', 'please ', 'what was my ', 'what was our ']) if (q.startsWith(p)) q = q.slice(p.length);
    const words = fields(q.replace(/-/g, ' ')), list = words.includes('list') || words.includes('ls');
    return words.filter(w => !((list && w === 'all') || w === 'my' || article(w))).join(' ');
  };
  const recover = (e, words) => {
    if (words.length > e.routeWords.length) return -1;
    let edits = 0;
    for (const w of words) {
      if (w === 'ls' && e.routeWords.includes('list')) continue;
      let strict = false, near = false;
      for (const t of e.routeWords) {
        if (t.startsWith(w) || plural(t, w)) { strict = true; break; }
        if (!edits && w.length >= 4 && t.length >= 4 && oneEdit(t, w) && /^[a-z]+$/.test(w)) near = true;
      }
      if (!strict) { if (!near) return -1; edits++; }
    }
    return edits;
  };
  return query => {
    let words = fields(query.toLowerCase());
    if (!words.length) return [];
    let q = words.join(' '), dir = heading(q), m = literal(q, words, dir);
    if (!m.length) {
      const natural = relax(q);
      if (natural && natural !== q) { q = natural; words = fields(q); dir = heading(q); m = literal(q, words, dir); }
    }
    if (!m.length) {
      words = fields(q.replace(/^openai /, ''));
      entries.forEach((e, i) => { const n = cat[i].path ? recover(e, words) : -1; if (n >= 0) m.push({ i, task: NONE, rank: [n, e.routeWords.length, e.length] }); });
    }
    const [from, to, ok] = cut(dir, ' to ');
    if (ok && from !== to) m = m.filter(x => !(x.task < EXACT && entries[x.i].direction === to + ' to ' + from));
    m.sort((a, b) => b.task - a.task || cmp(a.rank, b.rank));
    const out = m.map(x => x.i);
    cat.forEach((c, i) => { if (c.title && !out.includes(i) && words.length && rankWords({ path: '', args: '', prose: prose(c.title), routeWords: [], length: 0 }, q, words, [0, 0, 0, 0, 0, 0])) out.push(i); });
    return out;
  };
  function cmp(a, b) { for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k] - b[k]; return 0; }
}
if (typeof module !== 'undefined') module.exports = makeSearch;
