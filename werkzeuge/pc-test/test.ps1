# Prüft Chip Compass auf diesem PC, mit eigenem leerem Datenordner. Deine Daten und Statistiken bleiben unberührt.
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
$hier = $PSScriptRoot
$bericht = Join-Path (Split-Path $hier) 'test-ergebnis.txt'
$U = 'http://127.0.0.1:8377'
$script:fehler = 0
$zeilen = New-Object System.Collections.ArrayList
function Sag($t, $farbe = 'Gray') { Write-Host $t -ForegroundColor $farbe; [void]$zeilen.Add($t) }
function Pruef($ok, $t) { if ($ok) { Sag "  ok      $t" 'Green' } else { $script:fehler++; Sag "  FEHLER  $t" 'Red' } }
function Hol($p, $wait = 200) { Invoke-RestMethod -Uri ($U + $p) -TimeoutSec $wait -UseBasicParsing }
function Schick($p, $o) { Invoke-RestMethod -Uri ($U + $p) -Method Post -Body $o -ContentType 'application/json' -TimeoutSec 30 -UseBasicParsing }
function Laeuft { try { [void](Hol '/api/info' 2); $true } catch { $false } }

# Zufällige Ranges; pot, Stacks und ICM-Kurven wie in einem Turnier
function Spot($karten, $n, $icm) {
  $b = @(); for ($i = 0; $i -lt $karten.Length; $i += 2) { $b += '23456789TJQKA'.IndexOf($karten[$i]) * 4 + 'cdhs'.IndexOf($karten[$i + 1]) }
  # JSON von Hand: ConvertTo-Json verpackt verschachtelte Listen in Windows PowerShell 5.1 falsch
  $alle = foreach ($x in 0..51) { foreach ($y in ($x + 1)..52) { if ($y -lt 52 -and $b -notcontains $x -and $b -notcontains $y) { "[$y,$x,1]" } } }
  $r = New-Object Random 7
  $h0 = @($alle | Sort-Object { $r.Next() } | Select-Object -First $n); $h1 = @($alle | Sort-Object { $r.Next() } | Select-Object -First $n)
  $held = $h0[0] -replace ',1\]$', ']'
  $j = '"board":[' + ($b -join ',') + '],"pot":6,"stack":[27,27],"bet":[0,0],"raises":0,"heroIP":false,"checked":false,"quality":"normal",' +
    '"opts":[{"a":"check"},{"a":"bet","amt":2},{"a":"bet","amt":4.5}],"H0":[' + ($h0 -join ',') + '],"H1":[' + ($h1 -join ',') + '],"hero":' + $held +
    ',"budgetMs":' + @(15000, 6000, 2000)[$b.Count - 3]
  if ($icm) {
    $k = foreach ($e in 0.75, 0.6) { '[' + ((0..128 | ForEach-Object { "$([Math]::Round(40 * [Math]::Pow($_ / 128, $e), 4))" }) -join ',') + ']' }
    $j += ',"icm":[' + ($k -join ',') + ']'
  }
  '{' + $j + '}'
}
function Rechne($name, $karten, $n, $icm, $ziel) {
  $id = (Schick '/api/solve' (Spot $karten $n $icm)).id
  $r = Hol "/api/result?id=$id&mode=final"
  $womit = if ($r.gpu) { 'Grafikkarte' } else { 'Prozessor' }
  $text = "{0}: {1:N1} s, {2}, {3} Durchgänge, {4:N2} % vom Pot neben der Lösung (Ziel {5} %)" -f $name, ($r.ms / 1000), $womit, $r.it, $r.expl, $ziel
  Pruef ([bool]$r.done) $text
  if ($r.expl -gt $ziel) { Sag '          Hinweis: Ziel nicht ganz erreicht, der PC war dafür zu langsam oder gerade beschäftigt.' 'Yellow' }
  $r
}

Sag ("Chip Compass Test, " + (Get-Date -Format 'dd.MM.yyyy HH:mm'))
if (Laeuft) { Sag 'Chip Compass läuft gerade. Bitte zuerst beenden und den Test dann noch einmal starten.' 'Yellow'; exit 1 }

Sag "`n1. Rechenkern (etwa 1 Minute)"
foreach ($t in @('test-icm_river', 'ICM am River gegen bekannte Lösung'), @('test-dreiweg', 'Solver für 3 Spieler'), @('test-grafikkarte', 'Grafikkarte rechnet dasselbe wie der Prozessor')) {
  $a = @(); if ($t[0] -eq 'test-icm_river') { $a = @((Join-Path $hier 'icm_river.txt')) }
  $ErrorActionPreference = 'Continue'; $global:LASTEXITCODE = 1
  $aus = & (Join-Path $hier ($t[0] + '.exe')) @a 2>&1 | ForEach-Object { "$_" }
  $code = $LASTEXITCODE; $ErrorActionPreference = 'Stop'
  Pruef ($code -eq 0) $t[1]
  $aus | Where-Object { $code -ne 0 -or $_ -like 'Karte:*' } | ForEach-Object { Sag "          $_" }
}

Sag "`n2. Programm (etwa 2 Minuten)"
$daten = Join-Path ([IO.Path]::GetTempPath()) ('chip-compass-test-' + [Guid]::NewGuid().ToString('N'))
[void](New-Item -ItemType Directory $daten)
$env:POKER_DATA_DIR = $daten; $env:POKER_NO_BROWSER = '1'; $env:POKER_NO_SUPERVISOR = '1'
$p = $null
try {
  $p = Start-Process -FilePath (Join-Path $hier 'chip-compass.exe') -PassThru
  $i = $null
  for ($k = 0; $k -lt 100; $k++) { Start-Sleep -Milliseconds 200; try { $i = Hol '/api/info' 3; if ($i.gpuWhy -ne 'wird gesucht') { break } } catch {} }
  Pruef ($null -ne $i) ("Programm startet, Version " + $i.version)
  Pruef ([bool]$i.gpu) ("Grafikkarte: " + $(if ($i.gpu) { $i.gpu } else { $i.gpuWhy }))
  $f = Rechne 'Flop mit ICM' '8s8d3c' 400 $true 1.0
  $t = Rechne 'Turn mit ICM' 'Ks7d2cQh' 400 $true 0.4
  [void](Rechne 'River mit ICM' 'Ks7d2cQh5s' 400 $true 0.2)
  [void](Rechne 'Flop in Chips' '8s8d3c' 400 $false 2.0)
  if ($i.gpu) { Pruef ($f.gpu -and $t.gpu) 'Flop und Turn mit ICM laufen auf der Grafikkarte' }
} catch { Pruef $false ("Abbruch: " + $_.Exception.Message) }
finally {
  try { [void](Schick '/api/quit' '{}') } catch {}
  if ($p -and -not $p.WaitForExit(8000)) { $p.Kill(); [void]$p.WaitForExit(3000) }
  $log = Join-Path $daten 'chip-compass-fehler.log'
  if (Test-Path $log) { Sag "`nFehlerprotokoll:"; Get-Content $log | ForEach-Object { Sag "  $_" } }
  Remove-Item -Recurse -Force $daten -ErrorAction SilentlyContinue
}
Sag ''
if ($script:fehler) { Sag "$($script:fehler) Fehler. Bitte schick mir die Datei test-ergebnis.txt." 'Red' } else { Sag 'Alles in Ordnung.' 'Green' }
[IO.File]::WriteAllLines($bericht, [string[]]$zeilen, (New-Object Text.UTF8Encoding $true))
Write-Host "Ergebnis gespeichert in $bericht"
