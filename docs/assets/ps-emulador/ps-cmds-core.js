(function () {
'use strict';
/* Cmdlets básicos (UT4 y UT5): ayuda, canalización, procesos, servicios, sistema, regional, ficheros y registro. */
const { mk, PSError, lc, str, toArr, getProp } = PS;
const tag = (o, t) => { if (!o.__t) Object.defineProperty(o, '__t', { value: t, enumerable: false, writable: true }); return o; };
PS.tag = tag;
function D(name, mod, syn, spec, aliases) {
  PS.cmds[lc(name)] = Object.assign({ name, mod, syn, params: [], switches: [] }, spec);
  (aliases || []).forEach(a => { PS.aliases[lc(a)] = name; });
}
PS.D = D;
const yes = async (msg) => { const r = await PS.readHost(msg + ' [S] Sí  [N] No  (el valor predeterminado es "N"): ', false); return /^(s|si|sí|y|yes)$/i.test(String(r).trim()); };
PS.confirm = yes;
const need = (a, ...ks) => ks.forEach(k => { if (a[k] === undefined || a[k] === null || a[k] === '') throw new PSError(`Falta el parámetro obligatorio '${k}'.`, 'MissingMandatoryParameter'); });
PS.need = need;
const matchName = (pat, name) => PS.wildcard(pat).test(name);
const namesFrom = (a, input, key) => { const l = toArr(a[key || 'Name']).map(str); return l.length ? l : (input || []).map(x => getProp(x, 'Name')).filter(Boolean).map(str); };
PS.namesFrom = namesFrom;

/* ---------- ayuda y descubrimiento ---------- */
const syntaxOf = d => d.name + (d.params.map(p => ` [-${p} <Object>]`).join('')) + d.switches.map(s => ` [-${s}]`).join('') + ' [<CommonParameters>]';
D('Get-Help', 'Microsoft.PowerShell.Core', 'Muestra información sobre los comandos y conceptos de PowerShell.', {
  params: ['Name'], switches: ['Examples', 'Full', 'Detailed', 'Online', 'ShowWindow'],
  ex: ['Get-Help Get-Process -Examples', 'Get-Help Get-Service'],
  fn: async a => {
    if (!a.Name) return mk('__text', { text: '\nTEMA\n    PowerShell Help System\n\nDESCRIPCIÓN\n    Use Get-Help <cmdlet> para ver la ayuda de un cmdlet, y Get-Command para listar los comandos disponibles.\n    Añada -Examples para ver ejemplos de uso.\n' });
    const n = lc(a.Name); const real = PS.aliases[n] ? lc(PS.aliases[n]) : n; const d = PS.cmds[real];
    if (!d) throw new PSError(`Get-Help : No se encontró ningún tema de Ayuda que coincida con '${a.Name}'.`, 'HelpNotFound');
    let t = `\nNOMBRE\n    ${d.name}\n\nSINOPSIS\n    ${d.syn}\n`;
    if (!a.Examples) t += `\nSINTAXIS\n    ${syntaxOf(d)}\n\nDESCRIPCIÓN\n    ${d.syn}\n\nCOMENTARIOS\n    Para ver los ejemplos, escriba: "Get-Help ${d.name} -Examples".\n`;
    else t += '\nEJEMPLOS\n' + (d.ex || [d.name]).map((e, i) => `    -------------------------- EJEMPLO ${i + 1} --------------------------\n\n    PS C:\\> ${e}\n`).join('\n');
    return mk('__text', { text: t });
  }
}, ['help', 'man']);
D('Get-Command', 'Microsoft.PowerShell.Core', 'Obtiene todos los comandos disponibles.', {
  params: ['Name', 'Verb', 'Noun', 'CommandType'],
  fn: async a => {
    let list = Object.values(PS.cmds).filter(d => !d.hidden);
    const ct = a.CommandType ? lc(a.CommandType) : 'cmdlet';
    if (ct === 'alias') return Object.keys(PS.aliases).sort().map(k => tag(mk('AliasInfo', { CommandType: 'Alias', Name: `${k} -> ${PS.aliases[k]}`, Version: '', Source: '' }), 'AliasInfo'));
    if (a.Name) { const pats = toArr(a.Name).map(str); list = list.filter(d => pats.some(p => matchName(p, d.name))); if (!list.length && !PS.externals[lc(toArr(a.Name)[0])]) throw new PSError(`Get-Command : El término '${a.Name}' no se reconoce como nombre de un cmdlet, función, archivo de script o programa ejecutable.`, 'CommandNotFoundException'); }
    if (a.Verb) list = list.filter(d => toArr(a.Verb).some(v => matchName(v, d.name.split('-')[0])));
    if (a.Noun) list = list.filter(d => toArr(a.Noun).some(v => matchName(v, d.name.split('-').slice(1).join('-'))));
    return list.sort((x, y) => x.name.localeCompare(y.name)).map(d => mk('CommandInfo', { CommandType: 'Cmdlet', Name: d.name, Version: '3.1.0.0', Source: d.mod }));
  }
});
D('Get-Alias', 'Microsoft.PowerShell.Utility', 'Obtiene los alias de la sesión actual.', {
  params: ['Name'], fn: async a => {
    const keys = a.Name ? toArr(a.Name).map(lc) : Object.keys(PS.aliases).sort();
    return keys.map(k => { if (!PS.aliases[k]) throw new PSError(`Get-Alias : No se encuentra ningún alias con el nombre de alias '${k}'.`); return mk('AliasInfo', { CommandType: 'Alias', Name: `${k} -> ${PS.aliases[k]}`, Version: '', Source: '' }); });
  }
});
D('Get-Member', 'Microsoft.PowerShell.Utility', 'Obtiene las propiedades y los métodos de los objetos.', {
  params: ['MemberType'], fn: async (a, inp) => {
    if (!inp.length) throw new PSError('Get-Member : Debe especificar un objeto para el cmdlet Get-Member.', 'NoObjectInGetMember');
    const o = inp[0]; const out = [];
    const tn = (o && o.__t && PS.types[o.__t] && PS.types[o.__t].tn) || (typeof o === 'string' ? 'System.String' : (o && o.__t) || 'System.Object');
    const keys = typeof o === 'object' && o ? Object.keys(o) : ['Length'];
    keys.sort().forEach(k => out.push(mk('MemberInfo', { Name: k, MemberType: 'Property', Definition: `${typeof (o ? o[k] : 0) === 'number' ? 'int' : typeof (o ? o[k] : '') === 'boolean' ? 'bool' : 'string'} ${k} {get;}` })));
    Object.keys((o && o.__m) || {}).forEach(k => out.push(mk('MemberInfo', { Name: k, MemberType: 'Method', Definition: `${k}()` })));
    return [mk('__text', { text: `\n   TypeName: ${tn}\n` }), ...out];
  }
}, ['gm']);

/* ---------- canalización ---------- */
D('Where-Object', 'Microsoft.PowerShell.Core', 'Selecciona objetos de una colección según los valores de sus propiedades.', {
  params: ['FilterScript', 'Property', 'Value', 'eq', 'ne', 'gt', 'lt', 'ge', 'le', 'like', 'notlike', 'match', 'contains'], pos: ['FilterScript', 'Value'],
  ex: ['Get-Service | Where-Object {$_.Status -eq "Running"}', 'Get-Process | Where-Object CPU -gt 100'],
  fn: async (a, inp) => {
    const out = [];
    let prop = a.Property, op = null, val;
    if (typeof a.FilterScript === 'string') prop = a.FilterScript;
    for (const o of ['eq', 'ne', 'gt', 'lt', 'ge', 'le', 'like', 'notlike', 'match', 'contains']) if (a[o] !== undefined) { op = o; val = a[o]; }
    for (const it of inp) {
      let ok;
      if (op) { const l = getProp(it, prop); ok = (await PS.evalExprWith(`$__l -${op} $__r`, { __l: l, __r: val })); }
      else if (a.FilterScript && a.FilterScript.__block !== undefined) ok = await PS.blockTruthy(a.FilterScript, it);
      else ok = !!getProp(it, prop);
      if (ok) out.push(it);
    }
    return out;
  }
}, ['where', '?']);
PS.evalExprWith = async (src, vars) => { Object.assign(PS.vars, vars); try { return await PS.evalExpr(src); } finally { Object.keys(vars).forEach(k => delete PS.vars[k]); } };
D('ForEach-Object', 'Microsoft.PowerShell.Core', 'Realiza una operación en cada elemento de una colección de objetos de entrada.', {
  params: ['Process', 'MemberName'], ex: ['Get-Process | ForEach-Object { $_.Name }'],
  fn: async (a, inp) => {
    let out = [];
    for (const it of inp) {
      if (a.MemberName) out = out.concat(toArr(getProp(it, a.MemberName)));
      else if (a.Process && a.Process.__block !== undefined) out = out.concat(await PS.callBlock(a.Process, it));
    }
    return out;
  }
}, ['foreach', '%']);
const cmpv = (x, y) => (typeof x === 'number' && typeof y === 'number') ? x - y : str(x).localeCompare(str(y), 'es', { sensitivity: 'base' });
D('Sort-Object', 'Microsoft.PowerShell.Utility', 'Ordena objetos por los valores de propiedad.', {
  params: ['Property'], switches: ['Descending', 'Unique'], ex: ['Get-Process | Sort-Object CPU -Descending'],
  fn: async (a, inp) => {
    const props = toArr(a.Property);
    const keyed = [];
    for (const it of inp) { const ks = []; for (const p of props) ks.push(p && p.__block !== undefined ? unwrapFirst(await PS.callBlock(p, it)) : getProp(it, str(p))); keyed.push([it, ks]); }
    keyed.sort((x, y) => { for (let i = 0; i < Math.max(1, props.length); i++) { const c = props.length ? cmpv(x[1][i], y[1][i]) : cmpv(x[0], y[0]); if (c) return a.Descending ? -c : c; } return 0; });
    let r = keyed.map(k => k[0]);
    if (a.Unique) r = r.filter((v, i) => i === 0 || str(v) !== str(r[i - 1]));
    return r;
  }
}, ['sort']);
const unwrapFirst = a => a[0];
D('Select-Object', 'Microsoft.PowerShell.Utility', 'Selecciona objetos o propiedades de un objeto.', {
  params: ['Property', 'First', 'Last', 'Skip', 'ExpandProperty'], switches: ['Unique'], ex: ['Get-Process | Select-Object Name, Id -First 5'],
  fn: async (a, inp) => {
    let items = inp.slice();
    if (a.Skip) items = items.slice(a.Skip);
    if (a.First !== undefined) items = items.slice(0, a.First);
    if (a.Last !== undefined) items = items.slice(-a.Last);
    if (a.ExpandProperty) return items.flatMap(it => toArr(getProp(it, a.ExpandProperty)));
    let out = items;
    if (a.Property) {
      const props = toArr(a.Property);
      out = [];
      for (const it of items) {
        const o = {};
        for (const p of props) {
          if (p && p.__t === 'Hashtable') {
            const nm = p.Name || p.N || p.Label || p.n, ex = p.Expression || p.E || p.e;
            o[str(nm)] = ex && ex.__block !== undefined ? PS.unwrap1(await PS.callBlock(ex, it)) : getProp(it, str(ex));
          } else if (String(p).includes('*') && it && typeof it === 'object') Object.keys(it).filter(k => matchName(String(p), k)).forEach(k => { o[k] = it[k]; });
          else o[str(p)] = getProp(it, str(p));
        }
        out.push(mk('Selected', o));
      }
    }
    if (a.Unique) out = out.filter((v, i) => out.findIndex(w => str(w) === str(v)) === i);
    return out;
  }
}, ['select']);
PS.unwrap1 = a => a.length === 1 ? a[0] : a.length ? a : null;
PS.types.Selected = { cols: [] };
D('Measure-Object', 'Microsoft.PowerShell.Utility', 'Calcula las propiedades numéricas de los objetos.', {
  params: ['Property'], switches: ['Sum', 'Average', 'Maximum', 'Minimum'], fn: async (a, inp) => {
    const vals = a.Property ? inp.map(i => getProp(i, a.Property)).filter(v => typeof v === 'number') : [];
    const o = { Count: inp.length, Average: null, Sum: null, Maximum: null, Minimum: null, Property: a.Property || null };
    if (vals.length) { if (a.Sum) o.Sum = +vals.reduce((x, y) => x + y, 0).toFixed(6); if (a.Average) o.Average = vals.reduce((x, y) => x + y, 0) / vals.length; if (a.Maximum) o.Maximum = Math.max(...vals); if (a.Minimum) o.Minimum = Math.min(...vals); }
    return mk('Measure', o);
  }
}, ['measure']);
PS.types.Measure = { list: true, cols: ['Count', 'Average', 'Sum', 'Maximum', 'Minimum', 'Property'] };
const fmtCmd = (mode) => async (a, inp) => {
  if (!inp.length) return [];
  const o0 = inp[0]; const T = PS.types[o0 && o0.__t];
  let cols = a.Property ? toArr(a.Property).flatMap(p => String(p) === '*' ? Object.keys(o0) : [str(p)]) : (T && T.cols && T.cols.length ? T.cols : Object.keys(o0));
  if (typeof o0 !== 'object') return inp;
  return mk('__fmt', { mode, items: inp, cols });
};
D('Format-Table', 'Microsoft.PowerShell.Utility', 'Da formato a la salida como una tabla.', { params: ['Property'], switches: ['AutoSize', 'Wrap', 'HideTableHeaders'], fn: fmtCmd('table') }, ['ft']);
D('Format-List', 'Microsoft.PowerShell.Utility', 'Da formato a la salida como una lista de propiedades.', { params: ['Property'], switches: ['Force'], fn: fmtCmd('list') }, ['fl']);
D('Out-String', 'Microsoft.PowerShell.Utility', 'Envía objetos a la consola como una cadena.', { switches: ['Stream'], fn: async (a, inp) => mk('__text', { text: PS.format(inp) }) });
D('Out-Null', 'Microsoft.PowerShell.Core', 'Descarta la salida.', { fn: async () => [] });
D('Out-Host', 'Microsoft.PowerShell.Core', 'Envía la salida al host de la línea de comandos.', { fn: async (a, inp) => inp });
D('Write-Host', 'Microsoft.PowerShell.Utility', 'Escribe texto directamente en la consola.', { params: ['Object', 'ForegroundColor', 'BackgroundColor'], fn: async a => { PS.print(str(a.Object), a.ForegroundColor ? 'c-' + lc(a.ForegroundColor) : ''); return []; } });
D('Write-Output', 'Microsoft.PowerShell.Utility', 'Envía objetos a la canalización.', { params: ['InputObject'], fn: async a => toArr(a.InputObject) }, ['echo', 'write']);
D('Write-Warning', 'Microsoft.PowerShell.Utility', 'Escribe un mensaje de advertencia.', { params: ['Message'], fn: async a => { PS.print('ADVERTENCIA: ' + str(a.Message), 'c-yellow'); return []; } });
PS.secure = v => { const o = mk('SecureString', { Length: v.length }); Object.defineProperty(o, '__plain', { value: v }); return o; };
D('Read-Host', 'Microsoft.PowerShell.Utility', 'Lee una línea de entrada desde la consola.', {
  params: ['Prompt'], switches: ['AsSecureString'], fn: async a => {
    const v = await PS.readHost(a.Prompt ? str(a.Prompt) + ': ' : '', !!a.AsSecureString);
    return a.AsSecureString ? PS.secure(v) : v;
  }
});
D('ConvertTo-SecureString', 'Microsoft.PowerShell.Security', 'Convierte texto cifrado en cadenas seguras.', {
  params: ['String'], switches: ['AsPlainText', 'Force'], fn: async a => {
    if (!a.AsPlainText || !a.Force) throw new PSError('ConvertTo-SecureString : Para convertir texto sin formato debe usar -AsPlainText y -Force.', 'ParameterBindingException');
    return PS.secure(str(a.String));
  }
});
D('Clear-Host', 'Microsoft.PowerShell.Core', 'Limpia la pantalla.', { fn: async () => { PS.clear(); return []; } }, ['cls', 'clear']);
D('Start-Sleep', 'Microsoft.PowerShell.Utility', 'Suspende la actividad durante un tiempo.', { params: ['Seconds'], fn: async a => { await new Promise(r => setTimeout(r, Math.min(2000, (a.Seconds || 0) * 100))); return []; } }, ['sleep']);
D('Get-History', 'Microsoft.PowerShell.Core', 'Obtiene la lista de comandos escritos.', { fn: async () => PS.history.map((c, i) => mk('HistoryInfo', { Id: i + 1, CommandLine: c })) }, ['h', 'history']);
PS.types.HistoryInfo = { cols: [['Id', 'Id', true], 'CommandLine'] };
D('Get-Date', 'Microsoft.PowerShell.Utility', 'Obtiene la fecha y hora actuales.', {
  params: ['Date', 'Format', 'UFormat'], fn: async a => {
    const d = a.Date ? new Date(a.Date) : new Date(); const f = a.Format || a.UFormat;
    if (!f) return d;
    const p2 = n => String(n).padStart(2, '0');
    const M = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'], W = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    return String(f).replace(/yyyy|MMMM|dddd|MM|dd|HH|hh|mm|ss|yy/g, t => ({ yyyy: d.getFullYear(), yy: p2(d.getFullYear() % 100), MMMM: M[d.getMonth()], dddd: W[d.getDay()], MM: p2(d.getMonth() + 1), dd: p2(d.getDate()), HH: p2(d.getHours()), hh: p2(d.getHours() % 12 || 12), mm: p2(d.getMinutes()), ss: p2(d.getSeconds()) }[t]));
  }
});

/* ---------- política de ejecución ---------- */
const POLS = ['Restricted', 'AllSigned', 'RemoteSigned', 'Unrestricted', 'Bypass', 'Undefined'];
D('Get-ExecutionPolicy', 'Microsoft.PowerShell.Security', 'Obtiene las directivas de ejecución del shell actual.', {
  params: ['Scope'], switches: ['List'], ex: ['Get-ExecutionPolicy -List'], fn: async a => {
    const E = PS.state.execPolicy;
    if (a.List) return Object.keys(E).map(k => mk('ExecPolicy', { Scope: k, ExecutionPolicy: E[k] }));
    if (a.Scope) { const k = Object.keys(E).find(k => lc(k) === lc(a.Scope)); if (!k) throw new PSError(`No se puede convertir el valor "${a.Scope}" al tipo ExecutionPolicyScope.`); return E[k]; }
    for (const k of ['MachinePolicy', 'UserPolicy', 'Process', 'CurrentUser', 'LocalMachine']) if (E[k] !== 'Undefined') return E[k];
    return 'Restricted';
  }
});
D('Set-ExecutionPolicy', 'Microsoft.PowerShell.Security', 'Establece la directiva de ejecución de PowerShell.', {
  params: ['ExecutionPolicy', 'Scope'], switches: ['Force'], required: ['ExecutionPolicy'], ex: ['Set-ExecutionPolicy RemoteSigned -Scope CurrentUser'],
  fn: async a => {
    const pol = POLS.find(p => lc(p) === lc(a.ExecutionPolicy));
    if (!pol) throw new PSError(`Set-ExecutionPolicy : No se puede convertir el valor "${a.ExecutionPolicy}" al tipo "Microsoft.PowerShell.ExecutionPolicy". Los valores válidos son: ${POLS.join(', ')}.`, 'ParameterBindingException');
    const E = PS.state.execPolicy; const sc = a.Scope ? Object.keys(E).find(k => lc(k) === lc(a.Scope)) : 'LocalMachine';
    if (!sc) throw new PSError(`No se puede convertir el valor "${a.Scope}" al tipo ExecutionPolicyScope.`);
    if (sc === 'LocalMachine' && !PS.state.admin) throw new PSError('Set-ExecutionPolicy : Acceso denegado a la ruta de acceso del Registro HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\PowerShell\\1\\ShellIds\\Microsoft.PowerShell. Para cambiar la directiva de ejecución para el ámbito predeterminado (LocalMachine), ejecute PowerShell como administrador.', 'UnauthorizedAccessException');
    if (!a.Force) {
      PS.print('\nCambio de directiva de ejecución\nLa directiva de ejecución te ayuda a protegerte de scripts en los que no confías. Si cambias la directiva de ejecución, podrías exponerte a los riesgos de seguridad descritos en el tema de la Ayuda about_Execution_Policies.');
      if (!await yes('¿Desea cambiar la directiva de ejecución?')) return [];
    }
    E[sc] = pol; return [];
  }
});

/* ---------- procesos ---------- */
const proc = o => tag(o, 'Process');
D('Get-Process', 'Microsoft.PowerShell.Management', 'Obtiene los procesos que se ejecutan en el equipo local.', {
  params: ['Name', 'Id'], ex: ['Get-Process', 'Get-Process -Name explorer', 'Get-Process | Sort-Object CPU -Descending | Select-Object -First 5'],
  fn: async a => {
    let l = PS.state.procs.map(proc);
    if (a.Name !== undefined) { const pats = toArr(a.Name).map(str); const r = []; for (const p of pats) { const m = l.filter(x => matchName(p, x.ProcessName)); if (!m.length) throw new PSError(`Get-Process : No se encuentra ningún proceso con el nombre "${p}". Compruebe el nombre del proceso e inténtelo de nuevo.`, 'NoProcessFoundForGivenName'); r.push(...m); } return r; }
    if (a.Id !== undefined) { const m = l.filter(x => toArr(a.Id).includes(x.Id)); if (!m.length) throw new PSError(`Get-Process : No se encuentra ningún proceso con el identificador de proceso ${a.Id}.`, 'NoProcessFoundForGivenId'); return m; }
    return l;
  }
}, ['ps', 'gps']);
const CRIT = ['system', 'idle', 'smss', 'csrss', 'wininit', 'services', 'lsass'];
D('Stop-Process', 'Microsoft.PowerShell.Management', 'Detiene uno o varios procesos en ejecución.', {
  params: ['Name', 'Id'], switches: ['Force', 'PassThru'], fromInput: 'Id', ex: ['Stop-Process -Name "notepad" -Force'],
  fn: async (a, inp) => {
    const S = PS.state; let targets = [];
    if (a.Name !== undefined) toArr(a.Name).map(str).forEach(p => { const m = S.procs.filter(x => matchName(p, x.ProcessName)); if (!m.length) throw new PSError(`Stop-Process : No se encuentra ningún proceso con el nombre "${p}".`, 'NoProcessFoundForGivenName'); targets.push(...m); });
    else if (a.Id !== undefined) toArr(a.Id).forEach(i => { const m = S.procs.filter(x => x.Id === i); if (!m.length) throw new PSError(`Stop-Process : No se encuentra ningún proceso con el identificador de proceso ${i}.`, 'NoProcessFoundForGivenId'); targets.push(...m); });
    else if (inp && inp.length) targets = inp.map(x => S.procs.find(p => p.Id === x.Id)).filter(Boolean);
    else throw new PSError('Stop-Process : Falta el parámetro -Name o -Id.', 'MissingParameter');
    for (const t of targets) {
      if (CRIT.includes(lc(t.ProcessName))) throw new PSError(`Stop-Process : No se puede detener el proceso "${t.ProcessName} (${t.Id})" porque Windows lo necesita para funcionar.`, 'CouldNotStopProcess');
      if (!a.Force && lc(t.ProcessName) === 'explorer' && !(await yes(`¿Desea detener el proceso "${t.ProcessName} (${t.Id})"?`))) continue;
      S.procs = S.procs.filter(p => p !== t);
    }
    return a.PassThru ? targets : [];
  }
}, ['kill', 'spps']);
const APPS = { notepad: 'notepad', calc: 'CalculatorApp', mspaint: 'mspaint', cmd: 'cmd', powershell: 'powershell', regedit: 'regedit', taskmgr: 'Taskmgr', mmc: 'mmc', explorer: 'explorer' };
function launch(file) {
  const base = String(file).split('\\').pop().replace(/\.(exe|msc|cpl)$/i, '');
  const S = PS.state; const name = APPS[lc(base)] || base; const p = proc({ ProcessName: name, Name: name, Id: S.nextPid += 4, Handles: 250, NPM: 12, PM: 5200 * 1024, WS: 14000 * 1024, CPU: 0.1, SI: 1 });
  S.procs.push(p); return p;
}
PS.launch = launch;
D('Start-Process', 'Microsoft.PowerShell.Management', 'Inicia uno o varios procesos.', {
  params: ['FilePath', 'ArgumentList'], switches: ['PassThru', 'Wait', 'NoNewWindow'], required: ['FilePath'], ex: ['Start-Process notepad'],
  fn: async a => { const p = launch(a.FilePath); return a.PassThru ? p : []; }
}, ['start', 'saps']);

/* ---------- servicios ---------- */
const svc = o => tag(o, 'Service');
const findSvcs = (a, inp) => {
  const S = PS.state; let out = [];
  const pats = toArr(a.Name !== undefined ? a.Name : []).map(str);
  if (a.DisplayName) { toArr(a.DisplayName).forEach(p => { const m = S.services.filter(s => matchName(p, s.DisplayName)); if (!m.length) throw new PSError(`Get-Service : No se encuentra ningún servicio con el nombre para mostrar '${p}'.`, 'NoServiceFoundForGivenName'); out.push(...m); }); return out; }
  if (!pats.length && inp && inp.length) return inp.map(x => S.services.find(s => s.Name === x.Name)).filter(Boolean);
  pats.forEach(p => { const m = S.services.filter(s => matchName(p, s.Name)); if (!m.length) throw new PSError(`No se encuentra ningún servicio con el nombre de servicio '${p}'.`, 'NoServiceFoundForGivenName'); out.push(...m); });
  return out;
};
D('Get-Service', 'Microsoft.PowerShell.Management', 'Obtiene los servicios del equipo local.', {
  params: ['Name', 'DisplayName'], ex: ['Get-Service', 'Get-Service -Name Spooler', 'Get-Service | Where-Object {$_.Status -eq "Running"}'],
  fn: async a => (a.Name === undefined && !a.DisplayName) ? PS.state.services.map(svc) : findSvcs(a).map(svc)
}, ['gsv']);
const svcAct = (verb, status) => async (a, inp) => {
  const l = findSvcs(a, inp); if (!l.length) throw new PSError(`${verb} : Falta el parámetro -Name.`, 'MissingParameter');
  for (const s of l) {
    if (s.StartType === 'Disabled' && status === 'Running') throw new PSError(`${verb} : No se puede iniciar el servicio '${s.DisplayName} (${s.Name})' en el equipo '.' porque está deshabilitado.`, 'ServiceCommandException');
    s.Status = status;
  }
  return a.PassThru ? l.map(svc) : [];
};
D('Start-Service', 'Microsoft.PowerShell.Management', 'Inicia uno o varios servicios detenidos.', { params: ['Name'], switches: ['PassThru'], admin: true, ex: ['Start-Service -Name Spooler'], fn: svcAct('Start-Service', 'Running') });
D('Stop-Service', 'Microsoft.PowerShell.Management', 'Detiene uno o varios servicios en ejecución.', { params: ['Name'], switches: ['PassThru', 'Force'], admin: true, ex: ['Stop-Service -Name Spooler'], fn: svcAct('Stop-Service', 'Stopped') });
D('Restart-Service', 'Microsoft.PowerShell.Management', 'Detiene y después inicia uno o varios servicios.', { params: ['Name'], switches: ['PassThru', 'Force'], admin: true, fn: svcAct('Restart-Service', 'Running') });
D('Set-Service', 'Microsoft.PowerShell.Management', 'Inicia, detiene y suspende un servicio y cambia sus propiedades.', {
  params: ['Name', 'StartupType', 'Status', 'Description'], admin: true, ex: ['Set-Service -Name Spooler -StartupType Manual'], fn: async a => {
    const l = findSvcs(a); const T = ['Automatic', 'Manual', 'Disabled', 'Boot', 'System'];
    for (const s of l) {
      if (a.StartupType) { const t = T.find(x => lc(x) === lc(a.StartupType)); if (!t) throw new PSError(`Set-Service : No se puede convertir "${a.StartupType}" al tipo StartupType. Valores válidos: ${T.join(', ')}.`); s.StartType = t; }
      if (a.Status) s.Status = lc(a.Status) === 'running' ? 'Running' : 'Stopped';
    }
    return [];
  }
});

/* ---------- información del sistema (UT4) ---------- */
const TZS = [['UTC', '(UTC) Hora universal coordinada', 'Hora universal coordinada', 'Hora universal coordinada', '00:00:00'], ['GMT Standard Time', '(UTC+00:00) Dublín, Edimburgo, Lisboa, Londres', 'Hora estándar de Europa occidental', 'Hora de verano de GMT', '00:00:00'], ['Romance Standard Time', '(UTC+01:00) Bruselas, Copenhague, Madrid, París', 'Hora estándar romance', 'Hora de verano romance', '01:00:00'], ['W. Europe Standard Time', '(UTC+01:00) Ámsterdam, Berlín, Berna, Roma, Estocolmo, Viena', 'Hora estándar de Europa occidental', 'Hora de verano de Europa occidental', '01:00:00'], ['Pacific Standard Time', '(UTC-08:00) Hora del Pacífico (EE. UU. y Canadá)', 'Hora estándar del Pacífico', 'Hora de verano del Pacífico', '-08:00:00']];
const tzObj = z => mk('TimeZone', { Id: z[0], DisplayName: z[1], StandardName: z[2], DaylightName: z[3], BaseUtcOffset: z[4], SupportsDaylightSavingTime: z[0] !== 'UTC' });
D('Get-TimeZone', 'Microsoft.PowerShell.Management', 'Obtiene la zona horaria del sistema.', {
  params: ['Id', 'Name'], switches: ['ListAvailable'], fn: async a => {
    if (a.ListAvailable) return TZS.map(tzObj);
    if (a.Id) { const z = TZS.find(z => lc(z[0]) === lc(a.Id)); if (!z) throw new PSError(`Get-TimeZone : No se encuentra la zona horaria con el id '${a.Id}'.`); return tzObj(z); }
    return tzObj(TZS.find(z => z[0] === PS.state.tz));
  }
});
D('Set-TimeZone', 'Microsoft.PowerShell.Management', 'Establece la zona horaria del sistema.', {
  params: ['Id', 'Name'], admin: true, ex: ['Set-TimeZone -Id "Romance Standard Time"'], fn: async a => {
    const key = a.Id || a.Name; need(a, a.Id ? 'Id' : 'Name'); const z = TZS.find(z => lc(z[0]) === lc(key) || lc(z[2]) === lc(key));
    if (!z) throw new PSError(`Set-TimeZone : No se encontró la zona horaria '${key}'. Use Get-TimeZone -ListAvailable para ver las disponibles.`); PS.state.tz = z[0]; return [];
  }
});
const CULT = { 'es-ES': [3082, 'Español (España)'], 'en-US': [1033, 'Inglés (Estados Unidos)'], 'ca-ES': [1027, 'Catalán (Cataluña)'], 'es-MX': [2058, 'Español (México)'], 'fr-FR': [1036, 'Francés (Francia)'], 'en-GB': [2057, 'Inglés (Reino Unido)'], 'gl-ES': [1110, 'Gallego (Galicia)'] };
const cultObj = n => mk('Culture', { LCID: CULT[n][0], Name: n, DisplayName: CULT[n][1] });
const cultOf = v => { const k = Object.keys(CULT).find(k => lc(k) === lc(v)); if (!k) throw new PSError(`La referencia de cultura '${v}' no es válida. Ejemplos: es-ES, en-US, ca-ES.`, 'CultureNotFound'); return k; };
D('Get-Culture', 'Microsoft.PowerShell.Utility', 'Obtiene la referencia cultural actual (formatos regionales).', { fn: async () => cultObj(PS.state.culture) });
D('Set-Culture', 'Microsoft.PowerShell.Utility', 'Establece la referencia cultural del usuario actual.', { params: ['CultureInfo'], required: ['CultureInfo'], ex: ['Set-Culture es-ES'], fn: async a => { PS.state.culture = cultOf(a.CultureInfo); PS.getNode('HKCU:\\Control Panel\\International').props.LocaleName = PS.state.culture; return []; } });
D('Get-WinSystemLocale', 'International', 'Obtiene la configuración regional del sistema.', { fn: async () => cultObj(PS.state.sysLocale) });
D('Set-WinSystemLocale', 'International', 'Establece la configuración regional del sistema.', { params: ['SystemLocale'], admin: true, required: ['SystemLocale'], fn: async a => { PS.state.sysLocale = cultOf(a.SystemLocale); PS.print('ADVERTENCIA: el cambio surtirá efecto tras reiniciar el equipo.', 'c-yellow'); return []; } });
D('Get-WinUserLanguageList', 'International', 'Obtiene la lista de idiomas del usuario.', {
  fn: async () => PS.state.langs.map(l => mk('LangItem', { LanguageTag: l, Autonym: CULT[l][1].split(' ')[0], EnglishName: l, LocalizedName: CULT[l][1], InputMethodTips: l === 'es-ES' ? '0C0A:0000040A' : '0409:00000409' }))
});
PS.types.LangItem = { list: true, cols: ['LanguageTag', 'Autonym', 'EnglishName', 'LocalizedName', 'InputMethodTips'] };
D('Set-WinUserLanguageList', 'International', 'Establece la lista de idiomas del usuario.', { params: ['LanguageList'], switches: ['Force'], required: ['LanguageList'], ex: ['Set-WinUserLanguageList es-ES -Force'], fn: async a => { PS.state.langs = toArr(a.LanguageList).map(cultOf); return []; } });
D('Get-WinHomeLocation', 'International', 'Obtiene la ubicación geográfica del usuario.', { fn: async () => mk('GeoLoc', { GeoId: PS.state.homeGeo, HomeLocation: PS.state.homeGeo === 217 ? 'España' : 'Estados Unidos' }) });
PS.types.GeoLoc = { cols: [['GeoId', 'GeoId', true], 'HomeLocation'] };
D('Set-WinHomeLocation', 'International', 'Establece la ubicación geográfica del usuario.', { params: ['GeoId'], required: ['GeoId'], ex: ['Set-WinHomeLocation -GeoId 217'], fn: async a => { PS.state.homeGeo = a.GeoId; return []; } });
D('Get-ComputerInfo', 'Microsoft.PowerShell.Management', 'Obtiene una consolidación de las propiedades del sistema y del sistema operativo.', {
  params: ['Property'], ex: ['Get-ComputerInfo', 'Get-ComputerInfo -Property "Os*"'], fn: async a => {
    const S = PS.state; const z = TZS.find(z => z[0] === S.tz);
    const all = { WindowsProductName: 'Windows 11 Pro', WindowsEditionId: 'Professional', WindowsVersion: '23H2', WindowsBuildLabEx: '22621.1.amd64fre.ni_release.220506-1250', OsName: 'Microsoft Windows 11 Pro', OsType: 'WINNT', OsVersion: '10.0.22631', OsBuildNumber: '22631', OsArchitecture: 'Arquitectura de 64 bits', OsLanguage: S.sysLocale, OsLocale: S.culture, OsInstallDate: '2026-09-02', OsTotalVisibleMemorySize: 4194304, OsFreePhysicalMemory: 1815552, CsName: S.hostname, CsDomain: S.workgroup, CsWorkgroup: S.workgroup, CsManufacturer: 'innotek GmbH', CsModel: 'VirtualBox', CsNumberOfProcessors: 1, CsNumberOfLogicalProcessors: 2, CsTotalPhysicalMemory: 4294967296, CsSystemType: 'x64-based PC', BiosVersion: 'VirtualBox 12/01/2006', TimeZone: z[1], KeyboardLayout: S.culture === 'es-ES' ? 'es-ES' : 'en-US', HyperVisorPresent: true };
    let keys = Object.keys(all); if (a.Property) { const pats = toArr(a.Property).map(str); keys = keys.filter(k => pats.some(p => matchName(p, k))); }
    const o = {}; keys.forEach(k => { o[k] = all[k]; }); return mk('ComputerInfo', o);
  }
});
D('Get-HotFix', 'Microsoft.PowerShell.Management', 'Obtiene las revisiones (actualizaciones) instaladas en el sistema.', { params: ['Id'], fn: async a => PS.state.hotfixes.filter(h => !a.Id || lc(h[0]) === lc(a.Id)).map(h => mk('HotFix', { Source: PS.state.hostname, Description: h[1], HotFixID: h[0], InstalledBy: h[2], InstalledOn: h[3] })) });
D('Get-PnpDevice', 'PnpDevice', 'Devuelve información sobre los dispositivos Plug and Play.', {
  params: ['Class', 'Status', 'FriendlyName'], ex: ['Get-PnpDevice -Class Net', 'Get-PnpDevice -Status Unknown'], fn: async a => PS.state.pnp.filter(d => (!a.Class || lc(d[1]) === lc(a.Class)) && (!a.Status || lc(d[0]) === lc(a.Status)) && (!a.FriendlyName || matchName(a.FriendlyName, d[2]))).map(d => mk('PnpDevice', { Status: d[0], Class: d[1], FriendlyName: d[2], InstanceId: d[3] }))
});
D('Rename-Computer', 'Microsoft.PowerShell.Management', 'Cambia el nombre de un equipo.', {
  params: ['NewName'], switches: ['Restart', 'Force'], required: ['NewName'], admin: true, ex: ['Rename-Computer -NewName "PC-TECHPYME-WIN" -Restart'],
  fn: async a => {
    const n = str(a.NewName);
    if (!/^[A-Za-z0-9-]{1,15}$/.test(n) || /^\d+$/.test(n)) throw new PSError(`Rename-Computer : El nombre de equipo '${n}' no es válido (1-15 caracteres: letras, números y guiones).`, 'InvalidNewName');
    PS.state.pendingHost = n;
    if (a.Restart) { PS.state.hostname = n; PS.state.pendingHost = null; PS.print('(Simulado) Reiniciando el equipo... Nombre aplicado: ' + n, 'c-cyan'); return []; }
    PS.print(`ADVERTENCIA: Los cambios surtirán efecto después de reiniciar el equipo ${PS.state.hostname}.`, 'c-yellow'); return [];
  }
});
D('Add-Computer', 'Microsoft.PowerShell.Management', 'Agrega el equipo local a un dominio o grupo de trabajo.', {
  params: ['WorkgroupName', 'DomainName', 'NewName'], switches: ['Restart', 'Force'], admin: true, ex: ['Add-Computer -WorkgroupName "TECHPYME"'],
  fn: async a => {
    if (a.DomainName) throw new PSError(`Add-Computer : No se puede contactar con ningún controlador de dominio de '${a.DomainName}'. En esta unidad solo se usa grupo de trabajo (-WorkgroupName).`, 'ComputerFailed');
    need(a, 'WorkgroupName'); const w = str(a.WorkgroupName).toUpperCase();
    if (!/^[A-Z0-9-]{1,15}$/.test(w)) throw new PSError(`Add-Computer : El nombre del grupo de trabajo '${w}' no es válido.`, 'InvalidName');
    if (a.Restart) { PS.state.workgroup = w; PS.print('(Simulado) Reiniciando el equipo...', 'c-cyan'); return []; }
    PS.state.pendingWg = w; PS.print(`ADVERTENCIA: Los cambios surtirán efecto después de reiniciar el equipo ${PS.state.hostname}.`, 'c-yellow'); return [];
  }
});
D('Restart-Computer', 'Microsoft.PowerShell.Management', 'Reinicia el sistema operativo.', {
  switches: ['Force'], admin: true, fn: async () => { const S = PS.state; if (S.pendingHost) { S.hostname = S.pendingHost; S.pendingHost = null; } if (S.pendingWg) { S.workgroup = S.pendingWg; S.pendingWg = null; } PS.print('Reiniciando el equipo (simulado)... Los cambios pendientes se han aplicado.', 'c-cyan'); return []; }
}, ['reboot']);
})();
