(function () {
'use strict';
/* Estado simulado del sistema VM-WIN: sistema de ficheros, registro, usuarios, discos, servicios, red... */
const { mk, PSError, lc, str } = PS;
const GB = 1024 ** 3, MB = 1024 ** 2;
const fmtSize = b => b >= GB ? (b / GB).toFixed(2) + ' GB' : b >= MB ? (b / MB).toFixed(2) + ' MB' : (b / 1024).toFixed(2) + ' KB';
PS.fmtSize = fmtSize;
const dnow = () => new Date();

/* ---------- nodos de sistema de ficheros / registro ---------- */
function dir(name, kids) {
  const n = { type: 'dir', name, kids: {}, mtime: dnow(), acl: { owner: 'BUILTIN\\Administradores', protected: false, rules: [] } };
  (kids || []).forEach(k => { n.kids[lc(k.name)] = k; });
  return n;
}
function file(name, content) { return { type: 'file', name, content: content || '', mtime: dnow(), acl: { owner: 'DESKTOP-VMWIN\\Alumno', protected: false, rules: [] } }; }
function regKey(name, props, kids) { const n = dir(name, kids); n.props = props || {}; return n; }
PS.dir = dir; PS.file = file;

PS.initState = function (admin) {
  const S = PS.state = {
    admin: admin !== false, cwd: 'C:\\Users\\Alumno', hostname: 'DESKTOP-VMWIN', pendingHost: null, workgroup: 'WORKGROUP', pendingWg: null,
    execPolicy: { MachinePolicy: 'Undefined', UserPolicy: 'Undefined', Process: 'Undefined', CurrentUser: 'Undefined', LocalMachine: 'Restricted' },
    tz: 'UTC', culture: 'en-US', sysLocale: 'en-US', homeGeo: 244, langs: ['en-US'], restoreOn: true, restore: [], nextPid: 7200
  };
  PS.vars = {};
  const rootAcl = [
    { id: 'NT AUTHORITY\\SYSTEM', rights: 'FullControl', type: 'Allow' }, { id: 'BUILTIN\\Administradores', rights: 'FullControl', type: 'Allow' },
    { id: 'BUILTIN\\Usuarios', rights: 'ReadAndExecute, Synchronize', type: 'Allow' }
  ];
  const c = dir('C:', [
    dir('Users', [dir('Alumno', [dir('Desktop'), dir('Documents', [file('notas.txt', 'Apuntes de SOM\n')]), dir('Downloads'), dir('Pictures')]), dir('Public')]),
    dir('Windows', [dir('System32'), dir('Temp'), file('notepad.exe')]),
    dir('Program Files', [dir('Oracle', [dir('VirtualBox Guest Additions')])]), dir('Program Files (x86)')
  ]);
  c.acl.rules = rootAcl;
  const d = dir('D:', [file('VBoxWindowsAdditions.exe'), file('autorun.inf')]);
  S.fs = { 'c:': c, 'd:': d };
  S.fs['hkcu:'] = regKey('HKCU:', {}, [
    regKey('Control Panel', {}, [
      regKey('Desktop', { Wallpaper: 'C:\\Windows\\Web\\Wallpaper\\Windows\\img0.jpg', WallpaperStyle: '10', TileWallpaper: '0', ScreenSaveActive: '1', ScreenSaveTimeOut: '600' }),
      regKey('International', { LocaleName: 'en-US', sCountry: 'Estados Unidos', sShortDate: 'M/d/yyyy' }),
      regKey('Keyboard', { KeyboardDelay: '1', KeyboardSpeed: '31' })
    ]),
    regKey('Software', {}, [regKey('Microsoft', {}, [regKey('Windows', {}, [regKey('CurrentVersion', {}, [regKey('Explorer', { ShowFrequent: 1 })])])])])
  ]);
  S.fs['hklm:'] = regKey('HKLM:', {}, [
    regKey('SOFTWARE', {}, [regKey('Microsoft', {}, [regKey('Windows NT', {}, [regKey('CurrentVersion', { ProductName: 'Windows 11 Pro', CurrentBuild: '22631', DisplayVersion: '23H2', EditionID: 'Professional', RegisteredOwner: 'Alumno' })])])]),
    regKey('SYSTEM', {}, [regKey('CurrentControlSet', {}, [regKey('Services', {})])])
  ]);

  S.users = [
    { Name: 'Administrador', FullName: '', Description: 'Cuenta integrada para la administración del equipo o dominio', Enabled: false, NeverExp: false },
    { Name: 'Alumno', FullName: 'Alumno SMR', Description: '', Enabled: true, NeverExp: true },
    { Name: 'DefaultAccount', FullName: '', Description: 'Cuenta de usuario administrada por el sistema.', Enabled: false, NeverExp: true },
    { Name: 'Invitado', FullName: '', Description: 'Cuenta integrada para el acceso como invitado al equipo o dominio', Enabled: false, NeverExp: true },
    { Name: 'WDAGUtilityAccount', FullName: '', Description: 'Cuenta de usuario administrada y usada por el sistema para escenarios de Windows Defender Application Guard.', Enabled: false, NeverExp: false }
  ];
  S.groups = [
    { Name: 'Administradores', Description: 'Los administradores tienen acceso completo y sin restricciones al equipo o dominio', Members: ['Administrador', 'Alumno'] },
    { Name: 'Invitados', Description: 'De forma predeterminada, los invitados tienen el mismo acceso que los miembros del grupo Usuarios', Members: ['Invitado'] },
    { Name: 'Operadores de copia de seguridad', Description: 'Los operadores de copia de seguridad pueden reemplazar restricciones de seguridad', Members: [] },
    { Name: 'Usuarios', Description: 'Los usuarios no pueden hacer cambios accidentales o intencionados en el sistema', Members: ['Alumno'] },
    { Name: 'Usuarios avanzados', Description: 'Los usuarios avanzados se incluyen por compatibilidad con versiones anteriores', Members: [] },
    { Name: 'Usuarios de escritorio remoto', Description: 'Los miembros de este grupo tienen permiso para iniciar sesión de forma remota', Members: [] }
  ];
  const P = (n, id, h, pm, ws, cpu) => ({ ProcessName: n, Id: id, Handles: h, NPM: Math.round(h / 40), PM: pm * 1024, WS: ws * 1024, CPU: cpu, SI: id < 700 ? 0 : 1 });
  S.procs = [P('System', 4, 4800, 200, 11000, 30.4), P('smss', 380, 52, 1100, 1200, 0.1), P('csrss', 520, 640, 1900, 5200, 4.2), P('wininit', 600, 160, 1500, 6200, 0.2),
    P('services', 700, 520, 6400, 11000, 9.8), P('lsass', 712, 1450, 11000, 24000, 12.1), P('svchost', 840, 1230, 22000, 47000, 38.4), P('svchost', 912, 540, 9200, 21000, 6.7), P('svchost', 1204, 410, 7800, 18000, 3.9),
    P('dwm', 1080, 1100, 78000, 98000, 91.3), P('spoolsv', 1860, 320, 9500, 17000, 1.8), P('MsMpEng', 2240, 1500, 190000, 210000, 144.6), P('VBoxService', 1960, 160, 2900, 8100, 8.5),
    P('explorer', 3320, 3100, 96000, 160000, 77.4), P('SearchHost', 4012, 980, 88000, 130000, 22.9), P('RuntimeBroker', 4208, 420, 12500, 31000, 4.4), P('VBoxTray', 4660, 380, 3200, 10500, 3.1),
    P('msedge', 5120, 1650, 135000, 220000, 165.2), P('msedge', 5388, 280, 24000, 45000, 12.0), P('OneDrive', 5740, 800, 61000, 95000, 18.8), P('powershell', 6100, 720, 52000, 78000, 4.9)];
  S.procs.forEach(p => { p.Name = p.ProcessName; });
  const V = (n, d, st, t) => ({ Name: n, DisplayName: d, Status: st, StartType: t });
  S.services = [V('AudioSrv', 'Audio de Windows', 'Running', 'Automatic'), V('BITS', 'Servicio de transferencia inteligente en segundo plano (BITS)', 'Running', 'Manual'), V('BthServ', 'Servicio de compatibilidad con Bluetooth', 'Stopped', 'Manual'),
    V('Dhcp', 'Cliente DHCP', 'Running', 'Automatic'), V('Dnscache', 'Cliente DNS', 'Running', 'Automatic'), V('EventLog', 'Registro de eventos de Windows', 'Running', 'Automatic'),
    V('Fax', 'Fax', 'Stopped', 'Manual'), V('LanmanServer', 'Servidor', 'Running', 'Automatic'), V('LanmanWorkstation', 'Estación de trabajo', 'Running', 'Automatic'), V('mpssvc', 'Firewall de Windows Defender', 'Running', 'Automatic'),
    V('PlugPlay', 'Plug and Play', 'Running', 'Manual'), V('RemoteRegistry', 'Registro remoto', 'Stopped', 'Disabled'), V('Schedule', 'Programador de tareas', 'Running', 'Automatic'),
    V('Spooler', 'Cola de impresión', 'Running', 'Automatic'), V('SysMain', 'SysMain', 'Running', 'Automatic'), V('TermService', 'Servicios de Escritorio remoto', 'Stopped', 'Manual'),
    V('Themes', 'Temas', 'Running', 'Automatic'), V('VBoxService', 'VirtualBox Guest Additions Service', 'Running', 'Automatic'), V('W32Time', 'Hora de Windows', 'Running', 'Manual'),
    V('WinDefend', 'Servicio antivirus de Microsoft Defender', 'Running', 'Automatic'), V('Winmgmt', 'Instrumental de administración de Windows', 'Running', 'Automatic'), V('wuauserv', 'Windows Update', 'Stopped', 'Manual'), V('WSearch', 'Windows Search', 'Running', 'Automatic')];
  S.net = { Name: 'Ethernet', Desc: 'Intel(R) PRO/1000 MT Desktop Adapter', ifIndex: 6, Status: 'Up', Mac: '08-00-27-4B-1F-2C', Speed: '1 Gbps', dhcp: true, ips: [{ ip: '192.168.1.37', prefix: 24 }], gw: '192.168.1.1', dns: ['192.168.1.1'], profile: 'Red' };
  S.disks = [
    { Number: 0, FriendlyName: 'VBOX HARDDISK', Serial: 'VB6fa0c1a2-1b2c3d4e', Health: 'Healthy', Op: 'Online', Size: 60 * GB, Style: 'GPT', parts: [
      { n: 1, letter: '', off: 1 * MB, size: 100 * MB, type: 'System' }, { n: 2, letter: '', off: 101 * MB, size: 16 * MB, type: 'Reserved' },
      { n: 3, letter: 'C', off: 117 * MB, size: 59 * GB, type: 'Basic' }, { n: 4, letter: '', off: 59 * GB + 117 * MB, size: 800 * MB, type: 'Recovery' }] },
    { Number: 1, FriendlyName: 'VBOX HARDDISK', Serial: 'VB1d9e77f0-5a6b7c8d', Health: 'Healthy', Op: 'Online', Size: 20 * GB, Style: 'GPT', parts: [] }];
  S.vols = [{ L: 'C', Label: '', Fs: 'NTFS', Type: 'Fixed', Size: 59 * GB, Free: 42.3 * GB, Health: 'Healthy' }, { L: 'D', Label: 'VBox_GAs_7.0.12', Fs: 'CDFS', Type: 'CD-ROM', Size: 58.4 * MB, Free: 0, Health: 'Healthy' }];
  S.shares = [{ Name: 'ADMIN$', Path: 'C:\\Windows', Desc: 'Admin remota', special: true, acc: [] }, { Name: 'C$', Path: 'C:\\', Desc: 'Recurso predeterminado', special: true, acc: [] }, { Name: 'IPC$', Path: '', Desc: 'IPC remota', special: true, acc: [] }];
  S.tasks = [
    { Path: '\\Microsoft\\Windows\\WindowsUpdate\\', Name: 'Scheduled Start', State: 'Ready', trig: 'Diario', act: 'sc.exe start wuauserv' },
    { Path: '\\Microsoft\\Windows\\Defrag\\', Name: 'ScheduledDefrag', State: 'Ready', trig: 'Semanal', act: 'defrag.exe -c -h -o -$' },
    { Path: '\\', Name: 'OneDrive Standalone Update Task', State: 'Ready', trig: 'Diario', act: 'OneDriveStandaloneUpdater.exe' }];
  S.hotfixes = [['KB5034123', 'Security Update', 'NT AUTHORITY\\SYSTEM', '2026-11-12'], ['KB5033375', 'Update', 'NT AUTHORITY\\SYSTEM', '2026-10-14'], ['KB5032393', 'Update', 'NT AUTHORITY\\SYSTEM', '2026-09-09']];
  S.pnp = [['OK', 'System', 'Adaptador de pantalla básico de Microsoft', 'ROOT\\BASICDISPLAY\\0000'], ['OK', 'Net', 'Intel(R) PRO/1000 MT Desktop Adapter', 'PCI\\VEN_8086&DEV_100E&SUBSYS_001E8086\\3&267A616A&0&18'],
    ['OK', 'DiskDrive', 'VBOX HARDDISK', 'SCSI\\DISK&VEN_VBOX&PROD_HARDDISK\\4&2B7E5B5&0&000000'], ['OK', 'Media', 'Dispositivo de audio de alta definición', 'HDAUDIO\\FUNC_01&VEN_8086\\5&1A2B3C&0&0001'],
    ['OK', 'Keyboard', 'Teclado PS/2 estándar', 'ACPI\\PNP0303\\4&1F2E3D&0'], ['OK', 'Mouse', 'Mouse integrado de VirtualBox', 'ACPI\\VBOX0001\\4&C0FFEE&0'], ['Unknown', 'USB', 'Controlador USB 3.0 (xHCI)', 'PCI\\VEN_1033&DEV_0194\\3&267A616A&0&60']];
};

/* ---------- rutas y nodos ---------- */
PS.absPath = function (p, base) {
  p = String(p).replace(/\//g, '\\');
  if (p === '~') p = 'C:\\Users\\Alumno'; else if (p.startsWith('~\\')) p = 'C:\\Users\\Alumno' + p.slice(1);
  p = p.replace(/^[A-Za-z]+::/, '');
  if (!/^[A-Za-z0-9]+:/.test(p)) p = (base || PS.state.cwd).replace(/\\$/, '') + '\\' + p;
  else if (/^[A-Za-z]:(?![\\])/.test(p) && p.length > 2) p = p.slice(0, 2) + '\\' + p.slice(2);
  const m = /^([A-Za-z0-9]+:)\\?(.*)$/.exec(p);
  const out = [];
  for (const s of m[2].split('\\')) { if (!s || s === '.') continue; if (s === '..') out.pop(); else out.push(s); }
  return m[1].toUpperCase() + (out.length ? '\\' + out.join('\\') : '\\');
};
PS.getNode = function (abs) {
  const parts = abs.split('\\').filter(Boolean);
  let n = PS.state.fs[lc(parts[0])];
  for (const s of parts.slice(1)) { if (!n || n.type !== 'dir') return null; n = n.kids[lc(s)]; }
  return n || null;
};
PS.parentOf = abs => { const i = abs.lastIndexOf('\\'); return i <= 2 ? abs.slice(0, 3) : abs.slice(0, i); };
PS.baseName = abs => abs.replace(/\\$/, '').split('\\').pop();
PS.isReg = abs => /^HK(CU|LM):/i.test(abs);
PS.mustNode = function (p, cmd) {
  const abs = PS.absPath(p); const n = PS.getNode(abs);
  if (!n) throw new PSError(`No se encuentra la ruta de acceso '${abs}' porque no existe.`, 'PathNotFound');
  return { abs, n };
};

/* ---------- ACL ---------- */
const WELL = ['everyone', 'todos', 'system', 'administradores', 'usuarios', 'invitados', 'usuarios autenticados', 'administrators', 'users', 'creator owner'];
PS.checkIdentity = function (id) {
  const S = PS.state; let name = String(id); let dom = '';
  if (name.includes('\\')) { [dom, name] = name.split('\\'); }
  const l = lc(name), d = lc(dom);
  const known = S.users.some(u => lc(u.Name) === l) || S.groups.some(g => lc(g.Name) === l) || WELL.includes(l);
  const domOk = !dom || [lc(S.hostname), lc(S.workgroup), 'techpyme', '.', 'builtin', 'nt authority'].includes(d);
  if (!known || !domOk) throw new PSError('Algunas o todas las referencias de identidad no se pudieron traducir.', 'IdentityNotMappedException');
  const local = S.users.find(u => lc(u.Name) === l) || S.groups.find(g => lc(g.Name) === l);
  if (local && !['builtin', 'nt authority'].includes(d)) return `${S.hostname}\\${local.Name}`;
  return dom ? `${dom}\\${name}` : name;
};
PS.effectiveRules = function (abs) {
  const n = PS.getNode(abs); if (!n) return [];
  const own = n.acl.rules.map(r => ({ ...r, inh: false }));
  if (n.acl.protected || abs.length <= 3) return own;
  return own.concat(PS.effectiveRules(PS.parentOf(abs)).map(r => ({ ...r, inh: true })).filter(r => !own.some(o => o.id === r.id && o.type === r.type && o.rights === r.rights)));
};
PS.ruleObj = r => mk('FileSystemAccessRule', { FileSystemRights: r.rights, AccessControlType: r.type, IdentityReference: r.id, IsInherited: !!r.inh, InheritanceFlags: r.infl || 'ContainerInherit, ObjectInherit', PropagationFlags: 'None' });

/* ---------- tipos y columnas por defecto ---------- */
const T = PS.types;
const dt = d => `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}     ${p(d.getHours())}:${p(d.getMinutes())}`;
function p(n) { return String(n).padStart(2, '0'); }
T.Process = { cols: [['Handles', 'Handles', true], ['NPM(K)', o => Math.round(o.NPM / 1), true], ['PM(K)', o => Math.round(o.PM / 1024), true], ['WS(K)', o => Math.round(o.WS / 1024), true], ['CPU(s)', o => o.CPU ? o.CPU.toFixed(2) : '', true], ['Id', 'Id', true], ['SI', 'SI', true], 'ProcessName'], tn: 'System.Diagnostics.Process' };
T.Service = { cols: ['Status', 'Name', 'DisplayName'], tn: 'System.ServiceProcess.ServiceController' };
T.LocalUser = { cols: ['Name', 'Enabled', 'Description'], tn: 'Microsoft.PowerShell.Commands.LocalUser' };
T.LocalGroup = { cols: ['Name', 'Description'], tn: 'Microsoft.PowerShell.Commands.LocalGroup' };
T.LocalPrincipal = { cols: ['ObjectClass', 'Name', 'PrincipalSource'], tn: 'Microsoft.PowerShell.Commands.LocalPrincipal' };
T.NetAdapter = { cols: ['Name', ['InterfaceDescription', 'Desc'], ['ifIndex', 'ifIndex', true], 'Status', 'MacAddress', 'LinkSpeed'], tn: 'Microsoft.Management.Infrastructure.CimInstance#ROOT/StandardCimv2/MSFT_NetAdapter' };
T.NetIPConfiguration = { list: true, cols: ['InterfaceAlias', 'InterfaceIndex', 'InterfaceDescription', ['NetProfile.Name', 'NetProfileName'], 'IPv4Address', 'IPv4DefaultGateway', 'DNSServer'] };
T.NetIPAddress = { list: true, cols: ['IPAddress', 'InterfaceIndex', 'InterfaceAlias', 'AddressFamily', 'Type', 'PrefixLength', 'PrefixOrigin', 'SuffixOrigin', 'AddressState'] };
T.DnsClientServerAddress = { cols: ['InterfaceAlias', ['InterfaceIndex', 'InterfaceIndex', true], 'AddressFamily', 'ServerAddresses'] };
T.PingReply = { cols: ['Source', 'Destination', ['IPV4Address', 'IPV4Address'], ['Bytes', 'Bytes', true], ['Time(ms)', 'Time', true]] };
T.Disk = { cols: [['Number', 'Number', true], ['Friendly Name', 'FriendlyName'], ['Serial Number', 'SerialNumber'], 'HealthStatus', 'OperationalStatus', ['Total Size', o => fmtSize(o.Size), true], ['Partition Style', 'PartitionStyle']] };
T.Partition = { cols: [['PartitionNumber', 'PartitionNumber', true], 'DriveLetter', ['Offset', 'Offset', true], ['Size', o => fmtSize(o.Size), true], 'Type'] };
T.Volume = { cols: ['DriveLetter', 'FriendlyName', 'FileSystemType', 'DriveType', 'HealthStatus', 'OperationalStatus', ['SizeRemaining', o => fmtSize(o.SizeRemaining), true], ['Size', o => fmtSize(o.Size), true]] };
T.SmbShare = { cols: ['Name', 'ScopeName', 'Path', 'Description'] };
T.SmbShareAccess = { cols: ['Name', 'ScopeName', 'AccountName', 'AccessControlType', 'AccessRight'] };
T.ScheduledTask = { cols: ['TaskPath', 'TaskName', 'State'] };
T.ScheduledTaskAction = { list: true, cols: ['Id', 'Arguments', 'Execute', 'WorkingDirectory'] };
T.ScheduledTaskTrigger = { list: true, cols: ['Enabled', 'StartBoundary', 'DaysInterval', 'Repetition'] };
T.ScheduledTaskInfo = { list: true, cols: ['LastRunTime', 'LastTaskResult', 'NextRunTime', 'NumberOfMissedRuns', 'TaskName', 'TaskPath'] };
T.RestorePoint = { cols: [['CreationTime', o => str(o.CreationTime)], 'Description', ['SequenceNumber', 'SequenceNumber', true], 'EventType', 'RestorePointType'] };
T.FileSystemAccessRule = { list: true, cols: ['FileSystemRights', 'AccessControlType', 'IdentityReference', 'IsInherited', 'InheritanceFlags', 'PropagationFlags'] };
T.Acl = {
  list: true, cols: ['Path', 'Owner', 'Group', ['Access', o => o.Access.map(r => `${r.IdentityReference} ${r.AccessControlType} ${r.FileSystemRights}`).join('\n')], 'Audit', 'Sddl']
};
T.ExecPolicy = { cols: ['Scope', 'ExecutionPolicy'] };
T.TimeZone = { list: true, cols: ['Id', 'DisplayName', 'StandardName', 'DaylightName', 'BaseUtcOffset', 'SupportsDaylightSavingTime'] };
T.Culture = { cols: [['LCID', 'LCID', true], 'Name', 'DisplayName'] };
T.HotFix = { cols: ['Source', 'Description', 'HotFixID', 'InstalledBy', 'InstalledOn'] };
T.PnpDevice = { cols: ['Status', 'Class', 'FriendlyName', 'InstanceId'] };
T.CommandInfo = { cols: ['CommandType', 'Name', 'Version', 'Source'] };
T.AliasInfo = { cols: ['CommandType', 'Name', 'Version', 'Source'] };
T.MemberInfo = { cols: ['Name', 'MemberType', 'Definition'] };
T.Counter = { custom: g => g.map(o => `\nTimestamp                 CounterSamples\n---------                 --------------\n${dt(o.Timestamp).replace(/ {5}/, ' ')}:00  ${o.Path} :\n${' '.repeat(26)}${o.Value.toFixed(6)}\n`).join('\n') };
T.PSVersionTable = { list: true, cols: ['PSVersion', 'PSEdition', 'BuildVersion'] };
T.Hashtable = { cols: ['Name', 'Value'], custom: g => g.map(o => PS.fmtTable(Object.keys(o).map(k => ({ Name: k, Value: o[k] })), ['Name', 'Value'])).join('') };
T.ComputerInfo = { list: true, cols: [] };
T.Location = { cols: ['Path'] };
T.RegItem = { custom: g => g.map(o => { const w = Math.max(...Object.keys(o).map(k => k.length)); return '\n' + Object.keys(o).map(k => k.padEnd(w) + ' : ' + str(o[k])).join('\n') + '\n'; }).join('') };
T.RegKey = { custom: g => g.map(o => `\n    Hive: ${o.__hive}\n\n` + PS.fmtTable(o.__kids, [['Name', 'Name'], ['Property', 'Property']]).trim().replace(/^/, '') + '\n').join('') };
const mode = n => n.type === 'dir' ? 'd-----' : '-a----';
T.FsItem = {
  custom: g => {
    const by = {};
    g.forEach(o => { (by[o.__parent] = by[o.__parent] || []).push(o); });
    return Object.keys(by).map(par => {
      const rows = by[par];
      const lw = Math.max(6, ...rows.map(r => r.__node.type === 'file' ? String(r.Length).length : 0));
      const out = ['', `    Directorio: ${par}`, '', 'Mode'.padEnd(13) + ' ' + 'LastWriteTime'.padStart(20) + ' ' + 'Length'.padStart(lw) + ' Name', '----'.padEnd(13) + ' ' + '-------------'.padStart(20) + ' ' + '------'.padStart(lw) + ' ----'];
      rows.forEach(r => out.push(mode(r.__node).padEnd(13) + ' ' + dt(r.__node.mtime).padStart(20) + ' ' + (r.__node.type === 'file' ? String(r.Length) : '').padStart(lw) + ' ' + r.Name));
      out.push(''); return out.join('\n');
    }).join('\n');
  }
};
})();
