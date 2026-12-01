[CmdletBinding()]
param(
    [ValidateSet('OL4', 'OLE')][string]$Variant,
    [string]$OfficialArchive,
    [string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$sourceUrl = 'https://cdn.shopify.com/s/files/1/0874/8626/7680/files/G9_PRO_BT_Ver1.08_Upgrade_20251028.rar?v=1761645462'
$archiveHash = '4FBF70483A4C14E64850978C5741AE5CABCDD34844764DCA48A840645B380D40'
$updaterHash = '558031DE581D5BA2317ABD367C793776DEF812F4EC7EFF6CFF86850658748BE4'
$hidapiHash = '9DD6E0A1E36607D0ECF7744416FAFCCC9E2F54ADD3C4FC3913222A5578B12BCD'
$unrarHash = 'AD9F3AE3210F987FED43FBC7DC343EE95E9CE6B03CE24C635BB8D3162F0B9308'

function Assert-Sha256([string]$Path, [string]$Hash) {
    if ((Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -ne $Hash) {
        throw "SHA-256 mismatch for $([IO.Path]::GetFileName($Path))."
    }
}

function Write-OleCandidate([string]$Updater, [string]$Destination) {
    $recipe = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'firmware\g9_ole.release.json') | ConvertFrom-Json
    $source = [IO.File]::ReadAllBytes($Updater)
    if ($recipe.version -ne 1 -or $recipe.sourceSha256 -ne $updaterHash -or $recipe.sourceSize -ne $source.Length -or
        $recipe.outputSize -lt $source.Length -or $recipe.outputSize -gt ($source.Length + 4096)) {
        throw 'The bundled OLE recipe does not match the official updater.'
    }
    $candidate = [byte[]]::new([int]$recipe.outputSize)
    $position = 0
    foreach ($step in $recipe.steps) {
        if ($null -ne $step.copy) {
            $offset = [int]$step.copy
            $length = [int]$step.length
            if ($offset -lt 0 -or $length -le 0 -or $offset -gt ($source.Length - $length) -or
                $position -gt ($candidate.Length - $length)) { throw 'Invalid OLE copy range.' }
            [Buffer]::BlockCopy($source, $offset, $candidate, $position, $length)
        } else {
            $bytes = [Convert]::FromBase64String($step.literal)
            $length = $bytes.Length
            if ($length -eq 0 -or $position -gt ($candidate.Length - $length)) { throw 'Invalid OLE literal range.' }
            [Buffer]::BlockCopy($bytes, 0, $candidate, $position, $length)
        }
        $position += $length
    }
    if ($position -ne $candidate.Length) { throw 'Incomplete OLE recipe output.' }
    $path = Join-Path $Destination 'FURYCUBE-G9-PRO-OLE-candidate.exe.disabled'
    [IO.File]::WriteAllBytes($path, $candidate)
    Assert-Sha256 $path $recipe.outputSha256
    [ordered]@{
        variant = 'OLE'
        originalUpdaterSha256 = $updaterHash
        candidateSha256 = $recipe.outputSha256
        validation = 'Firmware and 34-block updater transfer verified in emulation.'
        executableExtensionDisabled = $true
    } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $Destination 'patch-report.json') -Encoding UTF8
}

if (!$Variant) {
    Write-Host '1. Prepare OL4 for USB OLED'
    Write-Host '2. Prepare OLE for USB and 2.4 GHz OLED'
    switch (Read-Host 'Choose 1 or 2 (Enter cancels)') {
        '1' { $Variant = 'OL4' }
        '2' { $Variant = 'OLE' }
        default { return }
    }
}

$unrar = Join-Path $PSScriptRoot 'bin\UnRAR.exe'
Assert-Sha256 $unrar $unrarHash
if (!$OutputDirectory) { $OutputDirectory = Join-Path $PSScriptRoot 'patch-output' }
[void][IO.Directory]::CreateDirectory($OutputDirectory)
$outputRoot = (Resolve-Path -LiteralPath $OutputDirectory).ProviderPath
$id = [Guid]::NewGuid().ToString('N').Substring(0, 10)
$working = Join-Path $outputRoot ('.preparing-' + $id)
if (Test-Path -LiteralPath $working) { throw 'A preparation directory with this ID already exists.' }
[void][IO.Directory]::CreateDirectory($working)
try {
    if ($OfficialArchive) {
        $source = (Resolve-Path -LiteralPath $OfficialArchive).ProviderPath
    } else {
        Write-Host 'Downloading official G9 PRO firmware 1.08 from FURYCUBE...'
        $source = Join-Path $working 'official.rar'
        Invoke-WebRequest -UseBasicParsing -Uri $sourceUrl -OutFile $source -TimeoutSec 60
    }
    Assert-Sha256 $source $archiveHash
    Push-Location $working
    try {
        & $unrar e -idq -o- $source '*\Update.exe' '*\hidapi.dll'
        if ($LASTEXITCODE -ne 0) { throw 'Could not extract the two files from the verified official archive.' }
    } finally { Pop-Location }

    $oem = Join-Path $working 'Update.exe'
    $dll = Join-Path $working 'hidapi.dll'
    Assert-Sha256 $oem $updaterHash
    Assert-Sha256 $dll $hidapiHash
    if ($Variant -eq 'OL4') {
        $input = Join-Path $working 'evidence\firmware-readonly'
        [void][IO.Directory]::CreateDirectory($input)
        Move-Item -LiteralPath $oem -Destination $input
        $hub = Join-Path $PSScriptRoot 'bin\FURYCUBE-G9-PRO-HUB.exe'
        $proc = Start-Process -FilePath $hub -WorkingDirectory $working -ArgumentList @('--prepare-ol4', ('"' + $working + '"')) -WindowStyle Hidden -Wait -PassThru
        if ($proc.ExitCode -ne 0) { throw "The HUB could not prepare OL4 (exit $($proc.ExitCode))." }
        $products = @(Get-ChildItem -LiteralPath (Join-Path $working 'patch-output') -Directory -Filter '*-OL4-*')
        if ($products.Count -ne 1) { throw 'Expected exactly one validated OL4 preparation result.' }
        $prepared = $products[0].FullName
        Rename-Item -LiteralPath (Join-Path $prepared 'ol4-patch-report.json') -NewName 'patch-report.json'
    } else {
        $prepared = Join-Path $working 'prepared'
        [void][IO.Directory]::CreateDirectory($prepared)
        Write-OleCandidate $oem $prepared
    }
    Copy-Item -LiteralPath $dll -Destination $prepared
    $destination = Join-Path $outputRoot ($Variant + '-' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ') + '-' + $id)
    Move-Item -LiteralPath $prepared -Destination $destination
    Write-Host "Prepared $Variant in $destination"
    Write-Host 'The updater is disabled. Firmware on the mouse was not changed.'
    Write-Output $destination
} finally {
    $resolved = (Resolve-Path -LiteralPath $working).ProviderPath
    $prefix = $outputRoot.TrimEnd('\') + '\.preparing-'
    if ($resolved.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
