import { spawnSync } from 'node:child_process';
import { mkdirSync,readFileSync,writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { privateJson } from './secure-context.mjs';
const output=resolve(process.env.OTKR_ANDROID_OUTPUT || '/tmp/otkr-android-acceptance');
mkdirSync(output,{recursive:true,mode:0o700});
const report={kind:'android-physical',executedAt:new Date().toISOString(),status:'blocked',flows:[],manualChecks:'not-executed'};
function command(binary,args) {
  const result=spawnSync(binary,args,{encoding:'utf8',timeout:180000});
  if (result.error || result.status!==0) throw new Error(binary+' is unavailable or the configured device command failed.');
  return result.stdout.trim();
}
try {
  const path=process.env.OTKR_ANDROID_CONFIG;
  if (!path) throw new Error('Set OTKR_ANDROID_CONFIG to the private local device authorization file.');
  const config=privateJson(path);
  if (config.authorizedForAcceptance!==true || config.physicalDevice!==true || !config.serial) throw new Error('A specifically authorized physical Android device is required.');
  command(config.adbPath || 'adb',['-s',config.serial,'get-state']);
  const get=property=>command(config.adbPath || 'adb',['-s',config.serial,'shell','getprop',property]);
  if (get('ro.kernel.qemu')==='1') throw new Error('An emulator cannot satisfy physical device acceptance.');
  report.device={model:get('ro.product.model'),android:get('ro.build.version.release'),sdk:get('ro.build.version.sdk')};
  const installed=command(config.adbPath || 'adb',['-s',config.serial,'shell','pm','path','com.otkr.app']);
  if (!installed.startsWith('package:')) throw new Error('Install the approved master-based APK first.');
  if (!/^[0-9a-f]{40}$/i.test(config.expectedMasterCommit || '') || !/^[0-9a-f]{64}$/i.test(config.expectedApkSha256 || '')) throw new Error('Record the approved APK digest and its master commit before device acceptance.');
  command('git',['merge-base','--is-ancestor',config.expectedMasterCommit,'master']);
  const apk=resolve(output,'installed-base.apk');
  const remote=installed.split('\n').find(line=>line.endsWith('/base.apk'))?.slice('package:'.length);
  if (!remote) throw new Error('Installed APK identity could not be read.');
  command(config.adbPath || 'adb',['-s',config.serial,'pull',remote,apk]);
  const digest=createHash('sha256').update(readFileSync(apk)).digest('hex');
  if (digest.toLowerCase()!==config.expectedApkSha256.toLowerCase()) throw new Error('Installed APK does not match the approved artifact.');
  report.apk={masterCommit:config.expectedMasterCommit,sha256:digest,identity:'matched'};
  if (process.argv.includes('--run')) {
    if (config.existingSessionAuthorized!==true) throw new Error('Log the authorized test account into the installed app before running flows.');
    command(config.maestroPath || 'maestro',['--version']);
    for (const flow of ['keyboard-back','image-picker-open','poster-share-open']) {
      const result=spawnSync(config.maestroPath || 'maestro',['--device',config.serial,'test','--test-output-dir',output+'/'+flow,resolve('mobile/acceptance/flows/'+flow+'.yaml')],{encoding:'utf8',timeout:180000});
      writeFileSync(output+'/'+flow+'.log',(result.stdout || '')+(result.stderr || ''),{mode:0o600});
      report.flows.push({flow,status:result.status===0?'flow-passed':'failed'});
      if (result.error || result.status!==0) throw new Error('A physical flow failed; review the private device artifacts.');
    }
    report.status='partial-physical-flows-passed';
    report.manualChecks='pending: photo selection/upload, gallery saved image, share recipient confirmation, real login callback, read sync and complete core account flows';
  } else report.status='device-preflight-passed';
} catch(error) { report.reason=error.message; process.exitCode=78; }
writeFileSync(output+'/physical.json',JSON.stringify(report,null,2)+'\n',{mode:0o600});
console.log(report.status.toUpperCase()+': '+(report.reason || report.manualChecks));
console.log('Evidence: '+output+'/physical.json');
