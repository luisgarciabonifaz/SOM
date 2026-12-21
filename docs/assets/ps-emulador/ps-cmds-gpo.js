(function () {
'use strict';
/* Directivas locales (gpedit.msc), gpupdate, gpresult y política de contraseñas (UT5). */
const { mk, PSError, lc, str } = PS;
const { D } = PS;
const X = PS.externals;

const SEG = 'Configuración de Windows → Configuración de seguridad → Directivas de cuenta → ';
const POL = [
  { id: 'pwd-len', scope: 'Equipo', path: SEG + 'Directiva de contraseñas', name: 'Longitud mínima de la contraseña', num: true, unit: 'caracteres', immediate: true },
  { id: 'pwd-cx', scope: 'Equipo', path: SEG + 'Directiva de contraseñas', name: 'La contraseña debe cumplir los requisitos de complejidad', immediate: true },
  { id: 'lock', scope: 'Equipo', path: SEG + 'Directiva de bloqueo de cuenta', name: 'Umbral de bloqueo de cuenta', num: true, unit: 'intentos fallidos', immediate: true },
  { id: 'nocmd', scope: 'Usuario', path: 'Plantillas administrativas → Sistema', name: 'Impedir el acceso al símbolo del sistema', reg: ['HKCU:\\SOFTWARE\\Policies\\Microsoft\\Windows\\System', 'DisableCMD', 1, 0] },
  { id: 'nocp', scope: 'Usuario', path: 'Plantillas administrativas → Panel de control', name: 'Prohibir el acceso al Panel de control y a Configuración del equipo', reg: ['HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\Explorer', 'NoControlPanel', 1, 0] },
  { id: 'nousb', scope: 'Usuario', path: 'Plantillas administrativas → Sistema → Acceso de almacenamiento extraíble', name: 'Todas las clases de almacenamiento extraíble: denegar todo acceso', reg: ['HKCU:\\SOFTWARE\\Policies\\Microsoft\\Windows\\RemovableStorageDevices', 'Deny_All', 1, 0] },
  { id: 'wu', scope: 'Equipo', path: 'Plantillas administrativas → Componentes de Windows → Windows Update', name: 'Configurar Actualizaciones automáticas', reg: ['HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU', 'NoAutoUpdate', 0, 1] }
];
const G = () => PS.state.gpo || (PS.state.gpo = { applied: {}, sec: { min: 0, complex: false, lock: 0 } });
const st = p => (G()[p.id] || { state: 'NotConfigured' });
const STATES = { enabled: 'Enabled', habilitada: 'Enabled', disabled: 'Disabled', deshabilitada: 'Disabled', notconfigured: 'NotConfigured', 'noconfigurada': 'NotConfigured' };
const ES = { Enabled: 'Habilitada', Disabled: 'Deshabilitada', NotConfigured: 'No configurada' };

/* ---- registro: crea la ruta si no existe ---- */
function ensureKey(abs) {
  const parts = abs.split('\\').filter(Boolean); let n = PS.state.fs[lc(parts[0])];
  for (const s of parts.slice(1)) { let k = n.kids[lc(s)]; if (!k) { k = PS.dir(s); k.props = {}; n.kids[lc(s)] = k; } n = k; }
  if (!n.props) n.props = {}; return n;
}
function applyOne(p) {
  const s = st(p);
  if (p.immediate) {
    const sec = G().sec;
    if (p.id === 'pwd-len') sec.min = s.state === 'Enabled' ? s.value : 0;
    if (p.id === 'pwd-cx') sec.complex = s.state === 'Enabled';
    if (p.id === 'lock') sec.lock = s.state === 'Enabled' ? s.value : 0;
    return;
  }
  const [path, name, onV, offV] = p.reg; const key = ensureKey(path);
  if (s.state === 'NotConfigured') { delete key.props[name]; G().applied[p.id] = false; }
  else { key.props[name] = s.state === 'Enabled' ? onV : offV; G().applied[p.id] = true; }
}

PS.checkPassword = function (sec, user, cmd) {
  const { min, complex } = G().sec; const pw = sec && sec.__plain;
  if (pw === undefined) return;
  let bad = pw.length < min;
  if (complex) {
    const cats = [/[A-ZÁÉÍÓÚÑ]/, /[a-záéíóúñ]/, /\d/, /[^A-Za-z0-9áéíóúñÁÉÍÓÚÑ]/].filter(r => r.test(pw)).length;
    bad = bad || pw.length < 6 || cats < 3 || (user && pw.toLowerCase().includes(String(user).toLowerCase()));
  }
  if (bad) throw new PSError(`${cmd} : La contraseña no cumple los requisitos de la directiva de contraseñas. Compruebe la longitud mínima, la complejidad y los requisitos del historial de contraseñas.`, 'InvalidPasswordException');
};

/* ---- cmdlets del emulador para manejar las políticas ---- */
PS.types.Politica = { cols: ['Ámbito', 'Estado', ['Valor', 'Valor'], 'Política'] };
const pObj = p => { const s = st(p); return mk('Politica', { 'Ámbito': p.scope, Estado: ES[s.state], Valor: s.state === 'Enabled' && p.num ? `${s.value} ${p.unit}` : '', 'Política': p.name }); };
const find = (q, cmd) => {
  const w = PS.wildcard(/[*?]/.test(q) ? q : '*' + q + '*');
  const m = POL.filter(p => w.test(p.name));
  if (!m.length) throw new PSError(`${cmd} : No se encuentra ninguna política que coincida con '${q}'. Use Get-Politica para ver las disponibles.`, 'PolicyNotFound');
  if (m.length > 1) throw new PSError(`${cmd} : '${q}' coincide con ${m.length} políticas; sea más específico.`, 'AmbiguousPolicy');
  return m[0];
};
D('Get-Politica', 'Emulador', '(Extra del emulador) Muestra las políticas de gpedit.msc que se pueden practicar y su estado.', {
  params: ['Name'], ex: ['Get-Politica', 'Get-Politica -Name "*símbolo del sistema*"'],
  fn: async a => (a.Name === undefined ? POL : [find(str(a.Name), 'Get-Politica')]).map(pObj)
});
D('Set-Politica', 'Emulador', '(Extra del emulador) Equivale a abrir la política en gpedit.msc y marcar Habilitada, Deshabilitada o No configurada.', {
  params: ['Name', 'State', 'Value'], required: ['Name', 'State'], admin: true,
  ex: ['Set-Politica -Name "Longitud mínima" -State Enabled -Value 8', 'Set-Politica -Name "*símbolo del sistema*" -State Enabled', 'Set-Politica -Name "*símbolo del sistema*" -State NotConfigured'],
  fn: async a => {
    const p = find(str(a.Name), 'Set-Politica'); const s = STATES[lc(str(a.State))];
    if (!s) throw new PSError(`Set-Politica : Estado '${a.State}' no válido. Use Enabled, Disabled o NotConfigured.`, 'InvalidArgument');
    if (p.num && s === 'Enabled' && (a.Value === undefined || isNaN(+a.Value))) throw new PSError(`Set-Politica : La política '${p.name}' necesita un valor numérico (${p.unit}): use -Value.`, 'ParameterBindingException');
    if (!p.num && a.Value !== undefined) throw new PSError(`Set-Politica : La política '${p.name}' no admite -Value.`, 'ParameterBindingException');
    if (p.id === 'pwd-cx' && s === 'Disabled') G()[p.id] = { state: 'Disabled' }; else G()[p.id] = { state: s, value: p.num ? +a.Value : undefined };
    if (p.immediate) applyOne(p);
    PS.print(`Política guardada: «${p.name}» → ${ES[s]}${p.num && s === 'Enabled' ? ' (' + a.Value + ')' : ''}.` + (p.immediate ? ' Se aplica de inmediato.' : ' Se aplicará al ejecutar gpupdate /force.'), 'c-cyan');
    return [];
  }
});

/* ---- gpedit.msc, gpupdate, gpresult ---- */
X['gpedit.msc'] = async () => {
  if (!PS.state.admin) { PS.print('(Simulado) Sin elevar, gpedit.msc pide credenciales de administrador (UAC).', 'c-yellow'); return []; }
  PS.print('(Simulado) Se abriría el Editor de directivas de grupo local. El emulador solo reproduce la línea de comandos:\n usa Get-Politica para ver las políticas y Set-Politica para cambiarlas.\n', 'c-cyan');
  return POL.map(pObj);
};
X.gpupdate = async (args) => {
  POL.forEach(applyOne);
  const f = args.some(x => /^\/force$/i.test(x));
  return ['Actualizando directiva...', '', 'La actualización de la directiva de equipo se completó correctamente.', 'La actualización de la directiva de usuario se completó correctamente.'].concat(f ? [] : ['', '(Sin /force solo se reaplican las directivas que han cambiado.)']);
};
const anyApplied = scope => POL.some(p => p.scope === scope && !p.immediate && G().applied[p.id]) || (scope === 'Equipo' && POL.some(p => p.immediate && st(p).state !== 'NotConfigured'));
const hdr = () => ['', 'Herramienta de resultados de directiva de grupo del sistema operativo Microsoft (R) Windows (R) v2.0', '© Microsoft Corporation. Todos los derechos reservados.', '', 'Creado el ' + new Date().toLocaleString('es-ES'), ''];
const sect = (title, scope) => [title, '-'.repeat(title.length), `    Nombre del sitio:    N/D`, `    Objetos de directiva de grupo aplicados`, `    ---------------------------------------`, anyApplied(scope) ? '        Directiva de grupo local' : '        N/D', '', `    Los siguientes objetos de directiva de grupo no se aplicaron porque se filtraron`, `    ---------------------------------------------------------------------------`, '        N/D', ''];
X.gpresult = async (args) => {
  const S = PS.state; const l = args.map(lc);
  if (l.includes('/h') || l.includes('/x')) {
    const dest = args[args.findIndex(x => /^\/[hx]$/i.test(x)) + 1]; if (!dest) return ['ERROR: falta la ruta del archivo de salida. Uso: gpresult /h C:\\informe-gpo.html'];
    const abs = PS.absPath(dest); const par = PS.getNode(PS.parentOf(abs)); if (!par) return [`ERROR: no se encuentra la ruta '${PS.parentOf(abs)}'.`];
    const n = PS.file(PS.baseName(abs), '<html>Informe de directiva de grupo (simulado)</html>'); par.kids[lc(n.name)] = n;
    return ['INFORMACIÓN: Se ha generado el informe en ' + abs];
  }
  if (!l.includes('/r') && !l.includes('/v') && !l.includes('/z')) return ['Uso: gpresult /r | /v | /h <archivo.html>'];
  const out = hdr().concat([`DATOS DE RESULTADO DE LA DIRECTIVA DE GRUPO PARA ${S.hostname}\\Alumno en ${S.hostname}`, ''],
    sect('CONFIGURACIÓN DE EQUIPO', 'Equipo'), ['CONFIGURACIÓN DE USUARIO', '------------------------'], sect('', 'Usuario').slice(2));
  if (l.includes('/v') || l.includes('/z')) {
    out.push('Valores de directiva aplicados (registro)', '-----------------------------------------');
    const rows = POL.filter(p => !p.immediate && G().applied[p.id]);
    if (!rows.length) out.push('    (ninguno)');
    rows.forEach(p => out.push(`    ${p.name}`, `        Clave:  ${p.reg[0]}`, `        Valor:  ${p.reg[1]} = ${ensureKey(p.reg[0]).props[p.reg[1]]}`));
    POL.filter(p => p.immediate && st(p).state !== 'NotConfigured').forEach(p => out.push(`    ${p.name}`, `        Estado: ${ES[st(p).state]}${st(p).value !== undefined ? ' (' + st(p).value + ')' : ''}`));
  } else out.push('(Con /r solo aparece el nombre del GPO aplicado; para ver cada valor use gpresult /v o gpresult /h informe.html)');
  return out;
};
const net0 = X.net;
X.net = async (args) => {
  if (lc(args[0]) !== 'accounts') return net0(args);
  const s = G().sec;
  return ['Forzar cierre de sesión tras expirar la hora de inicio de sesión:  Nunca', 'Duración máxima de la contraseña (días):                    42', 'Longitud mínima de la contraseña:                           ' + s.min,
    'Umbral de bloqueo:                                          ' + (s.lock || 'Nunca'), 'El comando se ha completado correctamente.'];
};
})();
