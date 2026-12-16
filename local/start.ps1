$ErrorActionPreference = 'Stop'
$owner = Read-Host 'Your YOIN Supabase user UUID'
$secret = Read-Host 'WeRead API Key' -AsSecureString
try {
    [System.Net.NetworkCredential]::new('', $secret).Password | node (Join-Path $PSScriptRoot 'weread.mjs') $owner
} finally {
    $secret.Dispose()
}
