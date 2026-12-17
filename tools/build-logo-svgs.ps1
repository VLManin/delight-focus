# Builds standalone SVG logo files with embedded fonts (ASCII only for Windows PowerShell 5.1).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$brandDir = Join-Path $root 'assets\brand'
New-Item -ItemType Directory -Force -Path $brandDir | Out-Null

$oswald = [Convert]::ToBase64String([IO.File]::ReadAllBytes((Join-Path $root 'assets\fonts\Oswald-VF.ttf')))
$mono = [Convert]::ToBase64String([IO.File]::ReadAllBytes((Join-Path $root 'assets\fonts\IBMPlexMono-Regular.ttf')))
$fonts = "@font-face{font-family:'Oswald';src:url(data:font/ttf;base64,$oswald) format('truetype');font-weight:200 700;font-style:normal;}@font-face{font-family:'IBM Plex Mono';src:url(data:font/ttf;base64,$mono) format('truetype');font-weight:400;font-style:normal;}"

$utf8 = New-Object System.Text.UTF8Encoding($false)

function Write-Svg([string]$name, [string]$svg) {
  $path = Join-Path $brandDir $name
  [IO.File]::WriteAllText($path, $svg, $utf8)
  $kb = [Math]::Round((Get-Item -LiteralPath $path).Length / 1KB)
  Write-Host ("{0} ({1} KB)" -f $name, $kb)
}

function Mark-Paths([string]$ink, [string]$accent, [bool]$withRing = $true) {
  if ($withRing) {
    $ring = "<circle cx=`"28.5`" cy=`"32`" r=`"9.5`" fill=`"none`" stroke=`"$accent`" stroke-width=`"1.6`"/><circle cx=`"28.5`" cy=`"32`" r=`"4.2`" fill=`"$accent`"/>"
  } else {
    $ring = "<circle cx=`"28.5`" cy=`"32`" r=`"4.6`" fill=`"$accent`"/>"
  }
  return "<path d=`"M9 6h17v52H9z`" fill=`"$ink`"/><path d=`"M26 6c14.9 0 27 11.6 27 26S40.9 58 26 58V46.5c8.8 0 15.5-6.4 15.5-14.5S34.8 17.5 26 17.5V6z`" fill=`"$accent`"/>$ring"
}

function New-HorizontalLogo([string]$ink, [string]$accent) {
  return @"
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 84" role="img" aria-label="Delight Focus">
<title>Delight Focus</title>
<style>$fonts</style>
<g transform="translate(0 8)">$(Mark-Paths $ink $accent $true)</g>
<text x="88" y="49" font-family="Oswald" font-weight="600" font-size="46" letter-spacing="1.5" fill="$ink">DE<tspan fill="$accent">LIGHT</tspan></text>
<text x="90" y="71" font-family="'IBM Plex Mono'" font-weight="400" font-size="10.5" letter-spacing="7.8" fill="$ink">FOCUS</text>
</svg>
"@
}

function New-StackedLogo([string]$ink, [string]$accent) {
  return @"
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 176" role="img" aria-label="Delight Focus">
<title>Delight Focus</title>
<style>$fonts</style>
<g>$(Mark-Paths $ink $accent $true)</g>
<text x="0" y="122" font-family="Oswald" font-weight="600" font-size="50" letter-spacing="1.6" fill="$ink">DE<tspan fill="$accent">LIGHT</tspan></text>
<text x="2" y="147" font-family="'IBM Plex Mono'" font-weight="400" font-size="11.5" letter-spacing="8.6" fill="$ink">FOCUS</text>
</svg>
"@
}

Write-Svg 'logo-light.svg' (New-HorizontalLogo '#F4F0E8' '#FFB03A')
Write-Svg 'logo-dark.svg' (New-HorizontalLogo '#0A0A0A' '#B86A0C')
Write-Svg 'logo-stacked-light.svg' (New-StackedLogo '#F4F0E8' '#FFB03A')
Write-Svg 'logo-stacked-dark.svg' (New-StackedLogo '#0A0A0A' '#B86A0C')

Write-Svg 'logo-mark.svg' @"
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Delight Focus">
<title>Delight Focus mark</title>
$(Mark-Paths '#F4F0E8' '#FFB03A' $true)
</svg>
"@

Write-Svg 'logo-mark-dark.svg' @"
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Delight Focus">
<title>Delight Focus mark</title>
$(Mark-Paths '#0A0A0A' '#B86A0C' $true)
</svg>
"@

Write-Svg 'favicon.svg' @"
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<rect width="64" height="64" rx="14" fill="#0A0A0A"/>
<g transform="translate(7.5 7.5) scale(0.765)">$(Mark-Paths '#F4F0E8' '#FFB03A' $false)</g>
</svg>
"@
