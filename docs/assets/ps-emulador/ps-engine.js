'use strict';
/* Motor del emulador de PowerShell: parser, evaluador de expresiones, canalización y formato de salida. */
const PS = { vars: {}, cmds: {}, aliases: {}, externals: {}, types: {}, state: {}, print: () => {}, readHost: async () => '' };
class PSError extends Error { constructor(msg, id) { super(msg); this.id = id || 'RuntimeException'; } }
const lc = s => String(s).toLowerCase();
const toArr = v => (v === undefined || v === null) ? [] : Array.isArray(v) ? v : [v];
const unwrap = a => a.length === 0 ? null : a.length === 1 ? a[0] : a;
function mk(type, props, methods) {
  const o = Object.assign({}, props);
  Object.defineProperty(o, '__t', { value: type, enumerable: false, writable: true });
  if (methods) Object.defineProperty(o, '__m', { value: methods, enumerable: false });
  return o;
}
PS.mk = mk; PS.PSError = PSError; PS.toArr = toArr; PS.lc = lc;

/* ---------- utilidades de texto ---------- */
function skipQuote(s, j) {
  const q = s[j];
  for (let k = j + 1; k < s.length; k++) {
    if (q === '"' && s[k] === '`') { k++; continue; }
    if (s[k] === q) { if (s[k + 1] === q) { k++; continue; } return k; }
  }
  return -1;
}
function matchClose(s, i) {
  let d = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === "'" || c === '"') { const e = skipQuote(s, j); if (e < 0) return -1; j = e; continue; }
    if ('([{'.includes(c)) d++;
    else if (')]}'.includes(c)) { d--; if (d === 0) return j; }
  }
  return -1;
}
function splitTop(s, sep) {
  const parts = []; let cur = '', d = 0;
  for (let j = 0; j < s.length; j++) {
    const c = s[j];
    if (c === "'" || c === '"') { const e = skipQuote(s, j); if (e < 0) { cur += s.slice(j); break; } cur += s.slice(j, e + 1); j = e; continue; }
    if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--;
    if (d === 0 && (sep === 'stmt' ? (c === ';' || c === '\n') : c === sep)) { parts.push(cur); cur = ''; continue; }
    cur += c;
  }
  parts.push(cur); return parts;
}
function stripComments(src) {
  return src.split('\n').map(line => {
    for (let j = 0; j < line.length; j++) {
      const c = line[j];
      if (c === "'" || c === '"') { const e = skipQuote(line, j); if (e < 0) return line; j = e; continue; }
      if (c === '#' && (j === 0 || /\s/.test(line[j - 1]))) return line.slice(0, j);
    }
    return line;
  }).join('\n');
}
/* ¿Falta cerrar comillas/paréntesis o hay una continuación con acento grave? */
PS.isIncomplete = function (s) {
  if (/`\s*$/.test(s)) return 'bt';
  let d = 0;
  for (let j = 0; j < s.length; j++) {
    const c = s[j];
    if (c === "'" || c === '"') { const e = skipQuote(s, j); if (e < 0) return 'open'; j = e; continue; }
    if (c === '#' && (j === 0 || /\s/.test(s[j - 1]))) { const n = s.indexOf('\n', j); if (n < 0) break; j = n; continue; }
    if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--;
  }
  return d > 0 ? 'open' : false;
};

/* ---------- conversión a texto ---------- */
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const p2 = n => String(n).padStart(2, '0');
function str(v) {
  if (v === null || v === undefined) return '';
  if (v === true) return 'True'; if (v === false) return 'False';
  if (v instanceof Date) return `${DIAS[v.getDay()]}, ${v.getDate()} de ${MESES[v.getMonth()]} de ${v.getFullYear()} ${p2(v.getHours())}:${p2(v.getMinutes())}:${p2(v.getSeconds())}`;
  if (Array.isArray(v)) return v.map(str).join(', ');
  if (typeof v === 'object') {
    if (v.__block !== undefined) return v.__block;
    if (v.__t === 'SecureString') return 'System.Security.SecureString';
    if (v.__t === 'Short') return v.toString();
    if (v.__t === 'IdentityRef') return v.Value;
    return '@{' + Object.keys(v).map(k => k + '=' + str(v[k])).join('; ') + '}';
  }
  return String(v);
}
PS.str = str;
function truthy(v) { if (Array.isArray(v)) return v.length > 0; if (typeof v === 'string') return v.length > 0; return !!v; }

/* ---------- acceso a miembros ---------- */
function getProp(o, name) {
  if (o === null || o === undefined) return null;
  const n = lc(name);
  if (Array.isArray(o)) {
    if (n === 'count' || n === 'length') return o.length;
    return o.map(x => getProp(x, name)).filter(x => x !== null);
  }
  if (typeof o === 'string') return n === 'length' ? o.length : null;
  if (o instanceof Date) {
    const m = { year: o.getFullYear(), month: o.getMonth() + 1, day: o.getDate(), hour: o.getHours(), minute: o.getMinutes(), second: o.getSeconds(), dayofweek: DIAS[o.getDay()] };
    return m[n] !== undefined ? m[n] : null;
  }
  if (typeof o !== 'object') return null;
  if (name in o) return o[name];
  const k = Object.keys(o).find(k => lc(k) === n);
  return k !== undefined ? o[k] : null;
}
PS.getProp = getProp;
async function callMethod(o, name, args) {
  const n = lc(name);
  if (typeof o === 'string') {
    const m = {
      toupper: () => o.toUpperCase(), tolower: () => o.toLowerCase(), trim: () => o.trim(),
      contains: a => o.toLowerCase().includes(lc(a)), replace: (a, b) => o.split(a).join(b),
      startswith: a => lc(o).startsWith(lc(a)), endswith: a => lc(o).endsWith(lc(a)),
      substring: (a, b) => b === undefined ? o.substring(a) : o.substr(a, b), split: a => o.split(a),
      tostring: () => o, indexof: a => o.indexOf(a)
    };
    if (m[n]) return m[n](...args);
  } else if (Array.isArray(o)) {
    if (n === 'contains') return o.some(x => lc(str(x)) === lc(str(args[0])));
    if (n === 'tostring') return str(o);
  } else if (o && typeof o === 'object') {
    const ms = o.__m;
    if (ms) { const k = Object.keys(ms).find(k => lc(k) === n); if (k) return await ms[k](...args); }
    if (n === 'tostring') return str(o);
    if (n === 'gettype') return o.__t || 'Object';
  }
  throw new PSError(`No se encuentra el método '${name}' en este objeto.`, 'MethodNotFound');
}

/* ---------- tokenizador de expresiones ---------- */
function tokExpr(s) {
  const t = []; let i = 0;
  const valueLike = () => { const p = t[t.length - 1]; return p && ['str', 'dstr', 'var', 'sub', 'arr', 'idx', 'num'].includes(p.t); };
  while (i < s.length) {
    const c = s[i], rest = s.slice(i);
    if (/\s/.test(c)) { i++; continue; }
    if (c === "'" || c === '"') {
      const e = skipQuote(s, i); if (e < 0) throw new PSError('Falta el terminador en la cadena.', 'ParseError');
      const body = s.slice(i + 1, e);
      t.push(c === "'" ? { t: 'str', v: body.replace(/''/g, "'") } : { t: 'dstr', v: body.replace(/""/g, '"') }); i = e + 1; continue;
    }
    if ((c === '$' || c === '@') && s[i + 1] === '(') { const e = matchClose(s, i + 1); if (e < 0) throw new PSError('Falta el paréntesis de cierre.', 'ParseError'); t.push({ t: c === '$' ? 'sub' : 'arr', v: s.slice(i + 2, e) }); i = e + 1; continue; }
    if (c === '@' && s[i + 1] === '{') { const e = matchClose(s, i + 1); if (e < 0) throw new PSError('Falta la llave de cierre.', 'ParseError'); t.push({ t: 'hash', v: s.slice(i + 2, e) }); i = e + 1; continue; }
    if (c === '(') { const e = matchClose(s, i); if (e < 0) throw new PSError('Falta el paréntesis de cierre.', 'ParseError'); t.push({ t: 'sub', v: s.slice(i + 1, e) }); i = e + 1; continue; }
    if (c === '{') { const e = matchClose(s, i); if (e < 0) throw new PSError('Falta la llave de cierre.', 'ParseError'); t.push({ t: 'block', v: s.slice(i + 1, e) }); i = e + 1; continue; }
    if (c === '[') {
      const e = matchClose(s, i); if (e < 0) throw new PSError('Falta el corchete de cierre.', 'ParseError');
      const inner = s.slice(i + 1, e);
      if (!valueLike() && /^[A-Za-z.]+$/.test(inner)) t.push({ t: 'cast', v: lc(inner) }); else t.push({ t: 'idx', v: inner });
      i = e + 1; continue;
    }
    let m;
    if ((m = /^\$(\{[^}]+\}|[A-Za-z_?][\w:]*)/.exec(rest))) { t.push({ t: 'var', v: m[1].replace(/^\{|\}$/g, '') }); i += m[0].length; continue; }
    if ((m = /^\d+(\.\d+)?/.exec(rest))) { t.push({ t: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue; }
    if ((m = /^-(and|or|xor|not|eq|ne|gt|lt|ge|le|like|notlike|match|notmatch|contains|notcontains|in|notin|replace|join|split|is|isnot|f|ceq|ieq)(?![\w-])/i.exec(rest))) { t.push({ t: 'op', v: lc(m[1]) }); i += m[0].length; continue; }
    if (rest.startsWith('..')) { t.push({ t: 'p', v: '..' }); i += 2; continue; }
    if ('.,+-*/%!'.includes(c)) { t.push({ t: 'p', v: c }); i++; continue; }
    if ((m = /^[A-Za-z_][\w\\:.]*/.exec(rest))) { t.push({ t: 'word', v: m[0] }); i += m[0].length; continue; }
    throw new PSError(`Carácter inesperado '${c}' en la expresión.`, 'ParseError');
  }
  return t;
}

/* ---------- expansión de cadenas con comillas dobles ---------- */
async function expandStr(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '`') { const n = s[++i]; out += n === 'n' ? '\n' : n === 't' ? '\t' : (n === undefined ? '' : n); continue; }
    if (c === '$' && s[i + 1] === '(') { const e = matchClose(s, i + 1); if (e > 0) { out += str(unwrap(await runStatements(s.slice(i + 2, e)))); i = e; continue; } }
    if (c === '$') {
      const m = /^\$(\{[^}]+\}|env:\w+|[A-Za-z_?]\w*)/.exec(s.slice(i));
      if (m) { out += str(lookupVar(m[1].replace(/^\{|\}$/g, ''))); i += m[0].length - 1; continue; }
    }
    out += c;
  }
  return out;
}

/* ---------- variables ---------- */
function lookupVar(name) {
  const n = lc(name);
  if (n === 'true') return true; if (n === 'false') return false; if (n === 'null') return null;
  if (n.startsWith('env:')) {
    const e = { computername: PS.state.hostname, username: 'Alumno', userprofile: 'C:\\Users\\Alumno', systemroot: 'C:\\Windows', os: 'Windows_NT', userdomain: PS.state.hostname };
    const v = e[n.slice(4)]; return v === undefined ? null : v;
  }
  if (n === 'pwd') return PS.state.cwd;
  if (n === 'home') return 'C:\\Users\\Alumno';
  if (n === 'psversiontable') return mk('PSVersionTable', { PSVersion: '5.1.22621.2506', PSEdition: 'Desktop', BuildVersion: '10.0.22621.2506' });
  const k = Object.keys(PS.vars).find(k => lc(k) === n);
  return k !== undefined ? PS.vars[k] : null;
}
PS.lookupVar = lookupVar;
function setVar(name, v) { const k = Object.keys(PS.vars).find(k => lc(k) === lc(name)); PS.vars[k !== undefined ? k : name] = v; }

/* ---------- evaluador de expresiones (descenso recursivo) ---------- */
function wildcard(p) { return new RegExp('^' + String(p).replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i'); }
PS.wildcard = wildcard;
function eqv(a, b) { if (typeof a === 'string' || typeof b === 'string') return lc(str(a)) === lc(str(b)); return a === b; }
function cmpOp(op, l, r) {
  const one = (a) => {
    switch (op) {
      case 'eq': case 'ieq': case 'ceq': return eqv(a, r);
      case 'ne': return !eqv(a, r);
      case 'gt': return a > r; case 'lt': return a < r; case 'ge': return a >= r; case 'le': return a <= r;
      case 'like': return wildcard(r).test(str(a)); case 'notlike': return !wildcard(r).test(str(a));
      case 'match': return new RegExp(r, 'i').test(str(a)); case 'notmatch': return !new RegExp(r, 'i').test(str(a));
    }
  };
  if (Array.isArray(l) && !['contains', 'notcontains', 'in', 'notin'].includes(op)) return l.filter(one);
  switch (op) {
    case 'contains': return toArr(l).some(x => eqv(x, r)); case 'notcontains': return !toArr(l).some(x => eqv(x, r));
    case 'in': return toArr(r).some(x => eqv(x, l)); case 'notin': return !toArr(r).some(x => eqv(x, l));
    case 'replace': { const [a, b] = toArr(r); return str(l).replace(new RegExp(a, 'gi'), b === undefined ? '' : b); }
    case 'split': return str(l).split(r);
    case 'join': return toArr(l).map(str).join(r === undefined ? '' : r);
    case 'f': return str(l);
  }
  return one(l);
}
function castTo(type, v) {
  switch (type) {
    case 'int': case 'int32': case 'long': return parseInt(v, 10);
    case 'double': case 'float': case 'decimal': return parseFloat(v);
    case 'string': return str(v);
    case 'bool': return truthy(v);
    case 'array': return toArr(v);
    case 'datetime': return new Date(v);
    default: return v;
  }
}
async function evalExpr(src) {
  const p = { t: tokExpr(src), i: 0 };
  if (!p.t.length) return null;
  const v = await pOr(p);
  if (p.i < p.t.length) throw new PSError(`Token inesperado '${p.t[p.i].v}' en la expresión o la instrucción.`, 'ParseError');
  return v;
}
PS.evalExpr = evalExpr;
const peek = p => p.t[p.i];
const isOp = (p, ...ops) => { const k = peek(p); return k && k.t === 'op' && ops.includes(k.v); };
const isP = (p, ...ps) => { const k = peek(p); return k && k.t === 'p' && ps.includes(k.v); };
async function pOr(p) { let l = await pAnd(p); while (isOp(p, 'or', 'xor')) { const o = p.t[p.i++].v; const r = await pAnd(p); l = o === 'or' ? (truthy(l) || truthy(r)) : (truthy(l) !== truthy(r)); } return l; }
async function pAnd(p) { let l = await pNot(p); while (isOp(p, 'and')) { p.i++; const r = await pNot(p); l = truthy(l) && truthy(r); } return l; }
async function pNot(p) { if (isOp(p, 'not') || isP(p, '!')) { p.i++; return !truthy(await pNot(p)); } return pCmp(p); }
async function pCmp(p) {
  let l = await pComma(p);
  while (isOp(p, 'eq', 'ne', 'gt', 'lt', 'ge', 'le', 'like', 'notlike', 'match', 'notmatch', 'contains', 'notcontains', 'in', 'notin', 'replace', 'split', 'join', 'f', 'ceq', 'ieq', 'is', 'isnot')) {
    const o = p.t[p.i++].v; const r = await pComma(p);
    l = (o === 'is' || o === 'isnot') ? (o === 'is') : cmpOp(o, l, r);
  }
  return l;
}
async function pComma(p) {
  const first = await pAdd(p);
  if (!isP(p, ',')) return first;
  const items = [first];
  while (isP(p, ',')) { p.i++; items.push(await pAdd(p)); }
  return items;
}
async function pAdd(p) {
  let l = await pMul(p);
  while (isP(p, '+', '-')) {
    const o = p.t[p.i++].v; const r = await pMul(p);
    if (o === '+') l = (Array.isArray(l)) ? l.concat(r) : (typeof l === 'string' || typeof r === 'string') ? str(l) + str(r) : l + r; else l = l - r;
  }
  return l;
}
async function pMul(p) {
  let l = await pRange(p);
  while (isP(p, '*', '/', '%')) { const o = p.t[p.i++].v; const r = await pRange(p); l = o === '*' ? (typeof l === 'string' ? l.repeat(r) : l * r) : o === '/' ? l / r : l % r; }
  return l;
}
async function pRange(p) {
  const l = await pUnary(p);
  if (isP(p, '..')) { p.i++; const r = await pUnary(p); const a = []; for (let i = l; l <= r ? i <= r : i >= r; l <= r ? i++ : i--) a.push(i); return a; }
  return l;
}
async function pUnary(p) {
  if (isP(p, '-')) { p.i++; return -(await pUnary(p)); }
  if (isP(p, '+')) { p.i++; return +(await pUnary(p)); }
  const k = peek(p);
  if (k && k.t === 'cast') { p.i++; return castTo(k.v, await pUnary(p)); }
  return pPostfix(p);
}
async function pPostfix(p) {
  let v = await pPrimary(p);
  for (;;) {
    const k = peek(p);
    if (k && k.t === 'p' && k.v === '.') {
      const w = p.t[p.i + 1];
      if (!w || w.t !== 'word') break;
      p.i += 2;
      const names = w.v.split('.');
      for (let ni = 0; ni < names.length; ni++) {
        const nm = names[ni]; const nx = peek(p);
        if (ni === names.length - 1 && nx && nx.t === 'sub') {
          p.i++;
          const argSrc = nx.v.trim();
          const args = argSrc ? await Promise.all(splitTop(argSrc, ',').map(a => evalExpr(a))) : [];
          v = await callMethod(v, nm, args);
        } else v = getProp(v, nm);
      }
      continue;
    }
    if (k && k.t === 'idx') {
      p.i++; const ix = await evalExpr(k.v);
      if (Array.isArray(v)) v = v[ix < 0 ? v.length + ix : ix] ?? null;
      else if (v && typeof v === 'object') v = getProp(v, str(ix));
      else if (typeof v === 'string') v = v[ix] ?? null;
      continue;
    }
    break;
  }
  return v;
}
async function pPrimary(p) {
  const k = p.t[p.i++];
  if (!k) throw new PSError('Falta una expresión después del operador.', 'ParseError');
  switch (k.t) {
    case 'num': {
      const n = peek(p);
      if (n && n.t === 'word' && /^(kb|mb|gb|tb)$/i.test(n.v)) { p.i++; return k.v * Math.pow(1024, { kb: 1, mb: 2, gb: 3, tb: 4 }[lc(n.v)]); }
      return k.v;
    }
    case 'str': return k.v;
    case 'dstr': return expandStr(k.v);
    case 'var': return lookupVar(k.v);
    case 'sub': return unwrap(await runStatements(k.v));
    case 'arr': return await runStatements(k.v);
    case 'block': return { __block: k.v, __t: 'ScriptBlock' };
    case 'hash': {
      const o = {};
      for (const part of splitTop(k.v, 'stmt')) {
        if (!part.trim()) continue;
        const ix = part.indexOf('='); if (ix < 0) throw new PSError('Literal de tabla hash no válido.', 'ParseError');
        o[part.slice(0, ix).trim()] = await evalExpr(part.slice(ix + 1));
      }
      return mk('Hashtable', o);
    }
    case 'word': return k.v;
    case 'op': if (k.v === 'not') return !truthy(await pUnary(p)); // fallthrough
    default: throw new PSError(`Token inesperado '${k.v}' en la expresión o la instrucción.`, 'ParseError');
  }
}

/* ---------- ejecución de instrucciones y canalizaciones ---------- */
async function runStatements(src, onStmt) {
  let all = [];
  for (const st of splitTop(stripComments(src), 'stmt')) {
    if (!st.trim()) continue;
    const out = await execStatement(st.trim());
    if (onStmt) await onStmt(out); else all = all.concat(out);
  }
  return all;
}
PS.runStatements = runStatements;
async function execStatement(st) {
  const m = /^\$([A-Za-z_]\w*|\{[^}]+\})\s*(\+|-)?=(?!=)\s*([\s\S]*)$/.exec(st);
  if (m) {
    const name = m[1].replace(/^\{|\}$/g, '');
    let val = unwrap(await execPipeline(m[3].trim()));
    if (m[2]) { const cur = lookupVar(name); val = m[2] === '+' ? (Array.isArray(cur) ? cur.concat(val) : (typeof cur === 'string' ? cur + str(val) : cur + val)) : cur - val; }
    setVar(name, val); return [];
  }
  return execPipeline(st);
}
function isCommandStart(seg) {
  const c = seg[0];
  if ('$"\'(@[-!+{0123456789'.includes(c)) return false;
  return true;
}
async function execPipeline(st) {
  const segs = splitTop(st, '|'); let data = [];
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i].trim();
    if (!seg) throw new PSError('Un elemento vacío no es válido en una canalización.', 'EmptyPipeElement');
    if (i === 0 && !isCommandStart(seg)) data = toArr(await evalExpr(seg));
    else data = await invoke(seg, i === 0 ? null : data);
  }
  return data;
}
PS.execPipeline = execPipeline;

/* tokenizador de argumentos de un comando */
async function tokArgs(s) {
  const toks = []; let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === ',') { toks.push({ t: 'comma' }); i++; continue; }
    if (c === '`' && /\s/.test(s[i + 1] || ' ')) { i++; continue; }
    if (c === "'" || c === '"') { const e = skipQuote(s, i); if (e < 0) throw new PSError('Falta el terminador en la cadena.', 'ParseError'); toks.push({ t: 'val', v: c === "'" ? s.slice(i + 1, e).replace(/''/g, "'") : await expandStr(s.slice(i + 1, e).replace(/""/g, '"')) }); i = e + 1; continue; }
    if (c === '(' || ((c === '@' || c === '$') && s[i + 1] === '(')) {
      const o = c === '(' ? i : i + 1; const e = matchClose(s, o); if (e < 0) throw new PSError('Falta el paréntesis de cierre.', 'ParseError');
      const inner = s.slice(o + 1, e); const out = await runStatements(inner);
      toks.push({ t: 'val', v: c === '@' ? out : unwrap(out) }); i = e + 1; continue;
    }
    if (c === '{') { const e = matchClose(s, i); if (e < 0) throw new PSError('Falta la llave de cierre.', 'ParseError'); toks.push({ t: 'val', v: { __block: s.slice(i + 1, e), __t: 'ScriptBlock' } }); i = e + 1; continue; }
    if (c === '@' && s[i + 1] === '{') { const e = matchClose(s, i + 1); toks.push({ t: 'val', v: await evalExpr(s.slice(i, e + 1)) }); i = e + 1; continue; }
    let j = i;
    while (j < s.length && !/[\s,]/.test(s[j]) && !(s[j] === '(' && j > i && !s[i].startsWith('$'))) {
      if (s[j] === '(' || s[j] === '[') { const e = matchClose(s, j); if (e < 0) break; j = e + 1; continue; }
      if (s[j] === '"' || s[j] === "'") { const e = skipQuote(s, j); if (e < 0) break; j = e + 1; continue; }
      j++;
    }
    const raw = s.slice(i, j); i = j;
    let m;
    if ((m = /^-([A-Za-z]\w*)(?::(.*))?$/.exec(raw))) {
      const tk = { t: 'param', name: m[1] };
      if (m[2] !== undefined && m[2] !== '') tk.val = await wordVal(m[2]);
      toks.push(tk);
    } else toks.push({ t: 'val', v: await wordVal(raw) });
  }
  return toks;
}
async function wordVal(raw) {
  if (raw[0] === '$') return evalExpr(raw);
  if (/^-?\d+(\.\d+)?$/.test(raw)) return parseFloat(raw);
  return raw;
}

async function invoke(seg, input) {
  const sp = /^(\S+)\s*([\s\S]*)$/.exec(seg);
  let name = sp[1], argSrc = sp[2];
  if (/^[%?]./.test(name)) { argSrc = name.slice(1) + ' ' + argSrc; name = name[0]; }
  if (name === '&') { const sp2 = /^(\S+)\s*([\s\S]*)$/.exec(argSrc); name = sp2[1].replace(/^['"]|['"]$/g, ''); argSrc = sp2[2]; }
  const key = lc(name);
  const real = PS.aliases[key] ? lc(PS.aliases[key]) : key;
  const def = PS.cmds[real];
  const toks = await tokArgs(argSrc);
  if (!def) {
    const ext = PS.externals[real];
    if (ext) {
      const args = []; for (const t of toks) if (t.t === 'val') args.push(str(t.v)); else if (t.t === 'param') args.push('-' + t.name + (t.val !== undefined ? ':' + str(t.val) : ''));
      return toArr(await ext(args, input));
    }
    throw new PSError(`${name} : El término '${name}' no se reconoce como nombre de un cmdlet, función, archivo de script o programa ejecutable. Compruebe si escribió correctamente el nombre o, si incluyó una ruta de acceso, compruebe que dicha ruta es correcta e inténtelo de nuevo.`, 'CommandNotFoundException');
  }
  if (def.admin && !PS.state.admin) throw new PSError('Acceso denegado. Esta operación requiere ejecutar PowerShell como administrador.', 'UnauthorizedAccessException');
  const names = (def.params || []).concat(def.switches || []);
  const resolve = n => {
    const l = lc(n);
    let f = names.find(x => lc(x) === l); if (f) return f;
    if (def.alias && def.alias[l]) return def.alias[l];
    if (['force', 'verbose', 'erroraction', 'whatif', 'confirm', 'passthru'].includes(l) && !names.some(x => lc(x) === l)) return '_ignored';
    const c = names.filter(x => lc(x).startsWith(l));
    if (c.length === 1) return c[0];
    throw new PSError(`No se encuentra ningún parámetro que coincida con el nombre de parámetro '${n}'.`, 'ParameterBindingException');
  };
  const a = {}; const pos = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.t === 'param') {
      const cn = resolve(t.name);
      if (cn === '_ignored') { if (t.val === undefined && toks[i + 1] && toks[i + 1].t === 'val' && ['erroraction'].includes(lc(t.name))) i++; continue; }
      if ((def.switches || []).includes(cn)) { a[cn] = t.val === undefined ? true : truthy(t.val); continue; }
      let v = t.val;
      if (v === undefined) {
        const nx = toks[i + 1];
        if (!nx || nx.t !== 'val') throw new PSError(`Falta un argumento para el parámetro '${cn}'. Se esperaba un argumento de tipo cadena.`, 'MissingArgument');
        i++; v = nx.v;
        while (toks[i + 1] && toks[i + 1].t === 'comma' && toks[i + 2] && toks[i + 2].t === 'val') { v = toArr(v).concat([toks[i + 2].v]); i += 2; }
      }
      a[cn] = v;
    } else if (t.t === 'val') {
      let v = t.v;
      while (toks[i + 1] && toks[i + 1].t === 'comma' && toks[i + 2] && toks[i + 2].t === 'val') { v = toArr(v).concat([toks[i + 2].v]); i += 2; }
      pos.push(v);
    }
  }
  const order = (def.pos || def.params || []).filter(n => a[n] === undefined);
  pos.forEach((v, i) => {
    if (i >= order.length) throw new PSError(`No se encuentra ningún parámetro posicional que acepte el argumento '${str(v)}'.`, 'PositionalParameterNotFound');
    a[order[i]] = v;
  });
  for (const r of def.required || []) if (a[r] === undefined && !(def.fromInput === r && input && input.length)) throw new PSError(`Falta el parámetro obligatorio '${r}'.`, 'MissingMandatoryParameter');
  return toArr(await def.fn(a, input || []));
}
PS.invoke = invoke;

/* ejecutar un bloque { } con $_ */
PS.callBlock = async function (block, item) {
  const old = PS.vars._; PS.vars._ = item;
  try { return await runStatements(block.__block); } finally { PS.vars._ = old; }
};
PS.blockTruthy = async (b, item) => truthy(unwrap(await PS.callBlock(b, item)));

/* ---------- formato de salida ---------- */
function colSpec(c) { return typeof c === 'string' ? { h: c, p: c } : { h: c[0], p: c[1], r: c[2] }; }
function cellVal(o, spec) { const v = typeof spec.p === 'function' ? spec.p(o) : getProp(o, spec.p); return v; }
function fmtTable(items, cols) {
  const specs = cols.map(colSpec);
  const rows = items.map(o => specs.map(s => cellVal(o, s)));
  const w = specs.map((s, i) => Math.max(s.h.length, ...rows.map(r => str(r[i]).length)));
  const num = specs.map((s, i) => s.r || (rows.length && rows.every(r => typeof r[i] === 'number')));
  const pad = (t, i) => num[i] ? t.padStart(w[i]) : t.padEnd(w[i]);
  const lines = ['', specs.map((s, i) => pad(s.h, i)).join(' ').trimEnd(), specs.map((s, i) => '-'.repeat(s.h.length).padEnd(w[i])).join(' ').trimEnd()];
  if (num.some(x => x)) lines[1] = specs.map((s, i) => num[i] ? s.h.padStart(w[i]) : s.h.padEnd(w[i])).join(' ').trimEnd();
  if (num.some(x => x)) lines[2] = specs.map((s, i) => num[i] ? '-'.repeat(s.h.length).padStart(w[i]) : '-'.repeat(s.h.length).padEnd(w[i])).join(' ').trimEnd();
  for (const r of rows) lines.push(r.map((v, i) => pad(str(v), i)).join(' ').trimEnd());
  lines.push(''); return lines.join('\n');
}
function fmtList(items, cols) {
  const specs = cols.map(colSpec); const w = Math.max(...specs.map(s => s.h.length));
  const out = [];
  for (const o of items) {
    out.push('');
    for (const s of specs) {
      const v = cellVal(o, s);
      const lines = str(v).split('\n');
      out.push(s.h.padEnd(w) + ' : ' + lines[0]);
      for (const l of lines.slice(1)) out.push(' '.repeat(w) + '   ' + l);
    }
  }
  out.push(''); return out.join('\n');
}
PS.fmtTable = fmtTable; PS.fmtList = fmtList;
/* Convierte la salida de una instrucción en texto para el terminal */
PS.format = function (items) {
  const out = []; let i = 0;
  while (i < items.length) {
    const it = items[i];
    if (it === null || it === undefined) { i++; continue; }
    if (typeof it !== 'object' || it instanceof Date || Array.isArray(it)) { out.push(str(it)); i++; continue; }
    if (it.__t === 'ScriptBlock') { out.push(it.__block); i++; continue; }
    if (it.__t === '__fmt') {
      const grp = items.slice(i).filter(x => x && x.__t === '__fmt' && x.mode === it.mode).length;
      const g = []; while (i < items.length && items[i] && items[i].__t === '__fmt') g.push(items[i++]);
      for (const f of g) out.push(f.mode === 'table' ? fmtTable(f.items, f.cols) : fmtList(f.items, f.cols));
      continue;
    }
    if (it.__t === '__text') { out.push(it.text); i++; continue; }
    const type = it.__t; const g = [];
    while (i < items.length && items[i] && typeof items[i] === 'object' && items[i].__t === type && !items[i].__text) g.push(items[i++]);
    const T = PS.types[type];
    if (T && T.custom) { out.push(T.custom(g)); continue; }
    let cols, list;
    if (T) { cols = T.cols.length ? T.cols : Object.keys(g[0]); list = T.cols.length ? T.list : (T.list || cols.length > 4); }
    else { cols = Object.keys(g[0]); list = cols.length > 4; }
    out.push(list ? fmtList(g, cols) : fmtTable(g, cols));
  }
  return out.join('\n');
};
