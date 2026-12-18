param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]] $ExpoArguments
)

$ErrorActionPreference = 'Stop'
$projectRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$excludedDirectories = @('.git', '.github', '.claude', 'node_modules', 'android', 'ios', 'backend', '.expo', 'coverage', 'dist')
$sourceDirectories = New-Object 'System.Collections.Generic.Stack[string]'
$sourceDirectories.Push($projectRoot)
while ($sourceDirectories.Count -gt 0) {
    foreach ($entry in [System.IO.Directory]::EnumerateFileSystemEntries($sourceDirectories.Pop())) {
        $attributes = [System.IO.File]::GetAttributes($entry)
        if (($attributes -band [System.IO.FileAttributes]::Directory) -ne 0 -and
            $excludedDirectories -contains [System.IO.Path]::GetFileName($entry)) {
            continue
        }
        if (($attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw "The isolated Android build cannot copy a symbolic link or junction: $entry"
        }
        if (($attributes -band [System.IO.FileAttributes]::Directory) -ne 0) {
            $sourceDirectories.Push($entry)
        }
    }
}

$scratch = $null
for ($attempt = 0; $attempt -lt 10; $attempt++) {
    $candidate = Join-Path $env:SystemDrive ('w' + [guid]::NewGuid().ToString('N').Substring(0, 4))
    if (-not (Test-Path -LiteralPath $candidate)) {
        New-Item -ItemType Directory -Path $candidate -ErrorAction Stop | Out-Null
        $scratch = $candidate
        break
    }
}
if (-not $scratch) {
    throw 'Could not create a short Android build directory on the system drive.'
}

$originalLocation = Get-Location
$exitCode = 1
try {
    $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl = New-Object System.Security.AccessControl.DirectorySecurity
    $acl.SetAccessRuleProtection($true, $false)
    $rule = New-Object System.Security.AccessControl.FileSystemAccessRule(
        $identity, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'
    )
    $acl.AddAccessRule($rule)
    Set-Acl -LiteralPath $scratch -AclObject $acl

    Write-Host "Preparing isolated Android build at $scratch. Existing native folders are not copied."
    & robocopy.exe $projectRoot $scratch /E /XJ /XD $excludedDirectories /XF .npmrc *.jks *.p8 *.p12 *.key *.mobileprovision /NFL /NDL /NJH /NJS /NP
    if ($LASTEXITCODE -ge 8) { throw "Copying the app failed (robocopy exit $LASTEXITCODE)." }
    Set-Location $scratch
    & npm.cmd ci --prefer-offline --include=dev
    if ($LASTEXITCODE -ne 0) { throw "Installing build dependencies failed (npm exit $LASTEXITCODE)." }
    & node ".\node_modules\expo\bin\cli" run:android @ExpoArguments
    $exitCode = $LASTEXITCODE
}
finally {
    Set-Location $originalLocation
    $extended = '\\?\' + $scratch
    if ([System.IO.Directory]::Exists($extended)) {
        $directories = New-Object 'System.Collections.Generic.Stack[string]'
        $directories.Push($extended)
        while ($directories.Count -gt 0) {
            $directory = $directories.Pop()
            $attributes = [System.IO.File]::GetAttributes($directory)
            if (($attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
                throw "Cannot safely remove Android build directory containing a reparse point: $directory"
            }
            foreach ($entry in [System.IO.Directory]::EnumerateFileSystemEntries($directory)) {
                $attributes = [System.IO.File]::GetAttributes($entry)
                if (($attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
                    throw "Cannot safely remove Android build directory containing a reparse point: $entry"
                }
                if (($attributes -band [System.IO.FileAttributes]::Directory) -ne 0) {
                    $directories.Push($entry)
                }
            }
        }
        [System.IO.Directory]::Delete($extended, $true)
    }
}
exit $exitCode
