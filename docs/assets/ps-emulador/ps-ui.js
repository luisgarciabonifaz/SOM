'use strict';
/* Interfaz del terminal: entrada, historial, autocompletado y panel de comandos. */
(function () {
  const $ = id => document.getElementById(id);
  const out = $('out'), inp = $('in'), term = $('term'), promptEl = $('prompt');
  PS.history = [];
  let hIdx = 0, cont = '', pending = null, busy = false;

  function print(text, cls) {
    String(text).split('\n').forEach(l => { const d = document.createElement('div'); d.className = 'line' + (cls ? ' ' + cls : ''); d.textContent = l; out.appendChild(d); });
    term.scrollTop = term.scrollHeight;
  }
  PS.print = print;
  PS.clear = () => { out.innerHTML = ''; };
  PS.readHost = (msg, secure) => new Promise(res => {
    pending = { res, secure, msg }; promptEl.textContent = msg; inp.type = secure ? 'password' : 'text'; inp.value = ''; inp.focus();
  });
  const setPrompt = () => { promptEl.textContent = cont ? '>> ' : 'PS ' + PS.state.cwd + '> '; };

  function reportError(e, line) {
    if (e instanceof PS.PSError) {
      print(e.message, 'err');
      print('En línea: 1 Carácter: 1', 'err'); print('+ ' + line.trim().slice(0, 100), 'err'); print('+ ' + '~'.repeat(Math.min(Math.max(line.trim().length, 1), 100)), 'err');
      print('    + CategoryInfo          : NotSpecified: (:) [], ' + e.id, 'err'); print('    + FullyQualifiedErrorId : ' + e.id, 'err');
    } else { print('Error interno del emulador: ' + e.message, 'err'); console.error(e); }
    print('');
  }

  async function run(line) {
    busy = true;
    try {
      await PS.runStatements(line, async items => { const t = PS.format(items); if (t !== '') print(t, /^\s*$/.test(t) ? '' : (t.includes('\n') && /(^|\n)-{3,}/.test(t) ? 'tbl' : '')); });
    } catch (e) { reportError(e, line); }
    busy = false; setPrompt();
  }

  inp.addEventListener('keydown', async e => {
    if (e.key === 'Enter') {
      e.preventDefault(); const v = inp.value;
      if (pending) { const p = pending; pending = null; print(p.msg + (p.secure ? '********' : v)); inp.type = 'text'; inp.value = ''; setPrompt(); p.res(v); return; }
      if (busy) return;
      print((cont ? '>> ' : promptEl.textContent) + v, 'cmd'); inp.value = '';
      const full = cont ? (cont.endsWith('`') ? cont.slice(0, -1) + ' ' + v : cont + '\n' + v) : v;
      const inc = PS.isIncomplete(full);
      if (inc) { cont = full; setPrompt(); return; }
      cont = ''; if (full.trim()) { PS.history.push(full); hIdx = PS.history.length; await run(full); } else setPrompt();
      return;
    }
    if (pending) return;
    if (e.key === 'ArrowUp') { e.preventDefault(); if (hIdx > 0) inp.value = PS.history[--hIdx]; }
    else if (e.key === 'ArrowDown') { e.preventDefault(); hIdx = Math.min(hIdx + 1, PS.history.length); inp.value = PS.history[hIdx] || ''; }
    else if (e.key === 'Tab') { e.preventDefault(); complete(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'l') { e.preventDefault(); PS.clear(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'c' && inp.selectionStart === inp.selectionEnd) { e.preventDefault(); print(promptEl.textContent + inp.value + '^C', 'cmd'); inp.value = ''; cont = ''; setPrompt(); }
  });
  term.addEventListener('click', () => { if (!getSelection().toString()) inp.focus(); });

  /* ---- Tab: cmdlets, parámetros y rutas ---- */
  let tabState = null;
  function complete() {
    const v = inp.value, caret = inp.selectionStart; const head = v.slice(0, caret), tail = v.slice(caret);
    const m = /(\S*)$/.exec(head); const word = m[1], start = head.length - word.length; const before = head.slice(0, start);
    const first = !/\S/.test(before.replace(/^.*\|/, ''));
    let cands = [];
    if (word.startsWith('-')) {
      const cn = (/(?:^|[|;]\s*)([\w-]+)[^|;]*$/.exec(before) || [])[1]; const d = cn && PS.cmds[PS.lc(PS.aliases[PS.lc(cn)] || cn)];
      if (d) cands = d.params.concat(d.switches).map(x => '-' + x);
    } else if (first && !/[\\/]/.test(word)) {
      cands = Object.values(PS.cmds).map(d => d.name).concat(Object.keys(PS.externals));
    } else {
      const abs = PS.absPath(word || '.'); const dirAbs = /[\\/]$/.test(word) || !word ? abs : PS.parentOf(abs); const n = PS.getNode(dirAbs); const pre = /[\\/]$/.test(word) || !word ? word : word.slice(0, Math.max(word.lastIndexOf('\\'), word.lastIndexOf('/')) + 1);
      if (n && n.kids) cands = Object.values(n.kids).map(k => pre + k.name + (k.type === 'dir' ? '\\' : ''));
    }
    const base = word.startsWith('-') ? word : word;
    const matches = cands.filter(c => PS.lc(c).startsWith(PS.lc(base))).sort();
    if (!matches.length) return;
    let pick;
    if (tabState && tabState.word === base && tabState.matches.length === matches.length) { tabState.i = (tabState.i + 1) % matches.length; pick = matches[tabState.i]; }
    else { tabState = { word: base, matches, i: 0 }; pick = matches[0]; }
    const q = /\s/.test(pick) ? '"' + pick + '"' : pick;
    inp.value = before + q + tail; const pos = (before + q).length; inp.setSelectionRange(pos, pos);
  }

  /* ---- panel lateral ---- */
  const SECTIONS = {
    UT4: [
      ['Comprobar la instalación', [
        ['Get-ComputerInfo', 'Edición, versión y compilación de Windows'], ['Get-ComputerInfo -Property "Os*"', 'Solo las propiedades que empiezan por Os'], ['systeminfo', 'Resumen clásico del sistema'], ['Get-HotFix', 'Actualizaciones instaladas'], ['winver', 'Acerca de Windows (simulado)']]],
      ['Drivers y dispositivos', [
        ['Get-PnpDevice', 'Todos los dispositivos'], ['Get-PnpDevice -Status Unknown', 'Dispositivos sin driver'], ['Get-PnpDevice -Class Net', 'Adaptadores de red'], ['devmgmt.msc', 'Administrador de dispositivos (simulado)']]],
      ['Discos y particiones', [
        ['Get-Disk', 'Discos de la VM'], ['Get-Partition', 'Particiones (sistema, reservada, C:, recuperación)'], ['Get-Volume', 'Volúmenes y espacio libre'], ['Get-Process | Sort-Object WS -Descending | Select-Object -First 5', 'Los 5 procesos que más memoria usan']]]
    ],
    UT5: [
      ['Introducción a PowerShell', [
        ['Get-Help Get-Process -Examples', 'Ayuda con ejemplos'], ['Get-Command -Noun Service', 'Cmdlets sobre servicios'], ['Get-Command -Verb Get', 'Todos los Get-*'], ['Get-Process | Get-Member', 'Propiedades de un objeto'], ['Get-Alias', 'Alias disponibles'],
        ['Get-Process | Sort-Object CPU -Descending | Select-Object -First 10', 'Pipeline: top 10 por CPU'], ['Get-Process | Sort-Object WS -Descending | Select-Object -First 5', 'Top 5 por memoria'], ['Get-ExecutionPolicy -List', 'Políticas de ejecución'], ['Set-ExecutionPolicy RemoteSigned -Scope CurrentUser', 'Cambia la política'],
        ['Get-Date', 'Fecha y hora'], ['Get-Service', 'Servicios'], ['Start-Process notepad; Get-Process notepad; Stop-Process -Name notepad -Force', 'Abrir y cerrar un proceso']]],
      ['Región e idioma', [
        ['Get-Culture', 'Formato regional actual'], ['Set-Culture es-ES', 'Formatos de España'], ['Set-WinSystemLocale es-ES', 'Configuración regional del sistema'], ['Set-WinUserLanguageList es-ES -Force', 'Idioma del usuario'], ['Set-WinHomeLocation -GeoId 217', 'Ubicación: España'],
        ['Get-TimeZone -ListAvailable', 'Zonas horarias'], ['Set-TimeZone -Id "Romance Standard Time"', 'Hora de Madrid']]],
      ['Red', [
        ['Get-NetIPConfiguration', 'Resumen IP, puerta de enlace y DNS'], ['Get-NetAdapter', 'Adaptadores'], ['New-NetIPAddress -InterfaceAlias "Ethernet" -IPAddress 192.168.1.101 -PrefixLength 24 -DefaultGateway 192.168.1.1', 'IP estática'],
        ['Set-DnsClientServerAddress -InterfaceAlias "Ethernet" -ServerAddresses ("8.8.8.8","8.8.4.4")', 'DNS'], ['Test-Connection -ComputerName 192.168.1.1 -Count 4', 'Equivalente a ping'], ['Test-Connection 8.8.8.8 -Count 2', 'Salida a Internet'],
        ['Rename-Computer -NewName "PC-TECHPYME-WIN" -Restart', 'Cambiar el nombre del equipo'], ['Add-Computer -WorkgroupName "TECHPYME"', 'Grupo de trabajo'], ['ipconfig /all', 'Clásico de cmd'], ['Set-NetIPInterface -InterfaceAlias "Ethernet" -Dhcp Enabled', 'Volver a DHCP']]],
      ['Registro y mantenimiento', [
        ['Get-ItemProperty -Path "HKCU:\\Control Panel\\Desktop"', 'Lee una clave del registro'], ['Get-ItemProperty -Path "HKCU:\\Control Panel\\Desktop" -Name Wallpaper', 'Solo un valor'], ['Set-ItemProperty -Path "HKCU:\\Control Panel\\Desktop" -Name Wallpaper -Value "C:\\ruta\\imagen.jpg"', 'Modifica un valor'],
        ['Get-ChildItem "HKCU:\\Control Panel"', 'Subclaves'], ['Optimize-Volume -DriveLetter C -Defrag -Verbose', 'Desfragmenta (HDD)'], ['Optimize-Volume -DriveLetter C -ReTrim -Verbose', 'TRIM (SSD)'], ['gpedit.msc', 'Directivas locales (simulado)']]]
    ],
    UT6: [
      ['Usuarios y grupos', [
        ['$clave = Read-Host -AsSecureString "Introduce la contraseña"', 'Pide la contraseña sin mostrarla'], ['New-LocalUser -Name "jgarcia" -FullName "Juan García" -Password $clave -Description "Departamento de Compras"', 'Crea el usuario'],
        ['New-LocalGroup -Name "Compras" -Description "Departamento de Compras de TechPyme"', 'Crea el grupo'], ['Add-LocalGroupMember -Group "Compras" -Member "jgarcia"', 'Añade al grupo'], ['Get-LocalGroupMember -Group "Compras"', 'Miembros del grupo'],
        ['Get-LocalUser', 'Usuarios'], ['Get-LocalGroup', 'Grupos'], ['Set-LocalUser -Name "jgarcia" -PasswordNeverExpires $false', 'Caducidad de contraseña'], ['Disable-LocalUser -Name "jgarcia"', 'Desactivar cuenta'], ['Enable-LocalUser -Name "jgarcia"', 'Activar cuenta'],
        ['Remove-LocalGroupMember -Group "Compras" -Member "jgarcia"', 'Quitar del grupo'], ['Remove-LocalUser -Name "jgarcia"', 'Eliminar usuario']]],
      ['Carpetas y permisos NTFS', [
        ['New-Item -Path C:\\Departamentos\\Compras -ItemType Directory', 'Crea la carpeta (y Departamentos)'], ['mkdir C:\\Departamentos\\Ventas, C:\\Departamentos\\Direccion', 'Varias carpetas'], ['Get-ChildItem C:\\Departamentos', 'Contenido'], ['Get-Acl -Path "C:\\Departamentos\\Compras"', 'Permisos de la carpeta'],
        ['$regla = New-Object System.Security.AccessControl.FileSystemAccessRule("TECHPYME\\Compras", "Modify", "ContainerInherit,ObjectInherit", "None", "Allow")', 'Regla: Modificar para Compras'],
        ['$acl = Get-Acl -Path "C:\\Departamentos\\Compras"; $acl.SetAccessRule($regla); Set-Acl -Path "C:\\Departamentos\\Compras" -AclObject $acl', 'Aplica la regla'],
        ['$acl = Get-Acl C:\\Departamentos\\Direccion; $acl.SetAccessRuleProtection($true,$false); Set-Acl C:\\Departamentos\\Direccion $acl', 'Deshabilita la herencia (quitando lo heredado)'],
        ['$deny = New-Object System.Security.AccessControl.FileSystemAccessRule("TECHPYME\\Compras","Modify","ContainerInherit,ObjectInherit","None","Deny"); $acl = Get-Acl C:\\Departamentos\\Direccion; $acl.SetAccessRule($deny); Set-Acl C:\\Departamentos\\Direccion $acl', 'Denegar explícito a Compras'],
        ['(Get-Acl C:\\Departamentos\\Compras).Access', 'Lista de reglas (IsInherited…)'], ['Get-EffectiveAccess -Path C:\\Departamentos\\Direccion -User jgarcia', 'Permisos efectivos (extra del emulador)'],
        ['icacls "C:\\Departamentos\\Compras" /grant "TECHPYME\\Compras:(M)"', 'Forma clásica'], ['icacls C:\\Departamentos\\Compras', 'Ver permisos con icacls'], ['takeown /f C:\\Departamentos\\Compras', 'Tomar posesión']]],
      ['Recursos compartidos', [
        ['New-SmbShare -Name "Compras" -Path "C:\\Departamentos\\Compras" -FullAccess "TECHPYME\\Compras"', 'Comparte la carpeta'], ['Get-SmbShare', 'Lista de recursos'], ['Grant-SmbShareAccess -Name "Compras" -AccountName "TECHPYME\\Ventas" -AccessRight Read -Force', 'Permiso de recurso'],
        ['Get-SmbShareAccess -Name "Compras"', 'Permisos del recurso'], ['Remove-SmbShare -Name "Compras" -Force', 'Deja de compartir'], ['net share', 'Clásico']]],
      ['Discos', [
        ['Get-Disk', 'Discos'], ['Get-Partition -DiskNumber 1', 'Particiones del disco 1 (vacío)'], ['New-Partition -DiskNumber 1 -UseMaximumSize -DriveLetter E', 'Crea una partición en el disco 1'],
        ['Format-Volume -DriveLetter E -FileSystem NTFS -NewFileSystemLabel "Datos"', 'Formatea E:'], ['Get-Volume', 'Volúmenes']]],
      ['Tareas, rendimiento y servicios', [
        ['$accion = New-ScheduledTaskAction -Execute "notepad.exe"', '1. Acción'], ['$disparador = New-ScheduledTaskTrigger -Daily -At 9am', '2. Disparador'], ['Register-ScheduledTask -TaskName "AvisoDiario" -Action $accion -Trigger $disparador', '3. Registrar'],
        ['Get-ScheduledTask -TaskName "AvisoDiario"', 'Consultar'], ['Start-ScheduledTask -TaskName "AvisoDiario"', 'Ejecutar ahora'], ['Unregister-ScheduledTask -TaskName "AvisoDiario" -Confirm:$false', 'Borrar'],
        ['Get-Process | Sort-Object CPU -Descending | Select-Object -First 5', 'Top 5 por CPU'], ['Get-Counter \'\\Processor(_Total)\\% Processor Time\'', 'Contador de rendimiento'],
        ['Get-Service | Where-Object {$_.Status -eq "Running"}', 'Servicios en ejecución'], ['Stop-Service -Name "Spooler"', 'Detener'], ['Start-Service -Name "Spooler"', 'Iniciar'], ['Set-Service -Name Spooler -StartupType Manual', 'Tipo de inicio']]],
      ['Copias de seguridad', [
        ['Checkpoint-Computer -Description "Antes de instalar Samba client" -RestorePointType "MODIFY_SETTINGS"', 'Punto de restauración'], ['Get-ComputerRestorePoint', 'Puntos existentes']]]
    ]
  };
  let tab = 'UT5';
  function renderPanel() {
    const tabs = $('tabs'); tabs.innerHTML = '';
    Object.keys(SECTIONS).forEach(k => { const b = document.createElement('button'); b.type = 'button'; b.role = 'tab'; b.textContent = k; b.setAttribute('aria-selected', k === tab); b.onclick = () => { tab = k; renderPanel(); }; tabs.appendChild(b); });
    const p = $('panel'); p.innerHTML = '';
    SECTIONS[tab].forEach(([title, items]) => {
      const h = document.createElement('h3'); h.textContent = title; p.appendChild(h);
      const c = document.createElement('div'); c.className = 'chips';
      items.forEach(([cmd, desc]) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = cmd;
        const s = document.createElement('small'); s.textContent = desc; b.appendChild(s);
        b.onclick = () => { inp.value = cmd; inp.focus(); }; c.appendChild(b);
      }); p.appendChild(c);
    });
  }

  function start() {
    PS.initState($('admin').checked); out.innerHTML = ''; cont = ''; pending = null; PS.history = []; hIdx = 0; inp.type = 'text'; inp.value = '';
    print('Windows PowerShell\nCopyright (C) Microsoft Corporation. Todos los derechos reservados.\n\nEmulador educativo del módulo SOM (UT4, UT5 y UT6): escribe Get-Help o elige un comando en el panel.\n');
    $('wtitle').textContent = $('admin').checked ? 'Administrador: Windows PowerShell' : 'Windows PowerShell';
    setPrompt(); inp.focus();
  }
  $('reset').onclick = start;
  $('admin').onchange = () => { PS.state.admin = $('admin').checked; $('wtitle').textContent = PS.state.admin ? 'Administrador: Windows PowerShell' : 'Windows PowerShell'; print(PS.state.admin ? '(Sesión elevada: ahora puedes ejecutar cmdlets de administración.)' : '(Sesión sin elevar: los cmdlets de administración darán «Acceso denegado».)', 'c-cyan'); inp.focus(); };
  renderPanel(); start();
})();
