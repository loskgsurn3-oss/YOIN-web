import {spawnSync} from 'node:child_process';
import {join} from 'node:path';

// Static PowerShell commands. No credentials are interpolated or passed in argv.
export const credentials=String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try {
 Add-Type -AssemblyName System.Windows.Forms
 Add-Type -AssemblyName System.Drawing
 Add-Type -AssemblyName System.Security
 $folder = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'YOIN'
 $file = Join-Path $folder 'weread.dpapi'
 $scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
 $crypto = [Security.Cryptography.ProtectedData]
 $utf = [Text.Encoding]::UTF8
 if ($env:YOIN_DESKTOP_ACTION -eq 'forget') {
   if ([IO.File]::Exists($file)) {
     $answer = [Windows.Forms.MessageBox]::Show('Forget the saved UID and WeRead key? Your reading data will be kept.','YOIN','YesNo','Question')
     if ($answer -ne 'Yes') { exit 2 }
     [IO.File]::Delete($file)
   }
   [void][Windows.Forms.MessageBox]::Show('No saved credentials remain. Close any running YOIN server to end its session.','YOIN')
   exit 0
 }
 if ([IO.File]::Exists($file)) {
   $plain = $crypto::Unprotect([IO.File]::ReadAllBytes($file),$null,$scope)
   [Console]::Out.Write($utf.GetString($plain))
   exit 0
 }
 [Windows.Forms.Application]::EnableVisualStyles()
 $form = New-Object Windows.Forms.Form
 $form.Text = 'YOIN  /  WeRead'
 $form.ClientSize = New-Object Drawing.Size(460,300)
 $form.StartPosition = 'CenterScreen'
 $form.FormBorderStyle = 'FixedDialog'
 $form.ShowInTaskbar = $true
 $form.Add_Shown({
   $form.TopMost = $true
   $form.Activate()
   [void]$uid.Focus()
   $form.TopMost = $false
 })
 $form.MaximizeBox = $false
 $form.BackColor = [Drawing.Color]::White
 $form.Font = New-Object Drawing.Font('Segoe UI',10)
 function Add-YoinControl($kind,$label,$top,$height) {
   $item = New-Object ("Windows.Forms." + $kind)
   $item.Text = $label
   $item.SetBounds(24,$top,412,$height)
   $form.Controls.Add($item)
   return $item
 }
 $heading = Add-YoinControl Label 'YOIN.   /   READING ROOM' 15 30
 $heading.Font = New-Object Drawing.Font('Segoe UI',13,[Drawing.FontStyle]::Bold)
 $null = Add-YoinControl Label 'Supabase user UID' 54 22
 $uid = Add-YoinControl TextBox '' 77 28
 $null = Add-YoinControl Label 'WeRead API Key' 115 22
 $key = Add-YoinControl TextBox '' 138 28
 $key.UseSystemPasswordChar = $true
 $remember = Add-YoinControl CheckBox 'Remember on this Windows account' 175 30
 $submit = Add-YoinControl Button 'Open YOIN' 222 44
 $submit.FlatStyle = 'Flat'
 $submit.BackColor = [Drawing.Color]::FromArgb(239,158,183)
 $form.AcceptButton = $submit
 $submit.Add_Click({
   if ($uid.Text.Trim() -notmatch '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' -or $key.Text.Trim() -cnotmatch '^wrk-[!-~]+$') {
     [void][Windows.Forms.MessageBox]::Show('Check the UID and WeRead key format.','YOIN')
     return
   }
   $form.DialogResult = 'OK'
 })
 if ($form.ShowDialog() -ne 'OK') { exit 2 }
 $pair = $uid.Text.Trim().ToLowerInvariant() + [char]10 + $key.Text.Trim()
 if ($remember.Checked) {
   [void][IO.Directory]::CreateDirectory($folder)
   $cipher = $crypto::Protect($utf.GetBytes($pair),$null,$scope)
   $temp = Join-Path $folder ([IO.Path]::GetRandomFileName())
   try {
     [IO.File]::WriteAllBytes($temp,$cipher)
     [IO.File]::Move($temp,$file)
   } finally { [IO.File]::Delete($temp) }
 }
 $form.Dispose()
 [Console]::Out.Write($pair)
} catch { exit 1 }
`;

export function desktopLogin(forget=false,run=spawnSync){
 const system=process.env.SystemRoot||'C:\\Windows';
 console.log(forget?'YOIN | Opening credential settings...':'YOIN | Checking saved login or opening sign-in... (3 minute timeout)');
 const result=run(join(system,'System32','WindowsPowerShell','v1.0','powershell.exe'),
  ['-NoLogo','-NoProfile','-STA','-Command',credentials],{
   encoding:'utf8',stdio:['ignore','pipe','pipe'],windowsHide:false,timeout:180000,
   env:{...process.env,YOIN_DESKTOP_ACTION:forget?'forget':'start'}
  });
 if(result.error?.code==='ETIMEDOUT'){
  console.error('Sign-in timed out. Try Start YOIN Console.cmd.');
  throw Error('Timeout');
 }
 if(result.status===2)return null;
 if(result.status!==0)throw Error('Windows credentials unavailable');
 if(forget)return null;
 const [owner,key,extra]=result.stdout.split('\n');
 if(!owner||!key||extra!==undefined)throw Error('Invalid credentials');
 return {owner,key};
}

export const roomURL='http://127.0.0.1:18736/#archive/books';

// Only the constant loopback URL is passed to Windows. No user input or keys.
export function openRoom(run=spawnSync){
 const system=join(process.env.SystemRoot||'C:\Windows','System32');
 const opts={stdio:'ignore',timeout:8000,windowsHide:false};
 const start=run(join(system,'cmd.exe'),['/d','/c','start','""',roomURL],
  {...opts,windowsVerbatimArguments:true});
 if(start.status===0)return true;
 const fallback=run(join(system,'WindowsPowerShell','v1.0','powershell.exe'),
  ['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; Start-Process -FilePath '"+roomURL+"'"],opts);
 return fallback.status===0;
}
