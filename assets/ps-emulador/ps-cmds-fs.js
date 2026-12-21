(function () {
'use strict';
/* Cmdlets de sistema de ficheros y registro (Get-ChildItem, New-Item, Get-ItemProperty...). */
const { mk, PSError, lc, str, toArr, getProp } = PS;
const { D, tag, need } = PS;

function fsItem(abs, n) {
  const isDir = n.type === 'dir';
  const o = mk('FsItem', {
    Mode: isDir ? 'd-----' : '-a----', Name: n.name, Length: isDir ? undefined : (n.content ? n.content.length : 1024), LastWriteTime: n.mtime,
    FullName: abs, PSIsContainer: isDir, BaseName: n.name.replace(/\.[^.]+$/, ''), Extension: isDir ? '' : (/\.[^.]+$/.exec(n.name) || [''])[0], DirectoryName: PS.parentOf(abs), Attributes: isDir ? 'Directory' : 'Archive'
  });
  if (isDir) delete o.Length;
  Object.defineProperty(o, '__node', { value: n }); Object.defineProperty(o, '__parent', { value: PS.parentOf(abs) });
  return o;
}
PS.fsItem = fsItem;
const kids = n => Object.values(n.kids).sort((x, y) => (x.type === y.type ? 0 : x.type === 'dir' ? -1 : 1) || x.name.localeCompare(y.name));
/* Expande rutas con comodines en el último segmento */
function expand(p, cmd) {
  const out = [];
  for (const raw of toArr(p).map(str)) {
    const abs = PS.absPath(raw);
    const last = PS.baseName(abs);
    if (/[*?]/.test(last)) {
      const par = PS.getNode(PS.parentOf(abs));
      if (!par) throw new PSError(`${cmd} : No se encuentra la ruta de acceso '${PS.parentOf(abs)}' porque no existe.`, 'PathNotFound');
      const m = kids(par).filter(k => PS.wildcard(last).test(k.name));
      m.forEach(k => out.push([PS.parentOf(abs).replace(/\\$/, '') + '\\' + k.name, k]));
    } else {
      const n = PS.getNode(abs);
      if (!n) throw new PSError(`${cmd} : No se encuentra la ruta de acceso '${abs}' porque no existe.`, 'PathNotFound');
      out.push([abs, n]);
    }
  }
  return out;
}
PS.expand = expand;
function walk(abs, n, rec, acc) {
  for (const k of kids(n)) { const ka = abs.replace(/\\$/, '') + '\\' + k.name; acc.push([ka, k]); if (rec && k.type === 'dir') walk(ka, k, rec, acc); }
  return acc;
}
function mkdirp(abs) {
  const parts = abs.split('\\').filter(Boolean); let n = PS.state.fs[lc(parts[0])];
  if (!n) throw new PSError(`No se encuentra la unidad '${parts[0]}'. Una unidad con el nombre '${parts[0].replace(':', '')}' no existe.`, 'DriveNotFound');
  for (const s of parts.slice(1)) { if (!n.kids[lc(s)]) { const c = n.props ? PS.dir(s) : PS.dir(s); if (n.props) c.props = {}; n.kids[lc(s)] = c; n.mtime = new Date(); } n = n.kids[lc(s)]; if (n.type !== 'dir') throw new PSError(`El elemento '${s}' no es una carpeta.`); }
  return n;
}
const pathArg = a => a.Path !== undefined ? a.Path : a.LiteralPath;

D('Get-Location', 'Microsoft.PowerShell.Management', 'Obtiene información sobre la ubicación de trabajo actual.', { fn: async () => mk('Location', { Path: PS.state.cwd }) }, ['pwd', 'gl']);
D('Set-Location', 'Microsoft.PowerShell.Management', 'Establece la ubicación de trabajo actual.', {
  params: ['Path'], alias: { literalpath: 'Path' }, ex: ['Set-Location C:\\Users'], fn: async a => {
    const p = a.Path === undefined ? 'C:\\Users\\Alumno' : a.Path; const abs = PS.absPath(p); const n = PS.getNode(abs);
    if (!n) throw new PSError(`Set-Location : No se encuentra la ruta de acceso '${abs}' porque no existe.`, 'PathNotFound');
    if (n.type !== 'dir') throw new PSError(`Set-Location : La ruta '${abs}' no es un contenedor.`);
    PS.state.cwd = abs.length > 3 ? abs : abs; return [];
  }
}, ['cd', 'chdir', 'sl']);
D('Get-ChildItem', 'Microsoft.PowerShell.Management', 'Obtiene los elementos y los elementos secundarios de una o varias ubicaciones.', {
  params: ['Path', 'Filter', 'Name'], switches: ['Recurse', 'Force', 'Directory', 'File', 'Name'], pos: ['Path', 'Filter'], alias: { literalpath: 'Path', include: 'Filter' },
  ex: ['Get-ChildItem C:\\Departamentos', 'Get-ChildItem -Recurse C:\\Users', 'dir HKCU:\\Control Panel'],
  fn: async a => {
    const paths = a.Path === undefined ? [PS.state.cwd] : toArr(a.Path);
    let res = [];
    for (const [abs, n] of expand(paths, 'Get-ChildItem')) {
      if (n.type === 'file') { res.push([abs, n]); continue; }
      if (n.props) {
        const hive = abs.startsWith('HKCU') ? 'HKEY_CURRENT_USER' : 'HKEY_LOCAL_MACHINE';
        const o = mk('RegKey', {}); Object.defineProperty(o, '__hive', { value: hive + abs.slice(5) });
        Object.defineProperty(o, '__kids', { value: kids(n).map(k => ({ Name: k.name, Property: Object.keys(k.props || {}).map(p => `${p} : ${k.props[p]}`).join('\n') })) });
        return o;
      }
      res.push(...walk(abs, n, a.Recurse, []));
    }
    if (a.Filter) res = res.filter(([, n]) => PS.wildcard(a.Filter).test(n.name));
    if (a.Directory) res = res.filter(([, n]) => n.type === 'dir'); if (a.File) res = res.filter(([, n]) => n.type === 'file');
    if (a.Name) return res.map(([, n]) => n.name);
    return res.map(([ab, n]) => fsItem(ab, n));
  }
}, ['ls', 'dir', 'gci']);
D('Get-Item', 'Microsoft.PowerShell.Management', 'Obtiene el elemento en la ubicación especificada.', { params: ['Path'], required: ['Path'], alias: { literalpath: 'Path' }, fn: async a => expand(a.Path, 'Get-Item').map(([ab, n]) => fsItem(ab, n)) }, ['gi']);
D('Test-Path', 'Microsoft.PowerShell.Management', 'Determina si todos los elementos de una ruta de acceso existen.', {
  params: ['Path', 'PathType'], required: ['Path'], alias: { literalpath: 'Path' }, fn: async a => {
    const n = PS.getNode(PS.absPath(str(toArr(a.Path)[0]))); if (!n) return false;
    return a.PathType ? (lc(a.PathType) === 'container' ? n.type === 'dir' : n.type === 'file') : true;
  }
});
D('New-Item', 'Microsoft.PowerShell.Management', 'Crea un nuevo elemento.', {
  params: ['Path', 'Name', 'ItemType', 'Value'], switches: ['Force'], ex: ['New-Item -Path C:\\Departamentos\\Compras -ItemType Directory', 'New-Item -Path C:\\Temp -Name notas.txt -ItemType File'],
  fn: async a => {
    let parent, name;
    if (a.Name !== undefined) { parent = PS.absPath(a.Path === undefined ? PS.state.cwd : a.Path); name = str(a.Name); }
    else { need(a, 'Path'); const abs = PS.absPath(a.Path); parent = PS.parentOf(abs); name = PS.baseName(abs); }
    const full = parent.replace(/\\$/, '') + '\\' + name; const type = a.ItemType ? lc(a.ItemType) : (PS.isReg(full) ? 'key' : 'file');
    if (!['directory', 'file', 'key', 'itemtype'].includes(type) && !['dir', 'folder'].includes(type)) throw new PSError(`New-Item : No se puede crear el elemento de tipo '${a.ItemType}'.`);
    const ex = PS.getNode(full);
    if (ex && !a.Force) throw new PSError(`New-Item : Ya existe un elemento con el nombre especificado: ${full}.`, 'ItemExists');
    const isDir = type !== 'file';
    const par = mkdirp(parent);
    if (isDir) { const n = mkdirp(full); return fsItem(full, n); }
    const f = PS.file(name, a.Value !== undefined ? str(a.Value) : ''); par.kids[lc(name)] = f; par.mtime = new Date(); return fsItem(full, f);
  }
}, ['ni']);
D('mkdir', 'Microsoft.PowerShell.Management', 'Crea un directorio (función de PowerShell).', {
  params: ['Path'], required: ['Path'], fn: async a => toArr(a.Path).map(p => { const abs = PS.absPath(p); if (PS.getNode(abs)) throw new PSError(`mkdir : Ya existe un elemento con el nombre especificado: ${abs}.`, 'ItemExists'); return fsItem(abs, mkdirp(abs)); })
}, ['md']);
D('Remove-Item', 'Microsoft.PowerShell.Management', 'Elimina los elementos especificados.', {
  params: ['Path'], switches: ['Recurse', 'Force'], required: ['Path'], alias: { literalpath: 'Path' }, ex: ['Remove-Item C:\\Temp\\notas.txt', 'Remove-Item C:\\Temp -Recurse'],
  fn: async a => {
    for (const [abs, n] of expand(a.Path, 'Remove-Item')) {
      if (abs.length <= 3) throw new PSError(`Remove-Item : No se puede quitar la unidad '${abs}'.`);
      if (n.type === 'dir' && Object.keys(n.kids).length && !a.Recurse && !(await PS.confirm(`El elemento en ${abs} tiene elementos secundarios y no se especificó el parámetro Recurse. Si continúa, todos los elementos secundarios se quitarán con el elemento. ¿Está seguro de que desea continuar?`))) continue;
      const par = PS.getNode(PS.parentOf(abs)); delete par.kids[lc(n.name)]; par.mtime = new Date();
    }
    return [];
  }
}, ['rm', 'del', 'ri', 'rd', 'erase', 'rmdir']);
const clone = n => { const c = Object.assign({}, n, { kids: {}, acl: { owner: n.acl.owner, protected: false, rules: [] }, mtime: new Date() }); Object.values(n.kids || {}).forEach(k => { c.kids[lc(k.name)] = clone(k); }); if (n.type === 'file') delete c.kids; return c; };
function place(srcAbs, src, dstArg, move, rec, cmd) {
  let dabs = PS.absPath(dstArg); let dn = PS.getNode(dabs); let name = src.name, par;
  if (dn && dn.type === 'dir') par = dn; else { par = PS.getNode(PS.parentOf(dabs)); name = PS.baseName(dabs); if (!par) throw new PSError(`${cmd} : No se encuentra la ruta de acceso '${PS.parentOf(dabs)}' porque no existe.`, 'PathNotFound'); }
  if (src.type === 'dir' && !rec && !move && Object.keys(src.kids).length) { /* PS copia solo la carpeta vacía */ }
  const c = src.type === 'dir' && !rec && !move ? Object.assign(clone(src), { kids: {} }) : clone(src); c.name = name; par.kids[lc(name)] = c;
  if (move) { delete PS.getNode(PS.parentOf(srcAbs)).kids[lc(src.name)]; }
}
D('Copy-Item', 'Microsoft.PowerShell.Management', 'Copia un elemento de una ubicación a otra.', {
  params: ['Path', 'Destination'], switches: ['Recurse', 'Force'], required: ['Path', 'Destination'], ex: ['Copy-Item C:\\a.txt C:\\Temp\\ -Recurse'],
  fn: async a => { expand(a.Path, 'Copy-Item').forEach(([abs, n]) => place(abs, n, a.Destination, false, a.Recurse, 'Copy-Item')); return []; }
}, ['cp', 'copy']);
D('Move-Item', 'Microsoft.PowerShell.Management', 'Mueve un elemento a otra ubicación.', {
  params: ['Path', 'Destination'], switches: ['Force'], required: ['Path', 'Destination'], fn: async a => { expand(a.Path, 'Move-Item').forEach(([abs, n]) => place(abs, n, a.Destination, true, true, 'Move-Item')); return []; }
}, ['mv', 'move']);
D('Rename-Item', 'Microsoft.PowerShell.Management', 'Cambia el nombre de un elemento.', {
  params: ['Path', 'NewName'], required: ['Path', 'NewName'], fn: async a => {
    const [abs, n] = expand(a.Path, 'Rename-Item')[0]; const par = PS.getNode(PS.parentOf(abs));
    if (par.kids[lc(a.NewName)]) throw new PSError(`Rename-Item : Ya existe un elemento con el nombre '${a.NewName}'.`, 'ItemExists');
    delete par.kids[lc(n.name)]; n.name = str(a.NewName); par.kids[lc(n.name)] = n; return [];
  }
}, ['rni', 'ren']);
D('Get-Content', 'Microsoft.PowerShell.Management', 'Obtiene el contenido del elemento en la ubicación especificada.', {
  params: ['Path'], required: ['Path'], alias: { literalpath: 'Path' }, fn: async a => expand(a.Path, 'Get-Content').flatMap(([abs, n]) => { if (n.type === 'dir') throw new PSError(`Get-Content : Acceso denegado a la ruta '${abs}'.`, 'UnauthorizedAccess'); return n.content.split('\n').filter((l, i, arr) => !(i === arr.length - 1 && l === '')); })
}, ['cat', 'type', 'gc']);
const writeC = (append) => async a => {
  const abs = PS.absPath(toArr(a.Path)[0]); let n = PS.getNode(abs);
  if (!n) { const par = PS.getNode(PS.parentOf(abs)); if (!par) throw new PSError(`No se encuentra la ruta de acceso '${PS.parentOf(abs)}' porque no existe.`, 'PathNotFound'); n = PS.file(PS.baseName(abs)); par.kids[lc(n.name)] = n; }
  const txt = toArr(a.Value).map(str).join('\n') + '\n'; n.content = append ? n.content + txt : txt; n.mtime = new Date(); return [];
};
D('Set-Content', 'Microsoft.PowerShell.Management', 'Escribe o reemplaza el contenido de un elemento.', { params: ['Path', 'Value'], required: ['Path'], fn: writeC(false) }, ['sc']);
D('Add-Content', 'Microsoft.PowerShell.Management', 'Agrega contenido a los elementos especificados.', { params: ['Path', 'Value'], required: ['Path'], fn: writeC(true) }, ['ac']);

/* ---------- registro (comparte el mismo árbol de nodos) ---------- */
const regNode = (p, cmd) => { const abs = PS.absPath(p); const n = PS.getNode(abs); if (!n) throw new PSError(`${cmd} : No se puede encontrar la ruta de acceso '${abs}' porque no existe.`, 'PathNotFound'); return { abs, n }; };
const regWrite = abs => { if (/^HKLM/i.test(abs) && !PS.state.admin) throw new PSError('Acceso denegado al escribir en HKEY_LOCAL_MACHINE. Ejecute PowerShell como administrador.', 'UnauthorizedAccessException'); };
D('Get-ItemProperty', 'Microsoft.PowerShell.Management', 'Obtiene las propiedades del elemento especificado.', {
  params: ['Path', 'Name'], required: ['Path'], alias: { literalpath: 'Path' }, ex: ['Get-ItemProperty -Path "HKCU:\\Control Panel\\Desktop"', 'Get-ItemProperty -Path "HKCU:\\Control Panel\\Desktop" -Name Wallpaper'],
  fn: async a => toArr(a.Path).map(p => {
    const { abs, n } = regNode(p, 'Get-ItemProperty');
    if (!n.props) return fsItem(abs, n);
    const o = {}; const names = a.Name ? toArr(a.Name).map(str) : Object.keys(n.props);
    for (const k of names) { const kk = Object.keys(n.props).find(x => lc(x) === lc(k)); if (kk === undefined) throw new PSError(`Get-ItemProperty : La propiedad ${k} no existe en la ruta de acceso ${abs}.`, 'PropertyNotFound'); o[kk] = n.props[kk]; }
    const hive = (/^HKCU/i.test(abs) ? 'HKEY_CURRENT_USER' : 'HKEY_LOCAL_MACHINE') + abs.slice(5);
    o.PSPath = 'Microsoft.PowerShell.Core\\Registry::' + hive; o.PSParentPath = 'Microsoft.PowerShell.Core\\Registry::' + hive.replace(/\\[^\\]+$/, '');
    o.PSChildName = n.name; o.PSProvider = 'Microsoft.PowerShell.Core\\Registry'; return mk('RegItem', o);
  })
}, ['gp']);
D('Get-ItemPropertyValue', 'Microsoft.PowerShell.Management', 'Obtiene el valor de una o varias propiedades del elemento.', {
  params: ['Path', 'Name'], required: ['Path', 'Name'], fn: async a => { const { abs, n } = regNode(a.Path, 'Get-ItemPropertyValue'); const k = Object.keys(n.props || {}).find(x => lc(x) === lc(a.Name)); if (k === undefined) throw new PSError(`Get-ItemPropertyValue : La propiedad ${a.Name} no existe en la ruta de acceso ${abs}.`); return n.props[k]; }
});
D('Set-ItemProperty', 'Microsoft.PowerShell.Management', 'Crea o cambia el valor de una propiedad de un elemento.', {
  params: ['Path', 'Name', 'Value'], required: ['Path', 'Name'], ex: ['Set-ItemProperty -Path "HKCU:\\Control Panel\\Desktop" -Name Wallpaper -Value "C:\\ruta\\imagen.jpg"'],
  fn: async a => { const { abs, n } = regNode(a.Path, 'Set-ItemProperty'); if (!n.props) throw new PSError('Set-ItemProperty : Solo se admiten claves del registro.'); regWrite(abs); const k = Object.keys(n.props).find(x => lc(x) === lc(a.Name)) || a.Name; n.props[k] = a.Value; return []; }
}, ['sp']);
D('New-ItemProperty', 'Microsoft.PowerShell.Management', 'Crea una nueva propiedad para un elemento y establece su valor.', {
  params: ['Path', 'Name', 'Value', 'PropertyType'], switches: ['Force'], required: ['Path', 'Name'], fn: async a => {
    const { abs, n } = regNode(a.Path, 'New-ItemProperty'); regWrite(abs);
    if (n.props[a.Name] !== undefined && !a.Force) throw new PSError(`New-ItemProperty : La propiedad ${a.Name} ya existe.`, 'PropertyExists');
    n.props[a.Name] = a.Value === undefined ? '' : a.Value; return mk('RegItem', { [a.Name]: n.props[a.Name], PSChildName: n.name });
  }
});
D('Remove-ItemProperty', 'Microsoft.PowerShell.Management', 'Elimina una propiedad y su valor de un elemento.', {
  params: ['Path', 'Name'], required: ['Path', 'Name'], fn: async a => { const { abs, n } = regNode(a.Path, 'Remove-ItemProperty'); regWrite(abs); const k = Object.keys(n.props || {}).find(x => lc(x) === lc(a.Name)); if (k === undefined) throw new PSError(`Remove-ItemProperty : La propiedad ${a.Name} no existe en la ruta de acceso ${abs}.`); delete n.props[k]; return []; }
});
})();
