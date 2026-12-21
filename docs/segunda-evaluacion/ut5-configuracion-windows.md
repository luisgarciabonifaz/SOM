# UT5. Configuración básica de Windows

!!! abstract "Resultado de aprendizaje"
    **RA3.** Realiza tareas básicas de configuración de sistemas operativos, interpretando requerimientos y describiendo los procedimientos seguidos.

## 5.1. Configuración regional y de idioma

### Región y formatos

Desde `Configuración → Hora e idioma → Región` se configura el país, que determina los formatos por defecto de fecha, hora, moneda y unidades de medida.

### Idiomas y teclado

- Es posible instalar varios **idiomas de sistema** y **distribuciones de teclado**, y alternar entre ellas
- El idioma "principal" determina en qué idioma aparecen los menús y textos del sistema
- Se puede añadir un teclado adicional (por ejemplo, inglés) sin cambiar el idioma general

### Zona horaria

Configurable manualmente o de forma automática (si el equipo tiene acceso a Internet y localización activada), en `Configuración → Hora e idioma → Fecha y hora`.

---

## 5.2. Introducción a PowerShell

A partir de este punto, **todas las tareas de línea de comandos en Windows se realizarán con PowerShell**, que sustituye al símbolo del sistema (CMD) como herramienta de referencia durante el resto del curso.

### ¿Qué es PowerShell?

**PowerShell** es un shell de línea de comandos y lenguaje de scripting de Microsoft, diseñado para la administración y automatización de sistemas. A diferencia de CMD, PowerShell es mucho más potente porque:

- Trabaja con **objetos**, no con texto plano
- Tiene una sintaxis coherente y predecible en todos sus comandos
- Permite administrar prácticamente cualquier aspecto de Windows (usuarios, red, discos, servicios, registro...) desde la propia consola

### El concepto de cmdlet

Los comandos de PowerShell se llaman **cmdlets** (se pronuncia "command-lets") y siguen siempre la estructura:

```
Verbo-Nombre
```

| Verbo | Significado | Ejemplo |
|---|---|---|
| `Get` | Obtener/consultar información | `Get-Process` |
| `Set` | Modificar una propiedad existente | `Set-LocalUser` |
| `New` | Crear algo nuevo | `New-LocalUser` |
| `Remove` | Eliminar | `Remove-LocalUser` |
| `Add` | Añadir a algo existente | `Add-LocalGroupMember` |
| `Start` / `Stop` | Iniciar/detener un proceso o servicio | `Stop-Process`, `Start-Service` |

Esta coherencia hace que, una vez se conoce el patrón, sea fácil intuir el nombre de un cmdlet aunque no se haya usado antes.

### Objetos, no texto

Cuando un cmdlet de PowerShell "consulta algo" (por ejemplo, la lista de procesos), no devuelve simplemente texto: devuelve **objetos** con propiedades. Esto permite filtrar, ordenar y seleccionar datos con precisión, en lugar de tener que "recortar" texto como se haría en CMD o en un shell tradicional.

```powershell
Get-Process | Sort-Object CPU -Descending | Select-Object -First 5
```

Este ejemplo obtiene todos los procesos, los ordena por consumo de CPU de mayor a menor, y muestra solo los 5 primeros.

### El pipeline (`|`)

El símbolo `|` (pipeline o "tubería") permite encadenar cmdlets, pasando el resultado de uno como entrada del siguiente. Es uno de los conceptos más potentes de PowerShell, y se usará constantemente a lo largo del curso.

```powershell
Get-Service | Where-Object {$_.Status -eq "Running"}
```

Este ejemplo obtiene todos los servicios y filtra solo los que están en estado "en ejecución".

### Ayuda integrada

PowerShell incluye un sistema de ayuda muy completo:

| Cmdlet | Para qué sirve |
|---|---|
| `Get-Help <cmdlet>` | Muestra la ayuda de un cmdlet concreto, con sintaxis y ejemplos |
| `Get-Command` | Lista los cmdlets disponibles; admite filtros como `Get-Command -Verb Get` |
| `Get-Member` | Muestra las propiedades y métodos de un objeto devuelto por un cmdlet |

```powershell
Get-Help Get-Process -Examples
Get-Command -Noun LocalUser
Get-Process | Get-Member
```

### Alias

Por comodidad (y compatibilidad con quienes vienen de CMD o de Linux), muchos cmdlets tienen **alias**: nombres cortos alternativos.

| Alias | Cmdlet real |
|---|---|
| `ls`, `dir` | `Get-ChildItem` |
| `cd` | `Set-Location` |
| `cls`, `clear` | `Clear-Host` |
| `cp` | `Copy-Item` |
| `rm`, `del` | `Remove-Item` |
| `ps` | `Get-Process` |

!!! tip
    Los alias son útiles para trabajar rápido, pero conviene conocer el nombre real del cmdlet (`Verbo-Nombre`), especialmente a la hora de escribir scripts que otras personas deban entender.

### Política de ejecución (Execution Policy)

Por motivos de seguridad, PowerShell restringe por defecto la ejecución de scripts (`.ps1`), para evitar que se ejecute código malicioso sin que el usuario sea consciente. Esto se controla con la **política de ejecución**:

```powershell
Get-ExecutionPolicy
Set-ExecutionPolicy RemoteSigned -Scope CurrentUser
```

| Política | Comportamiento |
|---|---|
| `Restricted` | No se puede ejecutar ningún script (valor por defecto en muchos Windows) |
| `RemoteSigned` | Los scripts locales se ejecutan libremente; los descargados de Internet requieren firma digital |
| `Unrestricted` | Se ejecuta cualquier script (no recomendado salvo entornos controlados) |

### Dónde se ejecuta PowerShell

- **Consola de PowerShell**: la clásica, ventana azul
- **PowerShell ISE**: entorno con editor de scripts integrado
- **Windows Terminal**: aplicación moderna que permite tener PowerShell, CMD y otras consolas en pestañas dentro de la misma ventana

### Primeros cmdlets de prueba

```powershell
Get-Process        # Lista los procesos en ejecución
Get-Service         # Lista los servicios del sistema
Get-Date            # Muestra la fecha y hora actual
Get-ComputerInfo    # Información general del sistema
```

---

## 5.3. Configuración de red con PowerShell

### Repaso: redes privada vs pública

Windows distingue entre:

- **Red privada**: para entornos de confianza (casa, oficina), permite descubrimiento de red y recursos compartidos
- **Red pública**: para entornos no confiables (cafeterías, aeropuertos), oculta el equipo en la red

Para TechPyme, la red del aula se configurará como **red privada**, ya que necesitamos compartir recursos entre equipos.

### Consultar la configuración de red

```powershell
Get-NetIPConfiguration
Get-NetAdapter
```

`Get-NetIPConfiguration` muestra un resumen de la IP, puerta de enlace y DNS del adaptador activo; `Get-NetAdapter` lista los adaptadores de red disponibles y su estado.

### Configuración de IP

=== "IP automática (DHCP)"

    Es la configuración por defecto: el adaptador solicita una IP automáticamente al router/servidor DHCP de la red.

=== "IP manual (estática)"

    ```powershell
    New-NetIPAddress -InterfaceAlias "Ethernet" `
        -IPAddress 192.168.1.101 `
        -PrefixLength 24 `
        -DefaultGateway 192.168.1.1
    ```

    Si ya existe una IP asignada y se quiere cambiar:

    ```powershell
    Set-NetIPAddress -InterfaceAlias "Ethernet" -IPAddress 192.168.1.101
    ```

### Configuración de DNS

```powershell
Set-DnsClientServerAddress -InterfaceAlias "Ethernet" -ServerAddresses ("8.8.8.8","8.8.4.4")
```

### Nombre del equipo y grupo de trabajo

```powershell
Rename-Computer -NewName "PC-TECHPYME-WIN" -Restart
Add-Computer -WorkgroupName "TECHPYME"
```

### Comprobación de conectividad

```powershell
Test-Connection -ComputerName 192.168.1.1 -Count 4
```

`Test-Connection` es el equivalente moderno de `ping` en PowerShell, pero devuelve objetos (por lo que se puede filtrar, guardar en variables, etc.) en lugar de solo texto.

---

## 5.4. Cuentas de usuario y personalización básica

### Administrador vs usuario estándar

| Tipo de cuenta | Puede... |
|---|---|
| **Administrador** | Instalar software, cambiar configuración del sistema, gestionar otros usuarios |
| **Estándar** | Usar el equipo y sus programas, pero no cambiar configuración crítica del sistema |

!!! note "Buenas prácticas"
    Se recomienda usar una cuenta estándar para el trabajo diario y reservar la cuenta de administrador solo para tareas de gestión, minimizando el riesgo de cambios accidentales o de software malicioso con permisos elevados.

### Personalización

- Fondo de escritorio, colores, tema claro/oscuro: `Configuración → Personalización`
- Configuración de energía y suspensión: `Configuración → Sistema → Energía y batería`, especialmente relevante en portátiles para equilibrar autonomía y rendimiento
- Accesibilidad: opciones de contraste, tamaño de texto, narrador (mención)

---

## 5.5. Herramientas de configuración del sistema

### Panel de control vs Configuración

Windows mantiene actualmente dos interfaces de configuración:

- **Panel de control**: interfaz clásica, más completa en algunos aspectos avanzados
- **Configuración** (app moderna): interfaz rediseñada, donde Microsoft va migrando progresivamente todas las opciones

Muchas opciones existen en ambos sitios; otras solo en uno de los dos, por lo que conviene saber moverse en ambas.

### El registro de Windows

El **registro** es una base de datos jerárquica donde Windows almacena la configuración del sistema y de las aplicaciones.

- Estructura en **colmenas** (*hives*), las principales:
    - `HKEY_LOCAL_MACHINE` (`HKLM:`): configuración del equipo, aplicable a todos los usuarios
    - `HKEY_CURRENT_USER` (`HKCU:`): configuración del usuario actual
- Acceso gráfico mediante `regedit`
- Acceso desde PowerShell, tratando las rutas del registro como si fueran unidades:

```powershell
Get-ItemProperty -Path "HKCU:\Control Panel\Desktop"
Set-ItemProperty -Path "HKCU:\Control Panel\Desktop" -Name "Wallpaper" -Value "C:\ruta\imagen.jpg"
```

!!! danger "Precaución con el registro"
    Modificar el registro incorrectamente puede provocar que Windows deje de funcionar correctamente. Antes de hacer cambios, especialmente en `HKLM:`, es recomendable exportar una copia de la clave que se va a modificar.

### Editor de políticas locales (gpedit.msc)

Una **política** es una regla de configuración que define cómo se comporta el sistema o qué puede hacer un usuario. El **Editor de directivas de grupo local** (`gpedit.msc`) es la herramienta gráfica que permite gestionar esas políticas en un único equipo, sin necesidad de editar el registro a mano. Se amplía en la UT6 al hablar de administración de usuarios.

#### ¿Qué relación tiene con el registro?

Cada política activada o desactivada se traduce en uno o varios valores del registro (normalmente bajo `HKLM:\SOFTWARE\Policies` o `HKCU:\SOFTWARE\Policies`). `gpedit.msc` es, en la práctica, una **interfaz segura y documentada** para modificar el registro: cada opción incluye una descripción de lo que hace y de qué versiones de Windows la admiten.

#### Cómo abrirlo

- `Win + R` → `gpedit.msc` → Enter
- Requiere permisos de administrador

!!! warning "No disponible en Windows Home"
    `gpedit.msc` solo está incluido en las ediciones **Pro, Enterprise y Education**. En la edición Home no existe, y las mismas configuraciones deben hacerse editando el registro directamente.

#### Estructura del editor

Las políticas se dividen en dos grandes bloques:

| Bloque | Ámbito | Se aplica a |
|---|---|---|
| **Configuración del equipo** | Equipo | Todos los usuarios que inicien sesión en esa máquina (se refleja en `HKLM`) |
| **Configuración de usuario** | Usuario | El usuario que inicia sesión (se refleja en `HKCU`) |

Dentro de cada bloque hay tres carpetas:

- **Configuración de software**: instalación de software (más propia de entornos de dominio)
- **Configuración de Windows**: seguridad, scripts de inicio/apagado, etc.
- **Plantillas administrativas**: la parte más extensa; agrupa cientos de opciones sobre el panel de control, el escritorio, el menú Inicio, el Explorador de archivos, Windows Update, etc.

#### Estados de una política

Cada política puede estar en uno de estos tres estados:

- **No configurada**: Windows usa su comportamiento por defecto (estado inicial de casi todas)
- **Habilitada**: la regla se aplica
- **Deshabilitada**: se fuerza el comportamiento contrario a la regla

!!! note "Atención a la redacción"
    El nombre de muchas políticas es negativo (por ejemplo, *«Impedir el acceso al símbolo del sistema»*). **Habilitar** esa política significa **activar la restricción**, no el acceso. Hay que leer siempre la descripción antes de cambiar el estado.

#### Políticas habituales en un entorno de oficina

| Ubicación | Política | Efecto |
|---|---|---|
| Configuración de Windows → Configuración de seguridad → Directivas de cuenta → Directiva de contraseñas | Longitud mínima de la contraseña | Obliga a usar contraseñas de una longitud mínima |
| Configuración de Windows → Configuración de seguridad → Directivas de cuenta → Directiva de contraseñas | La contraseña debe cumplir los requisitos de complejidad | Exige mayúsculas, minúsculas, números o símbolos |
| Configuración de Windows → Configuración de seguridad → Directivas de cuenta → Directiva de bloqueo de cuenta | Umbral de bloqueo de cuenta | Bloquea la cuenta tras N intentos fallidos de inicio de sesión |
| Configuración de usuario → Plantillas administrativas → Sistema | Impedir el acceso al símbolo del sistema | Bloquea `cmd` para el usuario |
| Configuración de usuario → Plantillas administrativas → Panel de control | Prohibir el acceso al Panel de control y a Configuración del equipo | Impide que el usuario cambie ajustes del sistema |
| Configuración de usuario → Plantillas administrativas → Sistema → Acceso de almacenamiento extraíble | Todas las clases de almacenamiento extraíble: denegar todo acceso | Bloquea el uso de memorias USB |
| Configuración del equipo → Plantillas administrativas → Componentes de Windows → Windows Update | Configurar Actualizaciones automáticas | Define cuándo y cómo se instalan las actualizaciones |

#### Aplicar los cambios

Los cambios se guardan al instante, pero Windows las aplica de forma periódica. Para forzar su aplicación inmediata:

```powershell
gpupdate /force
```

Para consultar qué políticas se están aplicando realmente al usuario y al equipo:

```powershell
gpresult /r
```

Y para generar un informe detallado en HTML:

```powershell
gpresult /h C:\informe-gpo.html
```

#### Restablecer una política

Para deshacer un cambio basta con volver a poner la política en **No configurada**. Es la forma más limpia de revertir, ya que elimina el valor del registro asociado.

!!! tip "Política local vs. política de dominio"
    Las políticas de este editor son **locales**: afectan solo a ese equipo. En una red con dominio (Active Directory), las políticas se definen de forma centralizada y se aplican a muchos equipos a la vez; si ambas entran en conflicto, **prevalece la del dominio**.

### Administrador de tareas desde PowerShell

Recuperando lo visto en la **UT1** sobre gestión de procesos:

```powershell
Get-Process | Sort-Object CPU -Descending | Select-Object -First 10
Stop-Process -Name "notepad" -Force
```

---

## 5.6. Actualizaciones y mantenimiento básico

### Windows Update avanzado

- Pausar actualizaciones temporalmente: `Configuración → Windows Update → Opciones avanzadas`
- Consultar el historial de actualizaciones instaladas

### Gestión desde PowerShell

Existe un módulo específico, `PSWindowsUpdate` (no incluido por defecto, se instala aparte), que permite consultar e instalar actualizaciones desde PowerShell. Se menciona aquí como referencia para quien quiera automatizar esta tarea, sin entrar en detalle de instalación del módulo.

1. Instalar el módulo
    `Install-Module -Name PSWindowsUpdate -Force`
2. Comprobar y cargar
    `Get-Module -ListAvailable PSWindowsUpdate`
    `Import-Module PSWindowsUpdate`

### Liberador de espacio en disco

Herramienta gráfica clásica (`cleanmgr`) que elimina archivos temporales, papelera, versiones antiguas de Windows tras una actualización, etc.

### Optimización de unidades

```powershell
Optimize-Volume -DriveLetter C -Defrag    # Para HDD
Optimize-Volume -DriveLetter C -ReTrim    # Para SSD
```

!!! warning
    Desfragmentar un SSD no solo es innecesario, sino contraproducente (reduce su vida útil sin mejorar el rendimiento). Windows detecta automáticamente el tipo de unidad y aplica la operación de mantenimiento adecuada (TRIM en SSD, desfragmentación en HDD).

---

## 5.7. Prácticas de la unidad — Configuración de VM-WIN

!!! example "Práctica 1 — Primeros pasos con PowerShell"
    Sobre VM-WIN:

    1. Abre PowerShell y ejecuta `Get-Help Get-Process -Examples`
    2. Ejecuta `Get-Command -Noun Service` y observa los cmdlets disponibles relacionados con servicios
    3. Combina `Get-Process` con `Sort-Object` y `Select-Object` para mostrar los 5 procesos que más memoria consumen

!!! example "Práctica 2 — Región e idioma"
    Configura región, idioma y zona horaria de VM-WIN adecuados a España.

!!! example "Práctica 3 — Red con PowerShell"
    1. Consulta la configuración de red actual con `Get-NetIPConfiguration`
    2. Asigna una IP fija dentro del rango de red de TechPyme con `New-NetIPAddress`
    3. Configura el DNS con `Set-DnsClientServerAddress`
    4. Comprueba la conectividad con `Test-Connection` hacia el host físico del alumno y hacia el servidor del profesor
    5. Cambia el nombre del equipo a `PC-TECHPYME-WIN` con `Rename-Computer`

!!! example "Práctica 4 — Personalización y energía"
    Personaliza el escritorio de VM-WIN y ajusta el plan de energía a uno adecuado para un equipo de oficina.

!!! example "Práctica 5 — Registro desde PowerShell"
    Consulta una clave del registro relacionada con el fondo de escritorio (`HKCU:\Control Panel\Desktop`) usando `Get-ItemProperty`, y documenta qué información obtienes.

!!! example "Práctica 6 — Directivas locales con gpedit.msc"
    Sobre VM-WIN (edición Pro o superior), con una cuenta de administrador:

    1. Abre `gpedit.msc` y localiza, dentro de *Configuración de Windows → Configuración de seguridad → Directivas de cuenta*, la **Directiva de contraseñas**. Anota los valores actuales de longitud mínima y complejidad.
    2. Establece una **longitud mínima de contraseña de 8 caracteres** y habilita el requisito de **complejidad**.
    3. En la **Directiva de bloqueo de cuenta**, configura el umbral en **3 intentos fallidos**.
    4. Crea un usuario estándar de prueba (`usuario.test`) y comprueba que no te permite asignarle una contraseña de 4 letras.
    5. En *Configuración de usuario → Plantillas administrativas → Sistema*, habilita **Impedir el acceso al símbolo del sistema**. Inicia sesión con `usuario.test` e intenta abrir `cmd`; documenta el mensaje que aparece.
    6. En *Configuración de usuario → Plantillas administrativas → Panel de control*, habilita **Prohibir el acceso al Panel de control y a Configuración del equipo** y comprueba el resultado con `usuario.test`.
    7. Ejecuta en PowerShell `gpupdate /force` y después `gpresult /r`; localiza en la salida el apartado *Objetos de directiva de grupo aplicados* (debe aparecer *Directiva de grupo local*). Para ver el detalle de cada valor, genera el informe con `gpresult /h C:\informe-gpo.html`.
    8. Localiza en el registro el valor creado por la política del punto 6 con `Get-ItemProperty -Path "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\Explorer"` (valor `NoControlPanel`). La del punto 5 crea `DisableCMD` en `HKCU:\SOFTWARE\Policies\Microsoft\Windows\System`.
    9. **Revierte los cambios** devolviendo todas las políticas modificadas a *No configurada*, ejecuta de nuevo `gpupdate /force` y elimina el usuario de prueba.

    **Entrega:** capturas de pantalla de los pasos 2, 5 y 7, y una breve explicación (3-4 líneas) de la relación entre la política que modificaste y el valor que encontraste en el registro.


!!! example "Práctica 7 — Repaso UT4-UT6: puesto de Recepción de TechPyme (para entregar)"
    TechPyme incorpora un departamento de **Recepción**. Sobre VM-WIN, con PowerShell como administrador (salvo el apartado A), realiza lo siguiente. **Debe ser tu propio trabajo**: el profesor corregirá la entrega.

    **Parte A — Instalación (UT4)**

    1. Muestra con `Get-ComputerInfo` la edición y la versión de Windows instaladas.
    2. Lista las particiones del disco con `Get-Partition` e indica cuántas hay y cuál es el tipo de cada una.

    **Parte B — Configuración (UT5)**

    3. Configura formato regional y zona horaria de España (`Set-Culture`, `Set-TimeZone`) y compruébalo con `Get-Culture` y `Get-TimeZone`.
    4. Asigna la IP fija `192.168.1.101/24` con puerta de enlace `192.168.1.1` y comprueba la conectividad con `Test-Connection`.
    5. En `gpedit.msc` establece una **longitud mínima de contraseña de 8** con **complejidad** habilitada, y aplica los cambios con `gpupdate /force`.

    **Parte C — Administración (UT6)**

    6. Crea el grupo `Recepcion` y el usuario `recep01` (con una contraseña que cumpla la política del punto 5) y añádelo al grupo. Comprueba con `Get-LocalGroupMember`.
    7. Crea la carpeta `C:\Departamentos\Recepcion` y da al grupo `Recepcion` el permiso NTFS **Modificar** sobre ella (con `Get-Acl`/`Set-Acl` o `icacls`). Muestra el resultado con `(Get-Acl C:\Departamentos\Recepcion).Access`.
    8. Comparte la carpeta con `New-SmbShare` dando **Cambiar** al grupo `Recepcion`, y comprueba con `Get-SmbShareAccess`.
    9. Crea un punto de restauración llamado `Repaso UT4-UT6` con `Checkpoint-Computer`.

    **Entrega** (un único archivo PDF llamado `Apellido_Nombre_Repaso_UT4-6.pdf`, enviado al profesor por el medio indicado en clase):

    - Una captura de pantalla completa por cada apartado 1, 2, 3, 4, 5 (política y `gpupdate`), 6, 7, 8 y 9, donde se vea el comando y su salida.
    - Responde brevemente (2-3 líneas cada una):
        - ¿Qué diferencia hay entre un permiso NTFS y un permiso de recurso compartido, y cuál prevalece cuando se combinan?
        - ¿Por qué se usa una cuenta local en esta práctica y no una cuenta de Microsoft?
        - ¿Qué ocurriría si intentases crear `recep01` con la contraseña `1234` tras aplicar el punto 5? Pruébalo y adjunta la captura del error.

    **Entrega desde el emulador.** En la pestaña **Repaso** del [emulador de PowerShell](../assets/ps-emulador/index.html), cada apartado tiene un botón **▶ Empezar este paso**: púlsalo, escribe tus comandos en la consola y pulsa **■ Terminar y guardar este paso**. Así se guardan, separados por apartado, tus comandos y sus resultados. Después escribe tu nombre, responde a las preguntas y pulsa **Descargar informe (.txt)** (o **Copiar informe al portapapeles** para pegarlo en la plataforma). El informe incluye tus soluciones por apartado, una autocomprobación del estado final y el registro completo de la sesión. Envíalo al profesor junto al PDF.

    **Criterios de corrección:** cada apartado correcto y evidenciado (9 × 0,8 = 7,2 puntos), respuestas razonadas (3 × 0,6 = 1,8 puntos) y presentación clara del PDF (1 punto).

[Enlace Emulador PowerShell](../assets/ps-emulador/index.html)

!!! info "Cmdlets propios del emulador"
    El emulador incluye tres cmdlets que **no existen en Windows**. Sirven para practicar acciones que en el sistema real se hacen con una herramienta gráfica. En VM-WIN debes usar siempre la herramienta real.

    | Cmdlet del emulador | Qué hace | Equivale en Windows a |
    |---|---|---|
    | `Get-Politica [-Name <texto>]` | Lista las políticas disponibles con su ámbito (Equipo/Usuario), estado y valor | Navegar por `gpedit.msc` |
    | `Set-Politica -Name <texto> -State <estado> [-Value <n>]` | Cambia el estado de una política | Abrir la política en `gpedit.msc` y marcar la opción |
    | `Get-EffectiveAccess -Path <ruta> -User <usuario>` | Calcula el permiso NTFS efectivo de un usuario sobre una carpeta | Pestaña *Seguridad → Avanzadas → Acceso efectivo* |

    **`Set-Politica`**

    - `-Name`: nombre completo o parte de él (`"Longitud mínima"`) o con comodines (`"*símbolo del sistema*"`). Debe identificar **una sola** política; si coincide con varias, da error.
    - `-State`: `Enabled`, `Disabled` o `NotConfigured` (también se admiten `Habilitada`, `Deshabilitada` y `NoConfigurada`).
    - `-Value`: obligatorio en las políticas con número (longitud mínima, umbral de bloqueo); no se admite en las demás.
    - Requiere ejecutar el emulador como administrador.
    - Las políticas de contraseña y de bloqueo se aplican **al guardar**. Las de usuario y las de Windows Update solo tras `gpupdate /force`, momento en que aparece (o se elimina) su valor en el registro.

    ```powershell
    Get-Politica                                                     # ver todas
    Set-Politica -Name "Longitud mínima" -State Enabled -Value 8     # contraseña de 8 o más
    Set-Politica -Name "*Panel de control*" -State Enabled           # restricción de usuario
    gpupdate /force                                                  # aplicar al registro
    Set-Politica -Name "*Panel de control*" -State NotConfigured     # revertir
    ```

    **`Get-EffectiveAccess`** tiene en cuenta los grupos del usuario y los permisos **Denegar**, que prevalecen sobre los **Permitir**:

    ```powershell
    Get-EffectiveAccess -Path C:\Departamentos\Direccion -User jgarcia
    ```
