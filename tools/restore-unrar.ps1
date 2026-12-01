$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$cache = Join-Path $root '.deps\unrar'
$package = Join-Path $cache 'unrarw64.exe'
$exe = Join-Path $cache 'UnRAR.exe'
$license = Join-Path $cache 'license.txt'
$packageHash = '89276CB1155B70CE8A1678311B78CE72485C9BEBE7127882358DA7ED48B85A9C'
$exeHash = 'AD9F3AE3210F987FED43FBC7DC343EE95E9CE6B03CE24C635BB8D3162F0B9308'

if (!(Test-Path -LiteralPath $exe) -or !(Test-Path -LiteralPath $license)) {
    [void][IO.Directory]::CreateDirectory($cache)
    if (!(Test-Path -LiteralPath $package)) {
        Invoke-WebRequest -UseBasicParsing -Uri 'https://www.rarlab.com/rar/unrarw64.exe' -OutFile $package -TimeoutSec 60
    }
    if ((Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash -ne $packageHash) {
        throw 'Official UnRAR package SHA-256 changed; review the new distribution before packaging.'
    }
    $sevenZip = Join-Path $env:ProgramFiles '7-Zip\7z.exe'
    if (!(Test-Path -LiteralPath $sevenZip)) {
        $sevenZip = (Get-Command 7z.exe -ErrorAction Stop).Source
    }
    & $sevenZip e $package "-o$cache" -y UnRAR.exe license.txt | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not extract the official UnRAR package.' }
}
if ((Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash -ne $exeHash) {
    throw 'Bundled UnRAR SHA-256 mismatch.'
}
Copy-Item -LiteralPath $exe -Destination (Join-Path $root 'bin\UnRAR.exe') -Force
Copy-Item -LiteralPath $license -Destination (Join-Path $root 'bin\UnRAR-LICENSE.txt') -Force
