# test.ps1: runs Competent Launcher's test build where nobody sees it (window far outside the screen, never active, no sound) and writes result<N>.txt and shot-*.png.
#   .\test.ps1 1   everything, with a made-up Modrinth folder in this folder; the real Modrinth App is never started
#   .\test.ps1 2   only reads the real Modrinth App's list; checks that nothing in its instances changed
#   .\test.ps1 12  every layout with the real list, as 2: it only reads
#   .\test.ps1 13  the Spotify overlay with the real Spotify, which it only reads; the made-up folder as 1
#   .\test.ps1 14  settings, fonts and the editors with a real video, as 2: it only reads
#   .\test.ps1 15  a theme in 4K and the wardrobe, with the made-up folder as 1: what is picked has to get into its instance
#   .\test.ps1 3   the setup: silent install, update, uninstall
#   .\test.ps1 4   starts it again and again, each time as new, and sees whether it stays
param([int]$N = 1)
$ErrorActionPreference = 'Stop'; $t = $PSScriptRoot; $log = "$t\page$N.txt"; $res = "$t\result$N.txt"; Remove-Item $log, $res, "$t\hand.log" -ErrorAction SilentlyContinue
function Say($s) { [IO.File]::AppendAllText($res, "$s`r`n"); Write-Host $s }
if ($N -eq 4) {
	$all = @(); for ($r = 1; $r -le 8; $r++) { & $PSCommandPath 5 | Out-Null; $all += "run $r`: " + (([IO.File]::ReadAllLines("$t\result5.txt") | Where-Object { $_ -match '^(ok|FAIL)' }) -join '; '); $all += @(Get-Content "$t\home5\launcher.log" | ForEach-Object { "     $_" }) }
	$all | ForEach-Object { Say $_ }; Say 'END'; return
}
if ($N -eq 3) {
	$setup = Get-ChildItem "$t\Competent-Launcher-*-setup.exe" | Select-Object -First 1; $d = "$t\installed"; $ver = ($setup.Name -split '-')[2]
	$links = { @("$([Environment]::GetFolderPath('Desktop'))\Competent Launcher.lnk", "$([Environment]::GetFolderPath('Programs'))\Competent Launcher.lnk", "$([Environment]::GetFolderPath('Programs'))\Competent Launcher\Competent Launcher.lnk") | Where-Object { Test-Path $_ } }
	$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Competent Launcher'
	if ((Test-Path $key) -or (& $links)) { Say 'FAIL it is installed already, nothing was done'; return }
	$p = Start-Process $setup.FullName -ArgumentList "/S /D=$d" -PassThru -Wait; Say "$(if ($p.ExitCode -eq 0 -and (Test-Path "$d\competent-launcher.exe") -and (Get-ItemProperty $key).DisplayVersion -eq $ver) { 'ok  ' } else { 'FAIL' }) install, exit $($p.ExitCode), $((Get-ChildItem $d -ErrorAction SilentlyContinue).Name -join ' '), links $((& $links).Count)"
	$a = (Get-Item "$d\competent-launcher.exe").LastWriteTime; [IO.File]::WriteAllText("$d\competent-launcher.exe", 'old')
	$p = Start-Process $setup.FullName -ArgumentList '/S /UPDATE' -PassThru -Wait; Say "$(if ($p.ExitCode -eq 0 -and (Get-Item "$d\competent-launcher.exe").Length -gt 1MB) { 'ok  ' } else { 'FAIL' }) update in the same folder, exit $($p.ExitCode)"
	Start-Process "$d\uninstall.exe" -ArgumentList '/S' -Wait; for ($i = 0; $i -lt 30 -and (Test-Path "$d\competent-launcher.exe"); $i++) { Start-Sleep -Milliseconds 500 }; Start-Sleep 1
	Say "$(if (!(Test-Path "$d\competent-launcher.exe") -and !(Test-Path $key) -and !(& $links)) { 'ok  ' } else { 'FAIL' }) uninstall, left: $((Get-ChildItem $d -ErrorAction SilentlyContinue).Name -join ' ') $(& $links)"; return
}
Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);'
$env:COMPETENT_LAUNCHER_HOME = "$t\home$N"; $env:COMPETENT_TEST_HIDDEN = '1'; $env:COMPETENT_TEST_LOG = $log; $env:COMPETENT_TEST_HAND = "$t\hand.log"; $env:WEBVIEW2_USER_DATA_FOLDER = "$t\web$N"
if ($N -eq 5 -and (Test-Path "$t\web5")) { Remove-Item "$t\web5" -Recurse -Force -ErrorAction SilentlyContinue }
if (Test-Path "$t\home$N") { Remove-Item "$t\home$N" -Recurse -Force }
[IO.File]::WriteAllText("$t\script.js", ([IO.File]::ReadAllText("$t\win$(if ($N -eq 5) { 4 } else { $N }).js")).Replace('@DIR@', $t.Replace('\', '/') + '/')); $env:COMPETENT_TEST_SCRIPT = "$t\script.js"
$real = "$env:APPDATA\ModrinthApp\profiles"
function State { Get-ChildItem $real -Directory -ErrorAction SilentlyContinue | ForEach-Object { $g = $_.FullName; @(Get-Item "$g\options.txt" -ErrorAction SilentlyContinue) + @(Get-ChildItem "$g\config", "$g\mods", "$g\resourcepacks" -Recurse -File -ErrorAction SilentlyContinue) } | ForEach-Object { "$($_.FullName)|$($_.Length)|$($_.LastWriteTimeUtc.Ticks)" } }
if ($N -notin 2, 12, 14) {
	$env:THESEUS_CONFIG_DIR = "$t\modrinth"; $env:COMPETENT_TEST_STANDIN = '1'; $env:COMPETENT_TEST_JAVA = 'C:\Program Files\Java\jdk-25.0.5.1\bin\java.exe'; $env:COMPETENT_TEST_SLEEP = "$t\Sleep.java"
	if (Test-Path "$t\modrinth") { Remove-Item "$t\modrinth" -Recurse -Force }; Copy-Item "$t\modrinth-new" "$t\modrinth" -Recurse
} else { Remove-Item env:THESEUS_CONFIG_DIR, env:COMPETENT_TEST_STANDIN -ErrorAction SilentlyContinue; $before = @(State) }

function Family($id) { $all = @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name); $l = @($id); for ($i = 0; $i -lt 4; $i++) { $l += @($all | Where-Object { $l -contains $_.ParentProcessId -and $l -notcontains $_.ProcessId -and $_.Name -like 'msedgewebview2*' } | ForEach-Object { $_.ProcessId }) }; $l }
function Measure-It($label) {
	$f = Family $p.Id; $a = @(Get-Process -Id $f -ErrorAction SilentlyContinue); $c = ($a | Measure-Object CPU -Sum).Sum; Start-Sleep 5; $b = @(Get-Process -Id $f -ErrorAction SilentlyContinue)
	Say ("     {0}: {1} processes, {2:0} MB private, processor {3:0.0}% of one core" -f $label, $b.Count, (($b | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB), ((($b | Measure-Object CPU -Sum).Sum - $c) / 5 * 100))
}
function Pages { try { @(Invoke-RestMethod 'http://127.0.0.1:9333/json' -TimeoutSec 2 | ForEach-Object { $_ } | Where-Object { $_.type -eq 'page' }) } catch { @() } }
function Shot($name) {
	$u = @(Pages)[0].webSocketDebuggerUrl; $w = New-Object Net.WebSockets.ClientWebSocket; $no = [Threading.CancellationToken]::None
	$w.ConnectAsync($u, $no).Wait(); $q = [Text.Encoding]::UTF8.GetBytes('{"id":1,"method":"Page.captureScreenshot","params":{"format":"png"}}')
	$w.SendAsync((New-Object ArraySegment[byte] (, $q)), 'Text', $true, $no).Wait(); $m = New-Object IO.MemoryStream; $b = New-Object byte[] 65536
	do { $r = $w.ReceiveAsync((New-Object ArraySegment[byte] (, $b)), $no).Result; $m.Write($b, 0, $r.Count) } until ($r.EndOfMessage)
	$j = [Text.Encoding]::UTF8.GetString($m.ToArray()) | ConvertFrom-Json; [IO.File]::WriteAllBytes("$t\shot-$($name -replace ' ', '-').png", [Convert]::FromBase64String($j.result.data)); $w.Dispose()
}
$p = Start-Process "$t\competent-launcher.exe" -PassThru; $done = 0; $stolen = $false; $until = (Get-Date).AddSeconds(420); $tray = $null; $gone = $false
try {
	while ((Get-Date) -lt $until -and !$p.HasExited) {
		Start-Sleep -Milliseconds 250
		$o = [uint32]0; [void][W.U]::GetWindowThreadProcessId([W.U]::GetForegroundWindow(), [ref]$o); if ($o -eq $p.Id -and !$stolen) { $stolen = $true; Say 'FAIL it took the focus' }
		$lines = @(Get-Content $log -Encoding utf8 -ErrorAction SilentlyContinue); if ($lines.Count -gt $done) { $new = $lines[$done..($lines.Count - 1)]; $done = $lines.Count } else { $new = @() }
		foreach ($l in $new) {
			if ($l -notmatch '^(SHOT|MEASURE|TRAY|DONE)') { Say $l }
			if ($l -match '^SHOT (.+)') { try { Shot $Matches[1] } catch { Say "FAIL shot $($Matches[1]): $_" } }
			elseif ($l -match '^MEASURE (.+)') { Measure-It $Matches[1] }
			elseif ($l -match '^TRAY') { $tray = Get-Date }
			elseif ($l -match '^DONE') { $until = Get-Date }
		}
		if ($tray -and !$gone -and !(Pages)) { $gone = $true; Say 'ok   the window is gone while the game runs'; Start-Sleep 1; Measure-It 'in the tray' }
		if ($gone -and (Pages)) { Start-Sleep 2; Say 'ok   and comes back after it'; break }
		if ($tray -and (Get-Date) -gt $tray.AddSeconds(50)) { Say 'FAIL the window did not go and come back'; break }
	}
	if ($p.HasExited) { Say "FAIL it ended by itself, code $($p.ExitCode)"; Get-Content "$t\home$N\launcher.log" | ForEach-Object { Say "     $_" } } elseif (!$stolen) { Say 'ok   it never took the focus' }
} finally { if (!$p.HasExited) { Stop-Process -Id $p.Id -Force } }
if ($N -in 2, 12) { $d = @(Compare-Object $before @(State)); Say "$(if ($d.Count) { 'FAIL' } else { 'ok  ' }) $($before.Count) files of the real instances, changed: $($d.Count)"; $d | Select-Object -First 5 | ForEach-Object { Say "     $($_.InputObject)" } }
Say 'END'
