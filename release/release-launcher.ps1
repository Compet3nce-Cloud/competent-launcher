# Signs a release of Competent Launcher and puts it on GitHub. Without -Publish nothing leaves this computer.
#   .\release-launcher.ps1 -Version 1.0.0            checks and signs what is in out\launcher\<version>
#   .\release-launcher.ps1 -Version 1.0.0 -Publish   the same, then puts it on GitHub (needs "gh auth login" once)
# Before: build.sh makes Competent-Launcher-<version>-setup.exe, program.exe, CHANGELOG.md and README.md; they go into out\launcher\<version>.
#   The owner picks the number before every release. It has to be higher than the last one, or the installed launchers do not take it.
# Same key as the client: it is encrypted for this Windows user and never goes to GitHub or into the launcher.
param([Parameter(Mandatory)][string]$Version, [switch]$Publish)
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot; $utf8 = New-Object Text.UTF8Encoding($false); $latin = [Text.Encoding]::GetEncoding(28591)
$java = 'C:\Program Files\Java\jdk-25.0.5.1\bin\java.exe'
# Installed launchers look into this repository: do not rename it
$repo = 'Compet3nce-Cloud/competent-launcher'
Add-Type -AssemblyName System.Security
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "The version has to be three numbers, not $Version" }
$out = "$here\out\launcher\$Version"; $file = "Competent-Launcher-$Version-setup.exe"; $setup = "$out\$file"
foreach ($f in $file, 'program.exe', 'CHANGELOG.md', 'README.md') { if (!(Test-Path "$out\$f")) { throw "$out\$f is missing" } }
if ((Get-Item "$out\program.exe").VersionInfo.ProductVersion -notmatch "^$([regex]::Escape($Version))(\.0)?$") { throw 'The program has another version' }

# The changelog: "## 1.0.1 - 2026-12-30", then lines that start with "- "
$changes = @(); $now = $null
foreach ($l in [IO.File]::ReadAllLines("$out\CHANGELOG.md", $utf8)) {
	if ($l -match '^## (\d+\.\d+\.\d+) - (\d{4}-\d\d-\d\d)\s*$') { $now = [ordered]@{ version = $Matches[1]; date = $Matches[2]; lines = @() }; $changes += $now }
	elseif ($now -and $l -match '^- (.+?)\s*$') { $now.lines += $Matches[1] }
}
if (!$changes -or $changes[0].version -ne $Version) { throw "CHANGELOG.md has to start with version $Version" }
if (@($changes | ForEach-Object { $_.version } | Select-Object -Unique).Count -ne $changes.Count) { throw 'A version is twice in the changelog' }
if (!$changes[0].lines) { throw 'The changelog of this version is empty' }

# Nothing private, and no build for tests
# key\private-words.txt: one word per line, such as names of people. It stays on this computer
$words = @([IO.File]::ReadAllLines("$here\key\private-words.txt") | Where-Object { $_.Trim() } | ForEach-Object { [regex]::Escape($_.Trim()) }); if (!$words) { throw 'key\private-words.txt is empty' }
$text = $latin.GetString([IO.File]::ReadAllBytes("$out\program.exe")) + [IO.File]::ReadAllText("$out\README.md") + [IO.File]::ReadAllText("$out\CHANGELOG.md")
if ($text -match "(?i)$($words -join '|')") { throw 'This must not be published: a private word is in it' }
if ($text -match '(?i)C:\\+Users\\+\w+|ghp_\w{20}|github_pat_\w|gho_\w{20}|AKIA[0-9A-Z]{16}|xox[bp]-\d|COMPETENT_TEST_') { throw "This must not be published: $($Matches[0])" }

$hash = (Get-FileHash $setup -Algorithm SHA256).Hash.ToLower(); $size = (Get-Item $setup).Length
$json = [ordered]@{ app = 'competent-launcher'; version = $Version; file = $file; size = $size; sha256 = $hash
	changes = @($changes | Select-Object -First 30 | ForEach-Object { [ordered]@{ version = $_.version; date = $_.date; lines = @($_.lines) } }) } | ConvertTo-Json -Depth 6
[IO.File]::WriteAllText("$out\update.json", $json, $utf8)
$key = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes("$here\key\signing-key.dpapi"), $null, 'CurrentUser')
$latin.GetString($key) | & $java "$here\Sign.java" sign "$out\update.json"; if ($LASTEXITCODE) { throw 'Signing failed' }
[Array]::Clear($key, 0, $key.Length)
& $java "$here\Sign.java" verify "$out\update.json" ([IO.File]::ReadAllText("$here\key\public-key.txt").Trim()); if ($LASTEXITCODE) { throw 'The new signature is wrong' }
$notes = ($changes[0].lines | ForEach-Object { "- $_" }) -join "`n"
[IO.File]::WriteAllText("$out\notes.md", "$notes`n`nFor Windows 10 and 11. Needs the [Modrinth App](https://modrinth.com/app). SHA-256 of ${file}: ``$hash```n", $utf8)
"Ready: $out ($([Math]::Round($size / 1MB, 1)) MB, $hash)"
if (!$Publish) { return }

$gh = (Get-Command gh -ErrorAction SilentlyContinue).Source; if (!$gh) { $gh = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\GitHub.cli*" -Recurse -Filter gh.exe | Select-Object -First 1 -ExpandProperty FullName }; if (!$gh) { throw 'GitHub CLI is not installed' }
# the first time there is no repository yet
$ErrorActionPreference = 'Continue'; & $gh api "repos/$repo" --silent 2>$null; $missing = $LASTEXITCODE -ne 0; $ErrorActionPreference = 'Stop'
if ($missing) { & $gh repo create $repo --public --description 'Launcher for Minecraft Java with Modrinth and Competent Client built in'; if ($LASTEXITCODE) { throw 'The repository could not be made' } }
# README and changelog on the page itself. Written with GitHub's no-reply address, so no private one is shown
function Send-Page($name, $path) {
	$body = @{ message = "$name for $Version`n`nCo-Authored-By: Claude <noreply@anthropic.com>"; content = [Convert]::ToBase64String([IO.File]::ReadAllBytes($path)) }
	$body.author = $body.committer = @{ name = 'Compet3nce-Cloud'; email = '370033906+Compet3nce-Cloud@users.noreply.github.com' }
	if (!$missing) { $there = (& $gh api "repos/$repo/contents" --jq ".[] | select(.name==\`"$name\`") | .sha" | Out-String).Trim(); if ($there -match '^[0-9a-f]{40}$') { $body.sha = $there } }
	[IO.File]::WriteAllText("$out\page.json", ($body | ConvertTo-Json), $utf8)
	& $gh api -X PUT "repos/$repo/contents/$name" --input "$out\page.json" --silent; if ($LASTEXITCODE) { throw "$name could not be put on GitHub" }
	Remove-Item "$out\page.json"
}
Send-Page 'README.md' "$out\README.md"; Send-Page 'CHANGELOG.md' "$out\CHANGELOG.md"
# a draft first: the launchers only see it once every file is there
& $gh release create "v$Version" --repo $repo --title "Competent Launcher $Version" --notes-file "$out\notes.md" --draft $setup "$out\update.json" "$out\update.json.sig"; if ($LASTEXITCODE) { throw 'GitHub said no' }
& $gh release edit "v$Version" --repo $repo --draft=false --latest; if ($LASTEXITCODE) { throw 'The draft is there, but it could not be published' }
