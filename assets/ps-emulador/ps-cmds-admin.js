(function () {
'use strict';
/* Cmdlets de red (UT5), usuarios/grupos locales y discos (UT6). */
const { mk, PSError, lc, str, toArr, getProp } = PS;
const { D, tag, need } = PS;
const nameOf = x => (x && typeof x === 'object') ? str(x.Name) : str(x);
const localName = n => String(n).split('\\').pop();

/* ================= RED ================= */
const ipOk = s => /^(\d{1,3})(\.\d{1,3}){3}$/.test(s) && s.split('.').every(n => +n <= 255);
const maskOf = p => [24, 16, 8, 0].map((_, i) => { const b = Math.max(0, Math.min(8, p - i * 8)); return 256 - Math.pow(2, 8 - b); }).join('.');
const sameNet = (a, b, p) => { const n = s => s.split('.').reduce((x, y) => x * 256 + +y, 0); const m = p === 0 ? 0 : (0xFFFFFFFF << (32 - p)) >>> 0; return ((n(a) & m) >>> 0) === ((n(b) & m) >>> 0); };
const iface = (a, cmd) => {
  const S = PS.state.net; const k = a.InterfaceAlias !== undefined ? a.InterfaceAlias : (a.Name !== undefined ? a.Name : (a.InterfaceIndex === S.ifIndex ? S.Name : undefined));
  if (k === undefined) throw new PSError(`${cmd} : Falta el parámetro -InterfaceAlias o -InterfaceIndex.`, 'MissingParameter');
  if (lc(k) !== lc(S.Name)) throw new PSError(`${cmd} : No se encontraron objetos MSFT_NetAdapter con la propiedad 'InterfaceAlias' igual a '${k}'. Compruebe el valor de la propiedad e inténtelo de nuevo.`, 'CmdletizationQuery_NotFound');
  return S;
};
const ipObj = (n, i) => mk('NetIPAddress', { IPAddress: i.ip, InterfaceIndex: n.ifIndex, InterfaceAlias: n.Name, AddressFamily: 'IPv4', Type: 'Unicast', PrefixLength: i.prefix, PrefixOrigin: n.dhcp ? 'Dhcp' : 'Manual', SuffixOrigin: n.dhcp ? 'Dhcp' : 'Manual', AddressState: 'Preferred' });
D('Get-NetAdapter', 'NetAdapter', 'Obtiene los adaptadores de red.', {
  params: ['Name'], ex: ['Get-NetAdapter'], fn: async a => { const n = PS.state.net; if (a.Name && !PS.wildcard(a.Name).test(n.Name)) throw new PSError(`Get-NetAdapter : No se encontraron objetos MSFT_NetAdapter con la propiedad 'Name' igual a '${a.Name}'.`, 'CmdletizationQuery_NotFound'); return mk('NetAdapter', { Name: n.Name, Desc: n.Desc, ifIndex: n.ifIndex, Status: n.Status, MacAddress: n.Mac, LinkSpeed: n.Status === 'Up' ? n.Speed : '0 bps' }); }
});
D('Get-NetIPConfiguration', 'NetTCPIP', 'Obtiene la configuración de red IP.', {
  params: ['InterfaceAlias'], switches: ['Detailed'], ex: ['Get-NetIPConfiguration'], fn: async () => {
    const n = PS.state.net; if (n.Status !== 'Up') return [];
    return mk('NetIPConfiguration', { InterfaceAlias: n.Name, InterfaceIndex: n.ifIndex, InterfaceDescription: n.Desc, NetProfileName: n.profile, IPv4Address: n.ips.map(i => i.ip).join(', '), IPv4DefaultGateway: n.gw || '', DNSServer: n.dns.join(', ') });
  }
}, ['gip']);
D('Get-NetIPAddress', 'NetTCPIP', 'Obtiene información sobre la configuración de direcciones IP.', { params: ['InterfaceAlias', 'IPAddress'], fn: async a => PS.state.net.ips.filter(i => !a.IPAddress || i.ip === a.IPAddress).map(i => ipObj(PS.state.net, i)) });
D('New-NetIPAddress', 'NetTCPIP', 'Crea y configura una dirección IP.', {
  params: ['InterfaceAlias', 'InterfaceIndex', 'IPAddress', 'PrefixLength', 'DefaultGateway', 'AddressFamily'], required: ['IPAddress'], admin: true,
  ex: ['New-NetIPAddress -InterfaceAlias "Ethernet" -IPAddress 192.168.1.101 -PrefixLength 24 -DefaultGateway 192.168.1.1'],
  fn: async a => {
    const n = iface(a, 'New-NetIPAddress'); const ip = str(a.IPAddress); const pl = a.PrefixLength === undefined ? 24 : a.PrefixLength;
    if (!ipOk(ip)) throw new PSError(`New-NetIPAddress : '${ip}' no es una dirección IPv4 válida.`, 'ParameterBindingValidationException');
    if (!(pl >= 1 && pl <= 32)) throw new PSError('New-NetIPAddress : PrefixLength debe estar entre 1 y 32.', 'ParameterBindingValidationException');
    if (a.DefaultGateway !== undefined) {
      if (!ipOk(str(a.DefaultGateway))) throw new PSError(`New-NetIPAddress : '${a.DefaultGateway}' no es una puerta de enlace válida.`, 'ParameterBindingValidationException');
      if (!sameNet(ip, a.DefaultGateway, pl)) throw new PSError('New-NetIPAddress : La puerta de enlace predeterminada no está en la misma subred que la dirección IP.', 'InvalidArgument');
      if (!n.dhcp && n.gw) throw new PSError('New-NetIPAddress : Ya existe una puerta de enlace predeterminada en esta interfaz (Instance MSFT_NetRoute already exists). Use Remove-NetRoute antes.', 'AlreadyExists');
    }
    if (n.ips.some(i => i.ip === ip)) throw new PSError('New-NetIPAddress : Instance MSFT_NetIPAddress already exists (la dirección IP ya está configurada).', 'AlreadyExists');
    const i = { ip, prefix: pl };
    if (n.dhcp) { n.dhcp = false; n.ips = [i]; n.gw = ''; n.dns = []; } else n.ips.push(i);
    if (a.DefaultGateway !== undefined) n.gw = str(a.DefaultGateway);
    return ipObj(n, i);
  }
});
D('Set-NetIPAddress', 'NetTCPIP', 'Modifica la configuración de una dirección IP.', {
  params: ['InterfaceAlias', 'InterfaceIndex', 'IPAddress', 'PrefixLength'], admin: true, ex: ['Set-NetIPAddress -InterfaceAlias "Ethernet" -IPAddress 192.168.1.101'],
  fn: async a => {
    const n = iface(a, 'Set-NetIPAddress'); const ip = str(a.IPAddress);
    if (a.IPAddress !== undefined && !ipOk(ip)) throw new PSError(`Set-NetIPAddress : '${ip}' no es una dirección IPv4 válida.`, 'ParameterBindingValidationException');
    if (n.dhcp) throw new PSError('Set-NetIPAddress : La interfaz usa DHCP. Primero asigne una IP estática con New-NetIPAddress.', 'InvalidOperation');
    const cur = n.ips.find(i => i.ip === ip) || n.ips[0]; if (a.IPAddress !== undefined) cur.ip = ip; if (a.PrefixLength !== undefined) cur.prefix = a.PrefixLength; return [];
  }
});
D('Remove-NetIPAddress', 'NetTCPIP', 'Elimina una dirección IP.', {
  params: ['InterfaceAlias', 'IPAddress'], switches: ['Confirm'], admin: true, fn: async a => { const n = iface(a, 'Remove-NetIPAddress'); n.ips = n.ips.filter(i => i.ip !== a.IPAddress); n.gw = ''; return []; }
});
D('Set-NetIPInterface', 'NetTCPIP', 'Modifica las propiedades de una interfaz IP.', {
  params: ['InterfaceAlias', 'Dhcp'], admin: true, ex: ['Set-NetIPInterface -InterfaceAlias "Ethernet" -Dhcp Enabled'], fn: async a => {
    const n = iface(a, 'Set-NetIPInterface'); if (lc(a.Dhcp) === 'enabled') { n.dhcp = true; n.ips = [{ ip: '192.168.1.37', prefix: 24 }]; n.gw = '192.168.1.1'; n.dns = ['192.168.1.1']; } else if (lc(a.Dhcp) === 'disabled') n.dhcp = false; return [];
  }
});
D('Get-DnsClientServerAddress', 'DnsClient', 'Obtiene las direcciones de servidor DNS asociadas a la interfaz.', { params: ['InterfaceAlias'], fn: async a => { const n = PS.state.net; return mk('DnsClientServerAddress', { InterfaceAlias: n.Name, InterfaceIndex: n.ifIndex, AddressFamily: 'IPv4', ServerAddresses: '{' + n.dns.join(', ') + '}' }); } });
D('Set-DnsClientServerAddress', 'DnsClient', 'Establece las direcciones de servidor DNS asociadas a la interfaz.', {
  params: ['InterfaceAlias', 'InterfaceIndex', 'ServerAddresses'], switches: ['ResetServerAddresses'], admin: true, ex: ['Set-DnsClientServerAddress -InterfaceAlias "Ethernet" -ServerAddresses ("8.8.8.8","8.8.4.4")'],
  fn: async a => {
    const n = iface(a, 'Set-DnsClientServerAddress');
    if (a.ResetServerAddresses) { n.dns = n.dhcp ? ['192.168.1.1'] : []; return []; }
    need(a, 'ServerAddresses'); const l = toArr(a.ServerAddresses).map(str);
    l.forEach(x => { if (!ipOk(x)) throw new PSError(`Set-DnsClientServerAddress : '${x}' no es una dirección IP válida.`, 'ParameterBindingValidationException'); });
    n.dns = l; return [];
  }
});
D('Disable-NetAdapter', 'NetAdapter', 'Deshabilita un adaptador de red.', { params: ['Name'], switches: ['Confirm'], admin: true, fn: async a => { iface({ Name: a.Name }, 'Disable-NetAdapter').Status = 'Disabled'; return []; } });
D('Enable-NetAdapter', 'NetAdapter', 'Habilita un adaptador de red.', { params: ['Name'], switches: ['Confirm'], admin: true, fn: async a => { iface({ Name: a.Name }, 'Enable-NetAdapter').Status = 'Up'; return []; } });
const HOSTS = { localhost: '127.0.0.1', '127.0.0.1': '127.0.0.1', 'google.com': '142.250.200.46', 'www.google.com': '142.250.200.46', '8.8.8.8': '8.8.8.8', '8.8.4.4': '8.8.4.4', '1.1.1.1': '1.1.1.1', '192.168.1.1': '192.168.1.1', '192.168.1.10': '192.168.1.10', '192.168.1.2': '192.168.1.2', 'host-fisico': '192.168.1.10', 'profesor': '192.168.1.2' };
PS.reach = function (target) {
  const n = PS.state.net; const t = lc(target);
  if (t === 'localhost' || t === '127.0.0.1' || n.ips.some(i => i.ip === target) || t === lc(PS.state.hostname)) return { ip: '127.0.0.1', ms: 0 };
  if (n.Status !== 'Up') return null;
  const ip = HOSTS[t]; if (!ip) return null;
  const lan = n.ips.some(i => sameNet(i.ip, '192.168.1.0', 24));
  if (/^192\.168\.1\./.test(ip)) return lan ? { ip, ms: 1 } : null;
  if (!lan || !n.gw) return null;
  if (!ipOk(target) && !n.dns.length) return null;
  return { ip, ms: 14 };
};
D('Test-Connection', 'Microsoft.PowerShell.Management', 'Envía paquetes de solicitud de eco ICMP (pings) a uno o varios equipos.', {
  params: ['ComputerName', 'Count'], switches: ['Quiet'], required: ['ComputerName'], alias: { targetname: 'ComputerName' }, ex: ['Test-Connection -ComputerName 192.168.1.1 -Count 4'],
  fn: async a => {
    const out = [];
    for (const t of toArr(a.ComputerName).map(str)) {
      const r = PS.reach(t);
      if (!r) { if (a.Quiet) { out.push(false); continue; } throw new PSError(`Test-Connection : Error de prueba de conexión: no se pudo establecer la conexión con el destino '${t}' (tiempo de espera agotado o nombre no resuelto).`, 'TestConnectionException'); }
      if (a.Quiet) { out.push(true); continue; }
      for (let i = 0; i < (a.Count === undefined ? 4 : a.Count); i++) out.push(mk('PingReply', { Source: PS.state.hostname, Destination: t, IPV4Address: r.ip, Bytes: 32, Time: r.ms + (r.ms ? Math.floor(Math.random() * 3) : 0) }));
    }
    return out;
  }
});

/* ================= USUARIOS Y GRUPOS ================= */
const uObj = u => tag(mk('LocalUser', { Name: u.Name, Enabled: u.Enabled, Description: u.Description, FullName: u.FullName, PasswordNeverExpires: u.NeverExp, PasswordRequired: !u.NoPwd, AccountExpires: null, LastLogon: null, SID: 'S-1-5-21-1004336348-1177238915-682003330-' + (1000 + PS.state.users.indexOf(u)) }), 'LocalUser');
const findUser = (n, cmd) => { const u = PS.state.users.find(u => lc(u.Name) === lc(localName(n))); if (!u) throw new PSError(`${cmd} : No se encontró ningún usuario con el nombre '${localName(n)}'.`, 'UserNotFound'); return u; };
const findGroup = (n, cmd) => { const g = PS.state.groups.find(g => lc(g.Name) === lc(localName(n))); if (!g) throw new PSError(`${cmd} : No se encontró ningún grupo con el nombre '${localName(n)}'.`, 'GroupNotFound'); return g; };
PS.findUser = findUser;
const secure = (v, cmd) => { if (!v || v.__t !== 'SecureString') throw new PSError(`${cmd} : No se puede procesar la transformación del argumento en el parámetro 'Password'. No se puede convertir el valor "${str(v)}" de tipo "System.String" al tipo "System.Security.SecureString". Use Read-Host -AsSecureString o ConvertTo-SecureString.`, 'ParameterBindingArgumentTransformationException'); };
const validName = (n, cmd, what) => { if (!n || n.length > 20 || /["\/\\\[\]:;|=,+*?<>@]/.test(n)) throw new PSError(`${cmd} : El nombre de ${what} '${n}' no es válido (máx. 20 caracteres, sin ${'" / \\ [ ] : ; | = , + * ? < > @'}).`, 'InvalidName'); };
D('Get-LocalUser', 'Microsoft.PowerShell.LocalAccounts', 'Obtiene las cuentas de usuario locales.', {
  params: ['Name'], ex: ['Get-LocalUser', 'Get-LocalUser -Name jgarcia'], fn: async a => {
    if (a.Name === undefined) return PS.state.users.map(uObj);
    return toArr(a.Name).flatMap(n => { const m = PS.state.users.filter(u => PS.wildcard(str(n)).test(u.Name)); if (!m.length) throw new PSError(`Get-LocalUser : No se encontró ningún usuario con el nombre '${n}'.`, 'UserNotFound'); return m.map(uObj); });
  }
});
D('New-LocalUser', 'Microsoft.PowerShell.LocalAccounts', 'Crea una cuenta de usuario local.', {
  params: ['Name', 'Password', 'FullName', 'Description'], switches: ['NoPassword', 'AccountNeverExpires', 'PasswordNeverExpires', 'UserMayNotChangePassword', 'Disabled'], required: ['Name'], admin: true,
  ex: ['$clave = Read-Host -AsSecureString "Contraseña"\nNew-LocalUser -Name jgarcia -FullName "Juan García" -Password $clave -Description "Compras"'],
  fn: async a => {
    const n = str(a.Name); validName(n, 'New-LocalUser', 'usuario');
    if (PS.state.users.some(u => lc(u.Name) === lc(n)) || PS.state.groups.some(g => lc(g.Name) === lc(n))) throw new PSError('New-LocalUser : La cuenta de usuario especificada ya existe.', 'UserExists');
    if (a.Password === undefined && !a.NoPassword) throw new PSError('New-LocalUser : Debe indicar -Password (SecureString) o -NoPassword.', 'ParameterBindingException');
    if (a.Password !== undefined) { secure(a.Password, 'New-LocalUser'); PS.checkPassword(a.Password, n, 'New-LocalUser'); }
    const u = { Name: n, FullName: a.FullName ? str(a.FullName) : '', Description: a.Description ? str(a.Description) : '', Enabled: !a.Disabled, NeverExp: !!a.PasswordNeverExpires, NoPwd: !!a.NoPassword };
    PS.state.users.push(u); PS.state.groups.find(g => g.Name === 'Usuarios').Members.push(n);
    return uObj(u);
  }
});
D('Set-LocalUser', 'Microsoft.PowerShell.LocalAccounts', 'Modifica una cuenta de usuario local.', {
  params: ['Name', 'Password', 'FullName', 'Description', 'PasswordNeverExpires', 'AccountNeverExpires'], required: ['Name'], admin: true, ex: ['Set-LocalUser -Name "jgarcia" -PasswordNeverExpires $false'],
  fn: async a => {
    const u = findUser(nameOf(a.Name), 'Set-LocalUser');
    if (a.Password !== undefined) { secure(a.Password, 'Set-LocalUser'); PS.checkPassword(a.Password, u.Name, 'Set-LocalUser'); }
    if (a.FullName !== undefined) u.FullName = str(a.FullName); if (a.Description !== undefined) u.Description = str(a.Description);
    if (a.PasswordNeverExpires !== undefined) u.NeverExp = a.PasswordNeverExpires === true || lc(a.PasswordNeverExpires) === 'true'; return [];
  }
});
D('Remove-LocalUser', 'Microsoft.PowerShell.LocalAccounts', 'Elimina una cuenta de usuario local.', {
  params: ['Name'], required: ['Name'], admin: true, fn: async (a, inp) => {
    for (const n of [].concat(toArr(a.Name))) {
      const u = findUser(nameOf(n), 'Remove-LocalUser');
      if (['Administrador', 'Invitado', 'DefaultAccount', 'WDAGUtilityAccount'].includes(u.Name)) throw new PSError(`Remove-LocalUser : No se puede quitar la cuenta integrada '${u.Name}'.`, 'InvalidOperation');
      PS.state.users = PS.state.users.filter(x => x !== u); PS.state.groups.forEach(g => { g.Members = g.Members.filter(m => lc(m) !== lc(u.Name)); });
    }
    return [];
  }
});
const setEn = (v, verb) => async (a, inp) => { for (const n of PS.namesFrom(a, inp)) findUser(n, verb).Enabled = v; return []; };
D('Enable-LocalUser', 'Microsoft.PowerShell.LocalAccounts', 'Habilita una cuenta de usuario local.', { params: ['Name'], admin: true, fn: setEn(true, 'Enable-LocalUser') });
D('Disable-LocalUser', 'Microsoft.PowerShell.LocalAccounts', 'Deshabilita una cuenta de usuario local.', { params: ['Name'], admin: true, fn: setEn(false, 'Disable-LocalUser') });
D('Rename-LocalUser', 'Microsoft.PowerShell.LocalAccounts', 'Cambia el nombre de una cuenta de usuario local.', {
  params: ['Name', 'NewName'], required: ['Name', 'NewName'], admin: true, fn: async a => { const u = findUser(nameOf(a.Name), 'Rename-LocalUser'); PS.state.groups.forEach(g => { g.Members = g.Members.map(m => lc(m) === lc(u.Name) ? str(a.NewName) : m); }); u.Name = str(a.NewName); return []; }
});
const gObj = g => tag(mk('LocalGroup', { Name: g.Name, Description: g.Description }), 'LocalGroup');
D('Get-LocalGroup', 'Microsoft.PowerShell.LocalAccounts', 'Obtiene los grupos locales.', {
  params: ['Name'], fn: async a => a.Name === undefined ? PS.state.groups.map(gObj) : toArr(a.Name).flatMap(n => { const m = PS.state.groups.filter(g => PS.wildcard(str(n)).test(g.Name)); if (!m.length) throw new PSError(`Get-LocalGroup : No se encontró ningún grupo con el nombre '${n}'.`, 'GroupNotFound'); return m.map(gObj); })
});
D('New-LocalGroup', 'Microsoft.PowerShell.LocalAccounts', 'Crea un grupo local.', {
  params: ['Name', 'Description'], required: ['Name'], admin: true, ex: ['New-LocalGroup -Name "Compras" -Description "Departamento de Compras de TechPyme"'],
  fn: async a => {
    const n = str(a.Name); validName(n, 'New-LocalGroup', 'grupo');
    if (PS.state.groups.some(g => lc(g.Name) === lc(n)) || PS.state.users.some(u => lc(u.Name) === lc(n))) throw new PSError('New-LocalGroup : El grupo especificado ya existe.', 'GroupExists');
    const g = { Name: n, Description: a.Description ? str(a.Description) : '', Members: [] }; PS.state.groups.push(g); return gObj(g);
  }
});
D('Remove-LocalGroup', 'Microsoft.PowerShell.LocalAccounts', 'Elimina un grupo local.', { params: ['Name'], required: ['Name'], admin: true, fn: async a => { const g = findGroup(nameOf(a.Name), 'Remove-LocalGroup'); if (['Administradores', 'Usuarios', 'Invitados'].includes(g.Name)) throw new PSError(`Remove-LocalGroup : No se puede quitar el grupo integrado '${g.Name}'.`); PS.state.groups = PS.state.groups.filter(x => x !== g); return []; } });
D('Add-LocalGroupMember', 'Microsoft.PowerShell.LocalAccounts', 'Agrega miembros a un grupo local.', {
  params: ['Group', 'Member'], required: ['Group', 'Member'], admin: true, ex: ['Add-LocalGroupMember -Group "Compras" -Member "jgarcia"'],
  fn: async a => {
    const g = findGroup(nameOf(a.Group), 'Add-LocalGroupMember');
    for (const m of toArr(a.Member)) {
      const mn = nameOf(m); const u = PS.state.users.find(u => lc(u.Name) === lc(localName(mn))) || PS.state.groups.find(x => lc(x.Name) === lc(localName(mn)));
      if (!u) throw new PSError(`Add-LocalGroupMember : No se encontró el principal '${mn}'.`, 'PrincipalNotFound');
      if (g.Members.some(x => lc(x) === lc(u.Name))) throw new PSError(`Add-LocalGroupMember : ${u.Name} ya es miembro del grupo ${g.Name}.`, 'MemberExists');
      g.Members.push(u.Name);
    }
    return [];
  }
});
D('Remove-LocalGroupMember', 'Microsoft.PowerShell.LocalAccounts', 'Quita miembros de un grupo local.', {
  params: ['Group', 'Member'], required: ['Group', 'Member'], admin: true, fn: async a => {
    const g = findGroup(nameOf(a.Group), 'Remove-LocalGroupMember');
    for (const m of toArr(a.Member)) { const mn = localName(nameOf(m)); if (!g.Members.some(x => lc(x) === lc(mn))) throw new PSError(`Remove-LocalGroupMember : ${mn} no es miembro del grupo ${g.Name}.`, 'MemberNotFound'); g.Members = g.Members.filter(x => lc(x) !== lc(mn)); }
    return [];
  }
});
D('Get-LocalGroupMember', 'Microsoft.PowerShell.LocalAccounts', 'Obtiene los miembros de un grupo local.', {
  params: ['Group', 'Member'], required: ['Group'], ex: ['Get-LocalGroupMember -Group "Compras"'], fn: async a => {
    const g = findGroup(nameOf(a.Group), 'Get-LocalGroupMember');
    return g.Members.map(m => mk('LocalPrincipal', { ObjectClass: PS.state.groups.some(x => x.Name === m) ? 'Grupo' : 'Usuario', Name: `${PS.state.hostname}\\${m}`, PrincipalSource: 'Local' }));
  }
});

/* ================= DISCOS ================= */
const diskObj = d => tag(mk('Disk', { Number: d.Number, FriendlyName: d.FriendlyName, SerialNumber: d.Serial, HealthStatus: d.Health, OperationalStatus: d.Op, Size: d.Size, PartitionStyle: d.Style, MediaType: 'Unspecified' }), 'Disk');
const partObj = (d, p) => tag(mk('Partition', { DiskNumber: d.Number, PartitionNumber: p.n, DriveLetter: p.letter, Offset: p.off, Size: p.size, Type: p.type }), 'Partition');
const volObj = v => tag(mk('Volume', { DriveLetter: v.L, FriendlyName: v.Label, FileSystemType: v.Fs, DriveType: v.Type, HealthStatus: v.Health, OperationalStatus: 'OK', SizeRemaining: v.Free, Size: v.Size }), 'Volume');
const findDisk = (n, cmd) => { const d = PS.state.disks.find(d => d.Number === n); if (!d) throw new PSError(`${cmd} : No hay objetos MSFT_Disk con la propiedad 'Number' igual a '${n}'. Compruebe el valor e inténtelo de nuevo.`, 'CmdletizationQuery_NotFound'); return d; };
const letter = l => str(l).replace(/[:\\]/g, '').toUpperCase();
D('Get-Disk', 'Storage', 'Obtiene uno o más discos visibles para el sistema operativo.', { params: ['Number'], ex: ['Get-Disk'], fn: async a => a.Number === undefined ? PS.state.disks.map(diskObj) : diskObj(findDisk(a.Number, 'Get-Disk')) });
D('Get-Partition', 'Storage', 'Devuelve una lista de todos los objetos de partición visibles en todos los discos.', {
  params: ['DiskNumber', 'DriveLetter', 'PartitionNumber'], ex: ['Get-Partition', 'Get-Partition -DiskNumber 0'], fn: async a => {
    const out = []; PS.state.disks.forEach(d => { if (a.DiskNumber !== undefined && d.Number !== a.DiskNumber) return; d.parts.forEach(p => { if (a.DriveLetter && letter(a.DriveLetter) !== p.letter) return; if (a.PartitionNumber !== undefined && p.n !== a.PartitionNumber) return; out.push(partObj(d, p)); }); });
    if (a.DriveLetter && !out.length) throw new PSError(`Get-Partition : No hay objetos MSFT_Partition con la propiedad 'DriveLetter' igual a '${letter(a.DriveLetter)}'.`, 'CmdletizationQuery_NotFound'); return out;
  }
});
D('Get-Volume', 'Storage', 'Obtiene los objetos de volumen del sistema.', {
  params: ['DriveLetter', 'FileSystemLabel'], ex: ['Get-Volume', 'Get-Volume -DriveLetter C'], fn: async a => {
    const l = PS.state.vols.filter(v => (!a.DriveLetter || toArr(a.DriveLetter).map(letter).includes(v.L)) && (!a.FileSystemLabel || PS.wildcard(a.FileSystemLabel).test(v.Label)));
    if (a.DriveLetter && !l.length) throw new PSError(`Get-Volume : No hay objetos MSFT_Volume con la propiedad 'DriveLetter' igual a '${letter(a.DriveLetter)}'.`, 'CmdletizationQuery_NotFound'); return l.map(volObj);
  }
});
D('New-Partition', 'Storage', 'Crea una nueva partición en un disco existente.', {
  params: ['DiskNumber', 'Size', 'DriveLetter'], switches: ['UseMaximumSize', 'AssignDriveLetter'], required: ['DiskNumber'], admin: true,
  ex: ['New-Partition -DiskNumber 1 -UseMaximumSize -DriveLetter E', 'New-Partition -DiskNumber 1 -Size 5GB -AssignDriveLetter'],
  fn: async a => {
    const d = findDisk(a.DiskNumber, 'New-Partition'); const end = d.parts.reduce((m, p) => Math.max(m, p.off + p.size), 1 * 1024 * 1024); const free = d.Size - end - 8 * 1024 * 1024;
    if (!a.UseMaximumSize && a.Size === undefined) throw new PSError('New-Partition : Debe indicar -Size o -UseMaximumSize.', 'ParameterBindingException');
    const size = a.UseMaximumSize ? free : a.Size;
    if (size > free || size <= 0) throw new PSError('New-Partition : No hay suficiente espacio disponible en el disco para crear la partición solicitada.', 'NotEnoughSpace');
    let L = '';
    if (a.DriveLetter) { L = letter(a.DriveLetter); if (PS.state.vols.some(v => v.L === L)) throw new PSError(`New-Partition : La letra de unidad '${L}' ya está en uso.`, 'DriveLetterInUse'); }
    else if (a.AssignDriveLetter || a.UseMaximumSize) { L = 'EFGHIJKLMNOPQRSTUVWXYZ'.split('').find(c => !PS.state.vols.some(v => v.L === c)); }
    const p = { n: d.parts.length + 1, letter: L, off: end, size, type: 'Basic' }; d.parts.push(p);
    if (L) PS.state.vols.push({ L, Label: '', Fs: 'Unknown', Type: 'Fixed', Size: size, Free: size, Health: 'Healthy', raw: true });
    return partObj(d, p);
  }
});
D('Format-Volume', 'Storage', 'Da formato a uno o más volúmenes existentes.', {
  params: ['DriveLetter', 'FileSystem', 'NewFileSystemLabel', 'Partition'], switches: ['Full', 'Force', 'Confirm'], admin: true, fromInput: 'DriveLetter',
  ex: ['Format-Volume -DriveLetter E -FileSystem NTFS -NewFileSystemLabel "Datos"'],
  fn: async (a, inp) => {
    let L = a.DriveLetter !== undefined ? letter(a.DriveLetter) : (inp && inp[0] ? str(inp[0].DriveLetter) : ''); if (!L) throw new PSError('Format-Volume : Debe indicar -DriveLetter.', 'MissingParameter');
    const v = PS.state.vols.find(x => x.L === L); if (!v) throw new PSError(`Format-Volume : No hay objetos MSFT_Volume con la propiedad 'DriveLetter' igual a '${L}'.`, 'CmdletizationQuery_NotFound');
    if (L === 'C') throw new PSError('Format-Volume : No se puede formatear el volumen del sistema porque está en uso.', 'VolumeInUse');
    if (v.Type === 'CD-ROM') throw new PSError('Format-Volume : El medio es de solo lectura y no se puede formatear.', 'NotSupported');
    const fs = a.FileSystem ? ['NTFS', 'FAT32', 'exFAT', 'ReFS', 'FAT'].find(f => lc(f) === lc(a.FileSystem)) : 'NTFS';
    if (!fs) throw new PSError(`Format-Volume : No se puede convertir "${a.FileSystem}" al tipo FileSystem. Valores válidos: NTFS, FAT32, exFAT, ReFS.`, 'ParameterBindingException');
    if (a.Confirm !== false && !a.Force) { PS.print(`\nConfirmar\nSe perderán todos los datos de la unidad ${L}:. ¿Desea continuar?`); if (!await PS.confirm('')) return []; }
    v.Fs = fs; v.Label = a.NewFileSystemLabel ? str(a.NewFileSystemLabel) : ''; v.Size = Math.round(v.Size * 0.995); v.Free = Math.round(v.Size * 0.99); delete v.raw;
    PS.state.fs[lc(L + ':')] = PS.dir(L + ':'); return volObj(v);
  }
});
D('Remove-Partition', 'Storage', 'Elimina una partición.', {
  params: ['DiskNumber', 'PartitionNumber', 'DriveLetter'], switches: ['Confirm'], admin: true, fn: async a => {
    let L = a.DriveLetter ? letter(a.DriveLetter) : null; const d = a.DiskNumber !== undefined ? findDisk(a.DiskNumber, 'Remove-Partition') : PS.state.disks.find(d => d.parts.some(p => p.letter === L));
    const p = d && d.parts.find(p => (L ? p.letter === L : p.n === a.PartitionNumber)); if (!p) throw new PSError('Remove-Partition : No se encontró la partición.', 'CmdletizationQuery_NotFound');
    if (p.letter === 'C') throw new PSError('Remove-Partition : No se puede eliminar la partición del sistema.', 'AccessDenied');
    d.parts = d.parts.filter(x => x !== p); PS.state.vols = PS.state.vols.filter(v => v.L !== p.letter); delete PS.state.fs[lc(p.letter + ':')]; return [];
  }
});
D('Optimize-Volume', 'Storage', 'Optimiza un volumen.', {
  params: ['DriveLetter'], switches: ['Defrag', 'ReTrim', 'Analyze', 'Verbose'], required: ['DriveLetter'], admin: true, ex: ['Optimize-Volume -DriveLetter C -Defrag -Verbose', 'Optimize-Volume -DriveLetter C -ReTrim -Verbose'],
  fn: async a => {
    const L = letter(a.DriveLetter); const v = PS.state.vols.find(x => x.L === L); if (!v) throw new PSError(`Optimize-Volume : No hay objetos MSFT_Volume con la propiedad 'DriveLetter' igual a '${L}'.`, 'CmdletizationQuery_NotFound');
    if (v.Type === 'CD-ROM' || v.raw) throw new PSError('Optimize-Volume : El volumen no admite esta operación.', 'NotSupported');
    const op = a.ReTrim ? 'ReTrim' : a.Analyze ? 'Analyze' : 'Defrag';
    if (a.Verbose) { const m = { Defrag: 'desfragmentación', ReTrim: 'optimización de almacenamiento (TRIM)', Analyze: 'análisis' }[op]; PS.print(`DETALLADO: Invocando ${m} en ${v.Label || 'Disco local'} (${L}:)...`, 'c-yellow'); PS.print(`DETALLADO: Finalizado: la operación se completó correctamente.`, 'c-yellow'); }
    return [];
  }
});
})();
