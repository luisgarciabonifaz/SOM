(function () {
'use strict';
/* Permisos NTFS, recursos compartidos SMB, tareas programadas, rendimiento, copias y comandos clásicos (UT5-UT6). */
const { mk, PSError, lc, str, toArr, getProp } = PS;
const { D, tag, need } = PS;

/* ================= NTFS: Get-Acl / Set-Acl ================= */
const RIGHTS = ['FullControl', 'Modify', 'ReadAndExecute', 'Read', 'Write', 'ListDirectory', 'ReadData', 'WriteData', 'CreateFiles', 'CreateDirectories', 'AppendData', 'ReadExtendedAttributes', 'WriteExtendedAttributes', 'Traverse', 'ExecuteFile', 'DeleteSubdirectoriesAndFiles', 'ReadAttributes', 'WriteAttributes', 'Delete', 'ReadPermissions', 'ChangePermissions', 'TakeOwnership', 'Synchronize'];
const normRights = r => {
  const parts = String(r).split(',').map(s => s.trim()).filter(Boolean);
  for (const p of parts) if (!RIGHTS.find(x => lc(x) === lc(p))) throw new PSError(`New-Object : No se puede convertir el valor "${p}" al tipo "System.Security.AccessControl.FileSystemRights". Los valores válidos son: ${RIGHTS.slice(0, 6).join(', ')}...`, 'InvalidArgument');
  const canon = parts.map(p => RIGHTS.find(x => lc(x) === lc(p)));
  if (canon.length === 1 && ['Modify', 'ReadAndExecute', 'Read', 'Write'].includes(canon[0])) return canon[0] + ', Synchronize';
  return canon.join(', ');
};
const ATOM = { FullControl: ['R', 'W', 'X', 'D', 'P', 'O'], Modify: ['R', 'W', 'X', 'D'], ReadAndExecute: ['R', 'X'], Read: ['R'], Write: ['W'], Delete: ['D'], ChangePermissions: ['P'], TakeOwnership: ['O'], ListDirectory: ['R'], ReadData: ['R'], WriteData: ['W'], Traverse: ['X'], ExecuteFile: ['X'] };
const atoms = r => new Set(String(r).split(',').map(s => s.trim()).flatMap(s => ATOM[s] || []));
function sortRules(rs) { return rs.slice().sort((a, b) => (a.inh - b.inh) || ((a.type === 'Deny' ? 0 : 1) - (b.type === 'Deny' ? 0 : 1))); }
function aclObj(abs) {
  const n = PS.getNode(abs); const st = { abs, protected: n.acl.protected, owner: n.acl.owner, rules: n.acl.rules.map(r => ({ ...r })), inherited: n.acl.protected || abs.length <= 3 ? [] : PS.effectiveRules(PS.parentOf(abs)).map(r => ({ ...r, inh: true })) };
  const o = mk('Acl', { Path: 'Microsoft.PowerShell.Core\\FileSystem::' + abs, Owner: st.owner, Group: 'DESKTOP-VMWIN\\Ninguno', Access: [], Audit: '', Sddl: 'O:BAG:S-1-5-21-...D:AI(A;OICIID;FA;;;SY)(A;OICIID;FA;;;BA)' });
  Object.defineProperty(o, '__st', { value: st });
  const refresh = () => { o.Access = sortRules(st.rules.map(r => ({ ...r, inh: false })).concat(st.protected ? [] : st.inherited)).map(PS.ruleObj); o.Owner = st.owner; };
  const same = (x, y) => lc(x.id) === lc(y.IdentityReference) && x.type === y.AccessControlType;
  Object.defineProperty(o, '__m', {
    value: {
      SetAccessRule: r => { st.rules = st.rules.filter(x => !same(x, r)); st.rules.push({ id: r.IdentityReference, rights: r.FileSystemRights, type: r.AccessControlType, infl: r.InheritanceFlags }); refresh(); },
      AddAccessRule: r => { if (!st.rules.some(x => same(x, r) && x.rights === r.FileSystemRights)) st.rules.push({ id: r.IdentityReference, rights: r.FileSystemRights, type: r.AccessControlType, infl: r.InheritanceFlags }); refresh(); },
      RemoveAccessRule: r => { const l = st.rules.length; st.rules = st.rules.filter(x => !(same(x, r) && x.rights === r.FileSystemRights)); refresh(); return st.rules.length < l; },
      RemoveAccessRuleAll: r => { st.rules = st.rules.filter(x => lc(x.id) !== lc(r.IdentityReference)); refresh(); },
      PurgeAccessRules: id => { st.rules = st.rules.filter(x => lc(x.id) !== lc(str(id)) && lc(x.id.split('\\').pop()) !== lc(str(id).split('\\').pop())); refresh(); },
      SetAccessRuleProtection: (prot, keep) => { if (prot && keep && !st.protected) st.rules = st.rules.concat(st.inherited.map(r => ({ ...r, inh: false }))); st.protected = !!prot; refresh(); },
      SetOwner: id => { st.owner = PS.checkIdentity(str(id)); refresh(); }
    }
  });
  refresh(); return o;
}
D('Get-Acl', 'Microsoft.PowerShell.Security', 'Obtiene el descriptor de seguridad de un recurso, como un archivo o una carpeta.', {
  params: ['Path'], required: ['Path'], alias: { literalpath: 'Path' }, ex: ['Get-Acl -Path "C:\\Departamentos\\Compras"', '(Get-Acl C:\\Departamentos\\Compras).Access'],
  fn: async a => toArr(a.Path).map(p => { const { abs } = PS.mustNode(p); return aclObj(abs); })
});
D('Set-Acl', 'Microsoft.PowerShell.Security', 'Cambia el descriptor de seguridad de un recurso especificado.', {
  params: ['Path', 'AclObject'], required: ['Path', 'AclObject'], alias: { literalpath: 'Path' }, ex: ['Set-Acl -Path "C:\\Departamentos\\Compras" -AclObject $acl'],
  fn: async a => {
    if (!a.AclObject || a.AclObject.__t !== 'Acl') throw new PSError('Set-Acl : No se puede convertir el argumento de -AclObject: debe ser un objeto de seguridad obtenido con Get-Acl.', 'ParameterBindingException');
    if (!PS.state.admin) throw new PSError('Set-Acl : Intento de realizar una operación no autorizada. Ejecute PowerShell como administrador.', 'UnauthorizedAccessException');
    const st = a.AclObject.__st;
    for (const p of toArr(a.Path)) {
      const { abs, n } = PS.mustNode(p);
      const rules = st.rules.map(r => ({ ...r, id: PS.checkIdentity(r.id) }));
      n.acl = { owner: st.owner, protected: st.protected, rules };
    }
    return [];
  }
});
D('New-Object', 'Microsoft.PowerShell.Utility', 'Crea una instancia de un objeto .NET o COM.', {
  params: ['TypeName', 'ArgumentList', 'Property'], required: ['TypeName'], ex: ['New-Object System.Security.AccessControl.FileSystemAccessRule("TECHPYME\\Compras","Modify","ContainerInherit,ObjectInherit","None","Allow")'],
  fn: async a => {
    const t = lc(a.TypeName); const args = toArr(a.ArgumentList);
    if (t.endsWith('filesystemaccessrule')) {
      let id, rights, infl = 'ContainerInherit, ObjectInherit', type;
      if (args.length === 3) [id, rights, type] = args; else if (args.length === 5) { [id, rights, infl, , type] = args; } else throw new PSError('New-Object : No se encuentra ningún constructor de FileSystemAccessRule con ese número de argumentos (use 3 o 5).', 'ConstructorNotFound');
      const ty = ['Allow', 'Deny'].find(x => lc(x) === lc(type)); if (!ty) throw new PSError(`New-Object : No se puede convertir el valor "${type}" al tipo "AccessControlType". Valores válidos: Allow, Deny.`, 'InvalidArgument');
      return PS.ruleObj({ id: str(id), rights: normRights(rights), type: ty, infl: String(infl).split(',').map(s => s.trim()).join(', '), inh: false });
    }
    if (t === 'pscustomobject' || t === 'psobject' || t === 'system.object') { const o = {}; if (a.Property) Object.keys(a.Property).forEach(k => { o[k] = a.Property[k]; }); return mk('PSCustomObject', o); }
    throw new PSError(`New-Object : No se encuentra el tipo [${a.TypeName}]: compruebe que el ensamblado que lo contiene está cargado.`, 'TypeNotFound');
  }
});
D('Get-EffectiveAccess', 'Emulador', '(Extra del emulador) Calcula el permiso NTFS efectivo de un usuario sobre una carpeta, como la pestaña "Permisos efectivos".', {
  params: ['Path', 'User'], required: ['Path', 'User'], ex: ['Get-EffectiveAccess -Path C:\\Departamentos\\Direccion -User compras01'],
  fn: async a => {
    const { abs } = PS.mustNode(a.Path); const u = PS.findUser(str(a.User), 'Get-EffectiveAccess');
    const groups = PS.state.groups.filter(g => g.Members.some(m => lc(m) === lc(u.Name))).map(g => lc(g.Name));
    const mine = new Set([lc(u.Name), 'todos', 'everyone', ...groups]);
    if (groups.includes('administradores')) mine.add('system');
    const rules = PS.effectiveRules(abs).filter(r => mine.has(lc(r.id.split('\\').pop())));
    const allow = new Set(), deny = new Set();
    rules.forEach(r => atoms(r.rights).forEach(x => (r.type === 'Deny' ? deny : allow).add(x)));
    const eff = [...allow].filter(x => !deny.has(x)); const has = k => eff.includes(k);
    const lvl = has('P') && has('O') ? 'FullControl' : has('W') && has('D') ? 'Modify' : has('R') && has('X') && !has('W') ? 'ReadAndExecute' : has('W') ? 'Write' : has('R') ? 'Read' : 'Sin acceso';
    return mk('EffectiveAccess', { Path: abs, User: u.Name, Grupos: groups.join(', '), Reglas: rules.map(r => `${r.id} ${r.type} ${r.rights}`).join(' | '), Efectivo: lvl });
  }
});
PS.types.EffectiveAccess = { list: true, cols: ['Path', 'User', 'Grupos', 'Reglas', 'Efectivo'] };

/* ================= SMB ================= */
const shObj = s => tag(mk('SmbShare', { Name: s.Name, ScopeName: '*', Path: s.Path, Description: s.Desc }), 'SmbShare');
const accObj = (s, r) => mk('SmbShareAccess', { Name: s.Name, ScopeName: '*', AccountName: r.acc, AccessControlType: r.type, AccessRight: r.right });
const findShare = (n, cmd) => { const s = PS.state.shares.find(s => lc(s.Name) === lc(n)); if (!s) throw new PSError(`${cmd} : No hay objetos MSFT_SmbShare con la propiedad 'Name' igual a '${n}'. Compruebe el valor e inténtelo de nuevo.`, 'CmdletizationQuery_NotFound'); return s; };
const acct = (x) => { const id = PS.checkIdentity(str(x)); return id; };
D('New-SmbShare', 'SmbShare', 'Crea un recurso compartido SMB.', {
  params: ['Name', 'Path', 'Description', 'FullAccess', 'ChangeAccess', 'ReadAccess', 'NoAccess'], required: ['Name', 'Path'], admin: true,
  ex: ['New-SmbShare -Name "Compras" -Path "C:\\Departamentos\\Compras" -FullAccess "TECHPYME\\Compras"'],
  fn: async a => {
    const abs = PS.absPath(a.Path); const n = PS.getNode(abs);
    if (!n || n.type !== 'dir') throw new PSError(`New-SmbShare : El sistema no puede encontrar la ruta de acceso especificada: '${abs}'.`, 'PathNotFound');
    if (PS.state.shares.some(s => lc(s.Name) === lc(a.Name))) throw new PSError(`New-SmbShare : Ya existe un recurso compartido con el nombre '${a.Name}'.`, 'ShareExists');
    const acc = [];
    [['FullAccess', 'Full', 'Allow'], ['ChangeAccess', 'Change', 'Allow'], ['ReadAccess', 'Read', 'Allow'], ['NoAccess', 'Full', 'Deny']].forEach(([k, right, type]) => toArr(a[k]).forEach(x => acc.push({ acc: acct(x), right, type })));
    if (!acc.length) acc.push({ acc: 'Todos', right: 'Read', type: 'Allow' });
    const s = { Name: str(a.Name), Path: abs, Desc: a.Description ? str(a.Description) : '', acc }; PS.state.shares.push(s); return shObj(s);
  }
});
D('Get-SmbShare', 'SmbShare', 'Recupera los recursos compartidos SMB del servidor.', { params: ['Name'], ex: ['Get-SmbShare'], fn: async a => a.Name === undefined ? PS.state.shares.map(shObj) : toArr(a.Name).map(n => shObj(findShare(str(n), 'Get-SmbShare'))) });
D('Remove-SmbShare', 'SmbShare', 'Elimina un recurso compartido SMB.', {
  params: ['Name'], switches: ['Force', 'Confirm'], required: ['Name'], admin: true, ex: ['Remove-SmbShare -Name "Compras" -Force'], fn: async a => {
    const s = findShare(str(a.Name), 'Remove-SmbShare'); if (s.special) throw new PSError(`Remove-SmbShare : No se puede quitar el recurso compartido administrativo '${s.Name}'.`);
    if (!a.Force && a.Confirm !== false) { PS.print(`\nConfirmar\n¿Está seguro de que desea realizar esta acción?\nRealizando la operación "Remove-SmbShare" en el destino "${s.Name}".`); if (!await PS.confirm('')) return []; }
    PS.state.shares = PS.state.shares.filter(x => x !== s); return [];
  }
});
D('Get-SmbShareAccess', 'SmbShare', 'Recupera la lista de control de acceso del recurso compartido SMB.', { params: ['Name'], required: ['Name'], fn: async a => { const s = findShare(str(a.Name), 'Get-SmbShareAccess'); return s.acc.map(r => accObj(s, r)); } });
const grant = (type, verb) => async a => {
  const s = findShare(str(a.Name), verb); if (s.special) throw new PSError(`${verb} : No se pueden modificar los permisos de un recurso administrativo.`);
  const who = acct(a.AccountName); const right = ['Full', 'Change', 'Read'].find(r => lc(r) === lc(a.AccessRight || 'Full')); if (!right) throw new PSError(`${verb} : AccessRight debe ser Full, Change o Read.`, 'ParameterBindingException');
  if (!a.Force) { PS.print(`\nConfirmar\n¿Está seguro de que desea realizar esta acción?\nRealizando la operación "${verb}" en el destino "${s.Name}".`); if (!await PS.confirm('')) return []; }
  s.acc = s.acc.filter(r => lc(r.acc) !== lc(who)); s.acc.push({ acc: who, right, type }); return s.acc.map(r => accObj(s, r));
};
D('Grant-SmbShareAccess', 'SmbShare', 'Concede permisos a un recurso compartido SMB.', { params: ['Name', 'AccountName', 'AccessRight'], switches: ['Force'], required: ['Name', 'AccountName', 'AccessRight'], admin: true, ex: ['Grant-SmbShareAccess -Name "Compras" -AccountName "TECHPYME\\Ventas" -AccessRight Read -Force'], fn: grant('Allow', 'Grant-SmbShareAccess') });
D('Block-SmbShareAccess', 'SmbShare', 'Deniega el acceso a un recurso compartido SMB.', { params: ['Name', 'AccountName'], switches: ['Force'], required: ['Name', 'AccountName'], admin: true, fn: async a => grant('Deny', 'Block-SmbShareAccess')({ ...a, AccessRight: 'Full' }) });
D('Revoke-SmbShareAccess', 'SmbShare', 'Revoca los permisos de un recurso compartido SMB.', {
  params: ['Name', 'AccountName'], switches: ['Force'], required: ['Name', 'AccountName'], admin: true, fn: async a => { const s = findShare(str(a.Name), 'Revoke-SmbShareAccess'); const who = acct(a.AccountName); s.acc = s.acc.filter(r => lc(r.acc) !== lc(who)); return s.acc.map(r => accObj(s, r)); }
});

/* ================= TAREAS PROGRAMADAS ================= */
const taskObj = t => tag(mk('ScheduledTask', { TaskPath: t.Path, TaskName: t.Name, State: t.State, Description: t.Description || '', Actions: t.acts || [], Triggers: t.trigs || [] }), 'ScheduledTask');
const parseAt = v => { if (v === undefined) return '00:00:00'; if (v instanceof Date) return v.toTimeString().slice(0, 8); const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(str(v).trim()); if (!m) return str(v); let h = +m[1]; if (m[3] && /pm/i.test(m[3]) && h < 12) h += 12; if (m[3] && /am/i.test(m[3]) && h === 12) h = 0; return `${String(h).padStart(2, '0')}:${m[2] || '00'}:00`; };
D('New-ScheduledTaskAction', 'ScheduledTasks', 'Crea una acción de tarea programada.', {
  params: ['Execute', 'Argument', 'WorkingDirectory'], required: ['Execute'], ex: ['New-ScheduledTaskAction -Execute "notepad.exe"'], fn: async a => mk('ScheduledTaskAction', { Id: '', Arguments: a.Argument ? str(a.Argument) : '', Execute: str(a.Execute), WorkingDirectory: a.WorkingDirectory ? str(a.WorkingDirectory) : '' })
});
D('New-ScheduledTaskTrigger', 'ScheduledTasks', 'Crea un desencadenador de tarea programada.', {
  params: ['At', 'DaysInterval', 'DaysOfWeek', 'WeeksInterval'], switches: ['Daily', 'Weekly', 'Once', 'AtLogOn', 'AtStartup'], ex: ['New-ScheduledTaskTrigger -Daily -At 9am', 'New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday -At 8:30am'],
  fn: async a => {
    const kind = a.Daily ? 'Daily' : a.Weekly ? 'Weekly' : a.Once ? 'Once' : a.AtLogOn ? 'AtLogOn' : a.AtStartup ? 'AtStartup' : null;
    if (!kind) throw new PSError('New-ScheduledTaskTrigger : Debe indicar -Daily, -Weekly, -Once, -AtLogOn o -AtStartup.', 'ParameterBindingException');
    if (['Daily', 'Weekly', 'Once'].includes(kind) && a.At === undefined) throw new PSError(`New-ScheduledTaskTrigger : El parámetro -At es obligatorio con -${kind}.`, 'MissingParameter');
    const d = new Date(); const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const o = mk('ScheduledTaskTrigger', { Enabled: true, StartBoundary: a.At !== undefined ? `${day}T${parseAt(a.At)}` : '', DaysInterval: kind === 'Daily' ? (a.DaysInterval || 1) : 0, Repetition: '' }); Object.defineProperty(o, '__kind', { value: kind }); return o;
  }
});
D('Register-ScheduledTask', 'ScheduledTasks', 'Registra una definición de tarea programada en el equipo local.', {
  params: ['TaskName', 'Action', 'Trigger', 'Description', 'TaskPath', 'User', 'RunLevel'], switches: ['Force'], required: ['TaskName', 'Action'], admin: true,
  ex: ['$a = New-ScheduledTaskAction -Execute "notepad.exe"\n$t = New-ScheduledTaskTrigger -Daily -At 9am\nRegister-ScheduledTask -TaskName "AvisoDiario" -Action $a -Trigger $t'],
  fn: async a => {
    if (!a.Action || a.Action.__t !== 'ScheduledTaskAction') throw new PSError('Register-ScheduledTask : -Action debe ser un objeto creado con New-ScheduledTaskAction.', 'ParameterBindingException');
    const p = a.TaskPath ? ('\\' + str(a.TaskPath).replace(/^\\|\\$/g, '') + '\\').replace('\\\\', '\\') : '\\'; const nm = str(a.TaskName);
    const ex = PS.state.tasks.find(t => lc(t.Name) === lc(nm) && t.Path === p);
    if (ex && !a.Force) throw new PSError('Register-ScheduledTask : No se puede crear un archivo que ya existe. (Use -Force para reemplazarla.)', 'AlreadyExists');
    PS.state.tasks = PS.state.tasks.filter(t => t !== ex);
    const t = { Path: p, Name: nm, State: 'Ready', Description: a.Description ? str(a.Description) : '', acts: [a.Action], trigs: toArr(a.Trigger), last: null }; PS.state.tasks.push(t); return taskObj(t);
  }
});
const findTasks = (a, cmd, inp) => {
  let l = PS.state.tasks; const names = a.TaskName !== undefined ? toArr(a.TaskName).map(str) : (inp && inp.length ? inp.map(x => x.TaskName) : null);
  if (names) { l = l.filter(t => names.some(n => PS.wildcard(n).test(t.Name))); if (!l.length) throw new PSError(`${cmd} : No hay objetos MSFT_ScheduledTask con la propiedad 'TaskName' igual a '${names[0]}'. Compruebe el valor e inténtelo de nuevo.`, 'CmdletizationQuery_NotFound'); }
  if (a.TaskPath) l = l.filter(t => PS.wildcard(str(a.TaskPath)).test(t.Path)); return l;
};
D('Get-ScheduledTask', 'ScheduledTasks', 'Obtiene las tareas programadas del equipo.', { params: ['TaskName', 'TaskPath'], ex: ['Get-ScheduledTask -TaskName "AvisoDiario"'], fn: async a => findTasks(a, 'Get-ScheduledTask').map(taskObj) });
D('Unregister-ScheduledTask', 'ScheduledTasks', 'Anula el registro de una tarea programada.', { params: ['TaskName'], switches: ['Confirm'], required: ['TaskName'], admin: true, fn: async a => { const l = findTasks(a, 'Unregister-ScheduledTask'); PS.state.tasks = PS.state.tasks.filter(t => !l.includes(t)); return []; } });
D('Start-ScheduledTask', 'ScheduledTasks', 'Inicia una tarea programada.', { params: ['TaskName'], required: ['TaskName'], admin: true, fn: async a => { findTasks(a, 'Start-ScheduledTask').forEach(t => { t.last = new Date(); const act = (t.acts && t.acts[0]) ? t.acts[0].Execute : ''; if (act) PS.launch(act); }); return []; } });
D('Disable-ScheduledTask', 'ScheduledTasks', 'Deshabilita una tarea programada.', { params: ['TaskName'], required: ['TaskName'], admin: true, fn: async a => { const l = findTasks(a, 'Disable-ScheduledTask'); l.forEach(t => { t.State = 'Disabled'; }); return l.map(taskObj); } });
D('Enable-ScheduledTask', 'ScheduledTasks', 'Habilita una tarea programada.', { params: ['TaskName'], required: ['TaskName'], admin: true, fn: async a => { const l = findTasks(a, 'Enable-ScheduledTask'); l.forEach(t => { t.State = 'Ready'; }); return l.map(taskObj); } });
D('Get-ScheduledTaskInfo', 'ScheduledTasks', 'Obtiene información de ejecución de una tarea programada.', { params: ['TaskName'], required: ['TaskName'], fn: async a => findTasks(a, 'Get-ScheduledTaskInfo').map(t => mk('ScheduledTaskInfo', { LastRunTime: t.last || '', LastTaskResult: t.last ? 0 : 267011, NextRunTime: '', NumberOfMissedRuns: 0, TaskName: t.Name, TaskPath: t.Path })) });

/* ================= RENDIMIENTO ================= */
const CNT = { '\\processor(_total)\\% processor time': () => 2 + Math.random() * 18, '\\memory\\available mbytes': () => 1700 + Math.random() * 60, '\\memory\\% committed bytes in use': () => 38 + Math.random() * 4, '\\logicaldisk(c:)\\% free space': () => 71.7, '\\physicaldisk(_total)\\% disk time': () => Math.random() * 12, '\\network interface(*)\\bytes total/sec': () => Math.random() * 5000 };
D('Get-Counter', 'Microsoft.PowerShell.Diagnostics', 'Obtiene datos de contadores de rendimiento.', {
  params: ['Counter', 'SampleInterval', 'MaxSamples'], ex: ["Get-Counter '\\Processor(_Total)\\% Processor Time'"], fn: async a => {
    const paths = a.Counter === undefined ? ['\\Processor(_Total)\\% Processor Time'] : toArr(a.Counter).map(str);
    return paths.map(p => { const f = CNT[lc(p)]; if (!f) throw new PSError(`Get-Counter : La ruta de acceso del contador especificada no es válida: '${p}'. Compruebe el nombre del contador (p. ej. '\\Processor(_Total)\\% Processor Time', '\\Memory\\Available MBytes').`, 'CounterApiError'); return mk('Counter', { Timestamp: new Date(), Path: `\\\\${lc(PS.state.hostname)}${lc(p)}`, Value: f() }); });
  }
});

/* ================= COPIAS / PUNTOS DE RESTAURACIÓN ================= */
const RPT = ['APPLICATION_INSTALL', 'APPLICATION_UNINSTALL', 'DEVICE_DRIVER_INSTALL', 'MODIFY_SETTINGS', 'CANCELLED_OPERATION'];
D('Checkpoint-Computer', 'Microsoft.PowerShell.Management', 'Crea un punto de restauración en el equipo local.', {
  params: ['Description', 'RestorePointType'], required: ['Description'], admin: true, ex: ['Checkpoint-Computer -Description "Antes de instalar Samba client" -RestorePointType "MODIFY_SETTINGS"'],
  fn: async a => {
    const ty = a.RestorePointType ? RPT.find(t => lc(t) === lc(a.RestorePointType)) : 'APPLICATION_INSTALL';
    if (!ty) throw new PSError(`Checkpoint-Computer : No se puede convertir "${a.RestorePointType}" al tipo RestorePointType. Valores válidos: ${RPT.join(', ')}.`, 'ParameterBindingException');
    if (!PS.state.restoreOn) { PS.print('ADVERTENCIA: No se puede crear el punto de restauración: la Protección del sistema está desactivada. Use Enable-ComputerRestore -Drive "C:\\".', 'c-yellow'); return []; }
    PS.state.restore.push({ CreationTime: new Date(), Description: str(a.Description), SequenceNumber: PS.state.restore.length + 1, EventType: 'BEGIN_SYSTEM_CHANGE', RestorePointType: ty }); return [];
  }
});
D('Enable-ComputerRestore', 'Microsoft.PowerShell.Management', 'Habilita la función Restaurar sistema.', { params: ['Drive'], required: ['Drive'], admin: true, fn: async () => { PS.state.restoreOn = true; return []; } });
D('Get-ComputerRestorePoint', 'Microsoft.PowerShell.Management', 'Obtiene los puntos de restauración del equipo local.', { fn: async () => PS.state.restore.map(r => mk('RestorePoint', r)) });

/* ================= COMANDOS CLÁSICOS (cmd.exe) ================= */
const X = PS.externals;
const maskOf = p => [24, 16, 8, 0].map((_, i) => { const b = Math.max(0, Math.min(8, p - i * 8)); return 256 - Math.pow(2, 8 - b); }).join('.');
X.ipconfig = async (args) => {
  const n = PS.state.net; const all = args.some(x => /^\/all$/i.test(x));
  if (args.some(x => /^\/flushdns$/i.test(x))) return ['', 'Configuración IP de Windows', '', 'Se vació correctamente la caché de resolución de DNS.'];
  const l = ['', 'Configuración IP de Windows', ''];
  if (all) l.push(`   Nombre de host. . . . . . . . . . . . . . : ${PS.state.hostname}`, '');
  l.push('', `Adaptador de Ethernet ${n.Name}:`, '');
  if (n.Status !== 'Up') return l.concat(['   Estado de los medios. . . . . . . . . . . : medios desconectados']);
  l.push('   Sufijo DNS específico para la conexión. . :');
  if (all) l.push(`   Descripción . . . . . . . . . . . . . . . : ${n.Desc}`, `   Dirección física. . . . . . . . . . . . . : ${n.Mac}`, `   DHCP habilitado . . . . . . . . . . . . . : ${n.dhcp ? 'sí' : 'no'}`);
  n.ips.forEach(i => { l.push(`   Dirección IPv4. . . . . . . . . . . . . . : ${i.ip}`, `   Máscara de subred . . . . . . . . . . . . : ${maskOf(i.prefix)}`); });
  l.push(`   Puerta de enlace predeterminada . . . . . : ${n.gw}`);
  if (all) n.dns.forEach((d, i) => l.push(`   Servidores DNS. . . . . . . . . . . . . . : ${d}`.replace(/Servidores DNS\. \./, i ? '                                               .' : 'Servidores DNS. .')));
  return l;
};
X.ping = async (args) => {
  const t = args.find(x => !x.startsWith('-') && !x.startsWith('/') && isNaN(x)); if (!t) return ['Uso: ping [-n recuentos] destino'];
  const ni = args.findIndex(x => x === '-n' || x === '/n'); const cnt = ni >= 0 ? +args[ni + 1] : 4; const r = PS.reach(t);
  if (!r) return [`Haciendo ping a ${t} con 32 bytes de datos:`, ...Array(cnt).fill('Tiempo de espera agotado para esta solicitud.'), '', `Estadísticas de ping para ${t}:`, `    Paquetes: enviados = ${cnt}, recibidos = 0, perdidos = ${cnt} (100% perdidos)`];
  const l = [`Haciendo ping a ${t} [${r.ip}] con 32 bytes de datos:`]; for (let i = 0; i < cnt; i++) l.push(`Respuesta desde ${r.ip}: bytes=32 tiempo${r.ms ? '=' + (r.ms + (i % 3)) + 'ms' : '<1m'} TTL=${r.ms ? 64 : 128}`);
  l.push('', `Estadísticas de ping para ${r.ip}:`, `    Paquetes: enviados = ${cnt}, recibidos = ${cnt}, perdidos = 0 (0% perdidos)`); return l;
};
X.hostname = async () => [PS.state.hostname];
X.whoami = async () => [`${PS.state.hostname.toLowerCase()}\\alumno`];
X.systeminfo = async () => ['Nombre de host:                 ' + PS.state.hostname, 'Nombre del sistema operativo:   Microsoft Windows 11 Pro', 'Versión del sistema operativo:  10.0.22631 N/D Compilación 22631', 'Tipo de sistema:                x64-based PC', 'Memoria física total:           4.096 MB', 'Dominio:                        ' + PS.state.workgroup, 'Zona horaria:                   ' + PS.state.tz];
X.tasklist = async () => ['', 'Nombre de imagen               PID Nombre de sesión  Núm. de ses  Uso de memoria', '========================= ======== ================ =========== ============', ...PS.state.procs.map(p => `${(p.ProcessName + '.exe').padEnd(25)} ${String(p.Id).padStart(8)} ${(p.SI ? 'Console' : 'Services').padEnd(16)} ${String(p.SI).padStart(11)} ${(Math.round(p.WS / 1024).toLocaleString('es-ES') + ' KB').padStart(12)}`)];
X.taskkill = async (args) => {
  const im = args.findIndex(x => /^\/im$/i.test(x)), pi = args.findIndex(x => /^\/pid$/i.test(x)); const S = PS.state;
  const t = im >= 0 ? S.procs.filter(p => lc(p.ProcessName + '.exe') === lc(args[im + 1])) : pi >= 0 ? S.procs.filter(p => p.Id === +args[pi + 1]) : [];
  if (!t.length) return ['ERROR: no se encontró el proceso.'];
  S.procs = S.procs.filter(p => !t.includes(p)); return t.map(p => `Correcto: se terminó el proceso "${p.ProcessName}.exe" con PID ${p.Id}.`);
};
X.shutdown = async (args) => ['(Simulado) shutdown ' + args.join(' ') + ' — el emulador no apaga el equipo.'];
X.net = async (args) => {
  const [s, ...r] = args; const S = PS.state;
  if (lc(s) === 'user' && !r.length) return ['', `Cuentas de usuario de \\\\${S.hostname}`, '', '-------------------------------------------------------------------------------', S.users.map(u => u.Name).join('    '), 'El comando se ha completado correctamente.'];
  if (lc(s) === 'localgroup' && !r.length) return ['', `Alias para \\\\${S.hostname}`, '', '-------------------------------------------------------------------------------', ...S.groups.map(g => '*' + g.Name), 'El comando se ha completado correctamente.'];
  if (lc(s) === 'share') return ['', 'Nombre       Recurso                         Descripción', '-------------------------------------------------------------------------------', ...S.shares.map(x => `${x.Name.padEnd(12)} ${x.Path.padEnd(31)} ${x.Desc}`), 'El comando se ha completado correctamente.'];
  return ['Para administrar usuarios y grupos use los cmdlets de PowerShell (New-LocalUser, Add-LocalGroupMember...). Aquí solo se simula: net user, net localgroup, net share.'];
};
const GUI = { 'gpedit.msc': 'el Editor de directivas de grupo local', 'secpol.msc': 'la Directiva de seguridad local', 'devmgmt.msc': 'el Administrador de dispositivos', 'diskmgmt.msc': 'la Administración de discos', 'lusrmgr.msc': 'Usuarios y grupos locales', 'compmgmt.msc': 'Administración de equipos', 'services.msc': 'Servicios', 'taskschd.msc': 'el Programador de tareas', 'eventvwr.msc': 'el Visor de eventos', 'fsmgmt.msc': 'Carpetas compartidas', 'regedit': 'el Editor del Registro', 'taskmgr': 'el Administrador de tareas', 'cleanmgr': 'el Liberador de espacio en disco', 'winver': 'la ventana "Acerca de Windows"', 'msinfo32': 'Información del sistema', 'control': 'el Panel de control', 'ncpa.cpl': 'Conexiones de red', 'perfmon': 'el Monitor de rendimiento', 'mmc': 'la Consola de administración', 'calc': 'la Calculadora', 'mspaint': 'Paint', 'notepad': 'el Bloc de notas', 'explorer': 'el Explorador de archivos' };
Object.keys(GUI).forEach(k => { X[k] = async () => { if (['notepad', 'calc', 'mspaint', 'regedit', 'taskmgr', 'mmc', 'explorer'].includes(k)) PS.launch(k); PS.print(`(Simulado) Se abriría ${GUI[k]}. El emulador solo reproduce la línea de comandos.`, 'c-cyan'); return []; }; });
X.exit = async () => { PS.print('(Cierre la pestaña del navegador para salir del emulador.)', 'c-cyan'); return []; };

/* icacls / takeown */
const LET = { F: 'FullControl', M: 'Modify', RX: 'ReadAndExecute', R: 'Read', W: 'Write', D: 'Delete' };
const letOf = r => { const s = String(r); return s.startsWith('FullControl') ? 'F' : s.startsWith('Modify') ? 'M' : s.startsWith('ReadAndExecute') ? 'RX' : s.startsWith('Read') ? 'R' : s.startsWith('Write') ? 'W' : '?'; };
X.icacls = async (args) => {
  if (!args.length) return ['Uso: icacls nombre /grant[:r] Id:perm | /deny Id:perm | /remove Id | /inheritance:d|r|e | /reset'];
  const { abs, n } = PS.mustNode(args[0]); const out = []; let changed = false;
  for (let i = 1; i < args.length; i++) {
    const op = lc(args[i]);
    if (/^\/(grant|deny)(:r)?$/.test(op)) {
      if (!PS.state.admin) return ['Acceso denegado. Ejecute como administrador.'];
      const spec = args[++i]; const m = /^(.+?):(.+)$/.exec(spec); if (!m) return ['Parámetro no válido: ' + spec];
      const letter = (/\(([A-Z]+)\)\s*$/.exec(m[2]) || [])[1]; if (!LET[letter]) return [`Parámetro no válido: ${spec} (use (F), (M), (RX), (R), (W) o (D))`];
      let id; try { id = PS.checkIdentity(m[1]); } catch (e) { return [`${m[1]}: no se ha realizado la asignación entre los nombres de cuenta y los identificadores de seguridad.`, 'Se procesaron correctamente 0 archivos; error al procesar 1 archivos']; }
      const type = op.startsWith('/deny') ? 'Deny' : 'Allow'; if (op.endsWith(':r')) n.acl.rules = n.acl.rules.filter(r => lc(r.id) !== lc(id));
      n.acl.rules.push({ id, rights: LET[letter] === 'FullControl' ? 'FullControl' : LET[letter] + (['Modify', 'ReadAndExecute', 'Read', 'Write'].includes(LET[letter]) ? ', Synchronize' : ''), type, infl: 'ContainerInherit, ObjectInherit' }); changed = true;
    } else if (op === '/remove') { const id = args[++i]; n.acl.rules = n.acl.rules.filter(r => lc(r.id.split('\\').pop()) !== lc(id.split('\\').pop())); changed = true; }
    else if (op === '/inheritance:d') { n.acl.rules = n.acl.rules.concat(PS.effectiveRules(abs).filter(r => r.inh).map(r => ({ ...r, inh: false }))); n.acl.protected = true; changed = true; }
    else if (op === '/inheritance:r') { n.acl.protected = true; changed = true; }
    else if (op === '/inheritance:e') { n.acl.protected = false; changed = true; }
    else if (op === '/reset') { n.acl.rules = []; n.acl.protected = false; changed = true; }
  }
  if (changed) return ['Se procesaron correctamente 1 archivos; error al procesar 0 archivos'];
  const rules = PS.effectiveRules(abs).sort((a, b) => (a.type === 'Deny' ? 0 : 1) - (b.type === 'Deny' ? 0 : 1));
  rules.forEach((r, i) => { const flags = (r.inh ? '(I)' : '') + '(OI)(CI)'; const t = `${r.id}:${r.type === 'Deny' ? '(DENY)' : ''}${flags}(${letOf(r.rights)})`; out.push(i === 0 ? `${abs} ${t}` : ' '.repeat(abs.length + 1) + t); });
  return out.concat(['', 'Se procesaron correctamente 1 archivos; error al procesar 0 archivos']);
};
X.takeown = async (args) => {
  const fi = args.findIndex(x => /^\/f$/i.test(x)); if (fi < 0) return ['Uso: takeown /f nombre_archivo [/r]'];
  if (!PS.state.admin) return ['ERROR: Acceso denegado. Ejecute como administrador.'];
  const { abs, n } = PS.mustNode(args[fi + 1]); n.acl.owner = `${PS.state.hostname}\\Alumno`; return [`CORRECTO: ahora el propietario del archivo "${abs}" es "${PS.state.hostname}\\Alumno".`];
};
})();
