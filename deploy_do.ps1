<#
Bet Operation Manager - DigitalOcean "one command" bootstrap

Objetivo:
- (Opcional) APAGAR droplet(s) existentes (por nome/tag)
- Criar um novo Droplet (Ubuntu)
- Subir o código (tar.gz) via SCP
- Subir o .env (gerado aqui, sem editar nada no servidor)
- Rodar seu script server/update_server.sh (com --reset para zerar o Postgres)

Pré-requisitos no seu PC:
- doctl instalado e autenticado (doctl auth init)
- ssh/scp no PATH (Windows 10/11 normalmente já tem)
- Você deve ter uma chave SSH local (id_ed25519 ou id_rsa)

Exemplo (modo "zera tudo"):
  powershell -ExecutionPolicy Bypass -File .\deploy_do.ps1 -DropletName betapp-prod -Region nyc1 -DestroyAndRecreate

Exemplo (re-deploy no mesmo droplet, sem apagar droplet):
  powershell -ExecutionPolicy Bypass -File .\deploy_do.ps1 -DropletIp 1.2.3.4 -DeployOnly -ResetDb
#>

[CmdletBinding(DefaultParameterSetName='Recreate')]
param(
  [Parameter(ParameterSetName='Recreate')]
  [switch]$DestroyAndRecreate = $true,

  [Parameter(ParameterSetName='DeployOnly')]
  [switch]$DeployOnly,

  # ---- Droplet
  [string]$DropletName = 'betapp-prod',
  [string]$Tag = 'betapp',
  [string]$Region = 'nyc1',
  [string]$Size = 's-1vcpu-1gb',
  [string]$Image = 'ubuntu-22-04-x64',

  # Se você quer só fazer deploy em um IP existente
  [Parameter(ParameterSetName='DeployOnly', Mandatory=$true)]
  [string]$DropletIp,

  # ---- SSH
  [string]$SshPublicKeyPath = "$env:USERPROFILE\.ssh\id_ed25519.pub",
  [string]$SshPrivateKeyPath = "$env:USERPROFILE\.ssh\id_ed25519",

  # ---- App env
  [switch]$ResetDb = $true,
  [string]$CorsOrigin = '*',

  [string]$SeedProfileSlug = 'amaro-maps',
  [string]$SeedProfileName = 'AmaroMaps',

  [string]$SeedAdminEmail = 'AmaroMaps',
  [string]$SeedAdminPassword = 'AmaroMaps0562@',

  [string]$SeedSuperadminEmail = 'superadmin@platform.com',
  [string]$SeedSuperadminPassword,

  [string]$JwtAccessSecret,
  [string]$JwtRefreshSecret
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Assert-FileExists([string]$Path, [string]$Hint) {
  if (-not (Test-Path -LiteralPath $Path)) {
    throw "Arquivo não encontrado: $Path`n$Hint"
  }
}

function Assert-CommandExists([string]$Cmd, [string]$Hint) {
  $c = Get-Command $Cmd -ErrorAction SilentlyContinue
  if (-not $c) {
    throw "Comando não encontrado: $Cmd`n$Hint"
  }
}

function Invoke-DoctlJson([string[]]$Args) {
  $out = & doctl @Args -o json 2>$null
  if ($LASTEXITCODE -ne 0) {
    # tenta rodar novamente, agora deixando stderr aparecer
    & doctl @Args -o json
    throw "Falha ao executar doctl $($Args -join ' ')"
  }
  if (-not $out) { return @() }
  return $out | ConvertFrom-Json
}

function New-RandomHex([int]$Bytes = 32) {
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $data = New-Object byte[] $Bytes
  $rng.GetBytes($data)
  $rng.Dispose()
  return ([System.BitConverter]::ToString($data) -replace '-', '').ToLowerInvariant()
}

function New-RandomAlnum([int]$Bytes = 24, [int]$Len = 24) {
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $data = New-Object byte[] $Bytes
  $rng.GetBytes($data)
  $rng.Dispose()
  $s = [Convert]::ToBase64String($data) -replace '[^a-zA-Z0-9]', ''
  if ($s.Length -lt $Len) { return $s }
  return $s.Substring(0, $Len)
}

function Get-OrCreate-SshKeyFingerprint([string]$PublicKeyPath) {
  Assert-FileExists $PublicKeyPath "Gere uma chave: ssh-keygen -t ed25519 -a 64"
  $pub = (Get-Content -LiteralPath $PublicKeyPath -Raw).Trim()
  if (-not $pub) { throw "Chave pública vazia em: $PublicKeyPath" }

  $keys = Invoke-DoctlJson @('compute','ssh-key','list')
  $match = $keys | Where-Object { $_.public_key -eq $pub }
  if ($match) { return $match[0].fingerprint }

  $name = "betapp-$env:COMPUTERNAME-$(Get-Date -Format 'yyyyMMddHHmmss')"
  # doctl compute ssh-key create <key-name> --public-key "<key contents>"
  $created = Invoke-DoctlJson @('compute','ssh-key','create', $name, '--public-key', $pub)
  return $created[0].fingerprint
}

function Wait-Ssh([string]$Ip) {
  Write-Host "==> Aguardando SSH em $Ip:22..." -ForegroundColor Cyan
  for ($i=0; $i -lt 60; $i++) {
    try {
      $ok = Test-NetConnection -ComputerName $Ip -Port 22 -WarningAction SilentlyContinue
      if ($ok.TcpTestSucceeded) { return }
    } catch {}
    Start-Sleep -Seconds 2
  }
  throw "SSH não respondeu em $Ip:22"
}

# --- sanity checks
Assert-CommandExists doctl "Instale o doctl e rode: doctl auth init" 
Assert-CommandExists ssh  "Instale o OpenSSH Client (Windows Optional Features)" 
Assert-CommandExists scp  "Instale o OpenSSH Client (Windows Optional Features)" 

Assert-FileExists (Join-Path $PSScriptRoot 'server/update_server.sh') "Execute este script na raiz do seu projeto (onde existe server/update_server.sh)."

# valida doctl auth
try {
  [void](Invoke-DoctlJson @('account','get'))
} catch {
  throw "doctl não autenticado. Rode uma vez: doctl auth init"
}

# --- secrets/env
if (-not $JwtAccessSecret)  { $JwtAccessSecret  = New-RandomHex 32 }
if (-not $JwtRefreshSecret) { $JwtRefreshSecret = New-RandomHex 32 }
if (-not $SeedSuperadminPassword) { $SeedSuperadminPassword = New-RandomAlnum 24 24 }

$envContent = @(
  'DATABASE_URL=postgresql://finops:finops@db:5432/finops',
  "JWT_ACCESS_SECRET=$JwtAccessSecret",
  "JWT_REFRESH_SECRET=$JwtRefreshSecret",
  "CORS_ORIGIN=$CorsOrigin",
  "SEED_PROFILE_SLUG=$SeedProfileSlug",
  "SEED_PROFILE_NAME=$SeedProfileName",
  "SEED_ADMIN_EMAIL=$SeedAdminEmail",
  "SEED_ADMIN_PASSWORD=$SeedAdminPassword",
  "SEED_SUPERADMIN_EMAIL=$SeedSuperadminEmail",
  "SEED_SUPERADMIN_PASSWORD=$SeedSuperadminPassword",
  'API_PORT=3001',
  'NEXT_PUBLIC_API_BASE=AUTO'
) -join "`n"

$tmpEnv = Join-Path $env:TEMP "betapp.env"
Set-Content -LiteralPath $tmpEnv -Value $envContent -Encoding ascii

# --- archive
$archiveLocalPath = Join-Path $env:TEMP "betapp_src.tgz"
$archiveRemotePath = "/tmp/betapp_src.tgz"

if (Test-Path $archiveLocalPath) { Remove-Item -Force $archiveLocalPath }

Write-Host "==> Criando pacote do código..." -ForegroundColor Cyan
# usa tar se existir (Windows 10/11 costuma ter). fallback: zip.
$tarCmd = Get-Command tar -ErrorAction SilentlyContinue
if ($tarCmd) {
  & tar -czf $archiveLocalPath --exclude '.git' --exclude 'node_modules' --exclude '.next' --exclude 'dist' --exclude '.turbo' -C $PSScriptRoot .
  if ($LASTEXITCODE -ne 0) { throw "Falha ao criar tar.gz" }
} else {
  $archiveLocalPath = Join-Path $env:TEMP "betapp_src.zip"
  $archiveRemotePath = "/tmp/betapp_src.zip"
  if (Test-Path $archiveLocalPath) { Remove-Item -Force $archiveLocalPath }
  Compress-Archive -Path (Join-Path $PSScriptRoot '*') -DestinationPath $archiveLocalPath -Force
}

# --- droplet create/delete
if ($DeployOnly) {
  $ip = $DropletIp
} else {
  $fingerprint = Get-OrCreate-SshKeyFingerprint -PublicKeyPath $SshPublicKeyPath

  Write-Host "==> Apagando droplet(s) antigos (por nome/tag)..." -ForegroundColor Cyan
  $droplets = Invoke-DoctlJson @('compute','droplet','list')
  $toDelete = @($droplets | Where-Object { $_.name -eq $DropletName -or ($_.tags -contains $Tag) })
  foreach ($d in $toDelete) {
    Write-Host "    Deletando droplet: $($d.name) (ID=$($d.id))" -ForegroundColor Yellow
    & doctl compute droplet delete $d.id -f | Out-Null
  }

  Write-Host "==> Criando droplet novo..." -ForegroundColor Cyan
  # docs: doctl compute droplet create --size --image --region --ssh-keys --tag-name(s) --wait
  & doctl compute droplet create $DropletName --region $Region --size $Size --image $Image --ssh-keys $fingerprint --tag-name $Tag --enable-monitoring --wait | Out-Null

  $dNew = Invoke-DoctlJson @('compute','droplet','list') | Where-Object { $_.name -eq $DropletName } | Select-Object -First 1
  if (-not $dNew) { throw "Não consegui localizar o droplet recém-criado." }
  $ip = $dNew.networks.v4 | Where-Object { $_.type -eq 'public' } | Select-Object -First 1 -ExpandProperty ip_address
  if (-not $ip) { throw "Não consegui obter o IPv4 público do droplet." }
}

Write-Host "==> Droplet IP: $ip" -ForegroundColor Green
Wait-Ssh -Ip $ip

# --- upload
Write-Host "==> Enviando .env e código via SCP..." -ForegroundColor Cyan
$scpArgsBase = @('-o','StrictHostKeyChecking=no')
if (Test-Path $SshPrivateKeyPath) {
  $scpArgsBase += @('-i',$SshPrivateKeyPath)
}
& scp @scpArgsBase $tmpEnv "root@${ip}:/tmp/betapp.env" | Out-Null
& scp @scpArgsBase $archiveLocalPath "root@${ip}:$archiveRemotePath" | Out-Null

# --- remote deploy
Write-Host "==> Rodando deploy remoto (update_server.sh)..." -ForegroundColor Cyan
$sshArgsBase = @('-o','StrictHostKeyChecking=no')
if (Test-Path $SshPrivateKeyPath) {
  $sshArgsBase += @('-i',$SshPrivateKeyPath)
}

$resetFlag = ''
if ($ResetDb) { $resetFlag = '--reset' }

$remote = @"
set -euo pipefail
mkdir -p /root/betapp_upload
rm -rf /root/betapp_upload/*
# extrai o código
if [ -f /tmp/betapp_src.tgz ]; then
  tar -xzf /tmp/betapp_src.tgz -C /root/betapp_upload
elif [ -f /tmp/betapp_src.zip ]; then
  apt-get update -y && apt-get install -y unzip
  unzip -q /tmp/betapp_src.zip -d /root/betapp_upload
else
  echo "ERRO: arquivo de deploy não encontrado em /tmp (tgz/zip)." >&2
  exit 1
fi

mkdir -p /opt/betapp
mv -f /tmp/betapp.env /opt/betapp/.env
chmod +x /root/betapp_upload/server/update_server.sh
cd /root/betapp_upload
BETAPP_DIR=/opt/betapp ./server/update_server.sh $resetFlag
"@

# executa
& ssh @sshArgsBase "root@${ip}" $remote

Write-Host "\n==> PRONTO" -ForegroundColor Green
Write-Host "Web: http://$ip:3000" -ForegroundColor Green
Write-Host "API: http://$ip:3001" -ForegroundColor Green
Write-Host "Admin: $SeedAdminEmail / $SeedAdminPassword" -ForegroundColor Yellow
Write-Host "Superadmin: $SeedSuperadminEmail / $SeedSuperadminPassword" -ForegroundColor Yellow
Write-Host "JWT_ACCESS_SECRET: $JwtAccessSecret" -ForegroundColor DarkGray
Write-Host "JWT_REFRESH_SECRET: $JwtRefreshSecret" -ForegroundColor DarkGray
