// Отпечаток закреплённой записи: сменился — значит, в игре её надо обновить. Считают и страница, и zalit.cjs.
const stamp = t => { const e = t.ed || {}; return [t.sound, t.id, t.start ?? '', t.end ?? '', ...Object.keys(e).sort().filter(k => e[k] != null).map(k => k + e[k])].join('|'); };
