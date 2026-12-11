import { formatBytes } from './actionHelpers';

const ADMIN_REGEX = /admin|elevat|privilege|access is denied|unauthorized|requested operation requires|permission|run .* as administrator/i;
const LOCK_REGEX = /locked|being used by another process|in use|running|sharing violation/i;
const PATH_PARSE_REGEX = /failed to parse path|enametoolong|259-character|260|long path|recycle bin could not parse|invalid file path/i;
const MISSING_FILE_REGEX = /no longer exists|enoent|cannot find the file|cannot find the path/i;

/**
 * Generates explicit action status, human-readable reasoning, and an actionable solution
 * for any cleaner, optimizer, network, DNS, scheduler, or system checkpoint step.
 */
export function resolveActionDiagnostics({
  category = 'general',
  name = 'Action',
  success = true,
  actionStatus = '',
  message = '',
  error = '',
  res = null,
  isAdmin = true,
  requiresAdmin = false,
  reverted = false
} = {}) {
  const rawMsg = String(error || message || res?.message || res?.error || res?.details || '').trim();
  const lockedCount = Number(res?.lockedCount || 0);
  const deletedCount = Number(res?.deletedCount || 0);
  const freedSize = Number(res?.freedSize || 0);
  const sampleLocked = Array.isArray(res?.sampleLocked) ? res.sampleLocked : [];

  // Normalize explicit action status
  let finalStatus = actionStatus || res?.actionStatus || '';
  if (!finalStatus) {
    if (res?.status === 'admin_required' || (!success && (!isAdmin && (requiresAdmin || ADMIN_REGEX.test(rawMsg))))) {
      finalStatus = 'ADMIN REQUIRED';
    } else if (!success) {
      finalStatus = 'FAILED';
    } else if (deletedCount > 0 && lockedCount > 0) {
      finalStatus = 'PARTIAL';
    } else if (deletedCount > 0 || freedSize > 0) {
      finalStatus = 'CLEANED';
    } else if (lockedCount > 0 || res?.status === 'locked') {
      finalStatus = 'IN USE / LOCKED';
    } else if (res?.status === 'skipped') {
      finalStatus = 'ALREADY CLEAN';
    } else if (category === 'debloater') {
      finalStatus = reverted ? 'REVERTED' : 'APPLIED';
    } else {
      finalStatus = 'COMPLETED';
    }
  }

  let reasoning = '';
  let solution = '';

  if (finalStatus === 'ADMIN REQUIRED') {
    reasoning = rawMsg
      ? `${rawMsg} Windows UAC blocks standard user tokens from modifying protected HKLM registry policies, services, network interfaces, or system folders.`
      : `Protected Windows operation "${name}" requires Administrator token privileges.`;
    solution = 'Click "ELEVATE ADMIN" below (or RESTART ADMIN in the top bar) to relaunch SkullNeel\'s PC Suite with elevated permissions, then re-run this action.';
  } else if (finalStatus === 'IN USE / LOCKED' || finalStatus === 'PARTIAL') {
    const sampleText = sampleLocked.length > 0 ? ` (including ${sampleLocked.slice(0, 3).join(', ')})` : '';
    if (category === 'browser') {
      reasoning = `Browser cache/database handles${sampleText} are currently locked by background browser processes still running in memory.`;
      solution = 'Close all open browser windows and background tray instances cleanly, then click Clean Now again.';
    } else {
      reasoning = finalStatus === 'PARTIAL'
        ? `Unlocked items were safely deleted, while ${lockedCount.toLocaleString()} remaining file(s)${sampleText} hold active exclusive Windows OS or application handles.`
        : `${lockedCount > 0 ? `${lockedCount.toLocaleString()} item(s)` : 'Files'}${sampleText} are actively locked open by running software or Windows core servicing, so SkullNeel's safe cleaner skipped them to prevent instability.`;
      solution = 'Close background applications holding these temp files, or restart Windows once so OS service handles (e.g. CBS.log / .sys driver logs) are released cleanly.';
    }
  } else if (finalStatus === 'FAILED') {
    if (category === 'checkpoint') {
      reasoning = rawMsg || 'Windows System Protection rejected restore point creation.';
      solution = !isAdmin
        ? 'Relaunch as Administrator and verify System Protection is turned ON for drive C:.'
        : 'Open Windows "Create a restore point", ensure Protection is Enabled for Drive C:, allocate >= 3% disk space, or bypass if Windows enforced a 24-hour snapshot cooldown.';
    } else if (category === 'network' || category === 'dns') {
      reasoning = rawMsg || 'Network interface configuration or Windows DNS/WinSock command could not complete.';
      solution = (!isAdmin && ADMIN_REGEX.test(rawMsg))
        ? 'Relaunch as Administrator so netsh / Set-DnsClientServerAddress can write adapter settings.'
        : 'Confirm your selected physical adapter is connected, disconnect conflicting VPN clients temporarily if overriding DNS, and retry.';
    } else if (category === 'scheduler') {
      reasoning = rawMsg || 'Windows Task Scheduler (schtasks) refused task registration or removal.';
      solution = !isAdmin
        ? 'Relaunch as Administrator to register or remove scheduled maintenance tasks with elevated privileges.'
        : 'Verify the Windows "Task Scheduler" service is running and check the Execution Stream console for exact schtasks output.';
    } else if (PATH_PARSE_REGEX.test(rawMsg)) {
      reasoning = rawMsg;
      solution = 'Windows Recycle Bin cannot accept paths longer than 259 characters when 8.3 short names are disabled on the drive. Switch Delete Mode to "Permanent Delete" for this item, or rename a parent folder to shorten the path.';
    } else if (MISSING_FILE_REGEX.test(rawMsg)) {
      reasoning = rawMsg;
      solution = 'The file or folder was already moved or removed. Click Refresh / Re-Scan to update the list.';
    } else if (LOCK_REGEX.test(rawMsg)) {
      reasoning = rawMsg;
      solution = 'Close the application currently using that file or restart Windows and retry.';
    } else {
      reasoning = rawMsg || `Operation "${name}" returned an unexpected OS/command error.`;
      solution = !isAdmin
        ? 'If this target modifies system-wide files or HKLM registry paths, click ELEVATE ADMIN and retry.'
        : 'Inspect the error detail above (and Execution Console if needed) before retrying.';
    }
  } else if (finalStatus === 'ALREADY CLEAN' || finalStatus === 'SKIPPED') {
    reasoning = rawMsg || `No removable temporary files or pending items were present in "${name}".`;
    solution = 'No action required — this target is already clean.';
  } else if (finalStatus === 'CLEANED') {
    reasoning = rawMsg || `Removed ${deletedCount.toLocaleString()} unlocked item(s), reclaiming ${res?.freedSizeFormatted || formatBytes(freedSize)}.`;
    solution = 'No follow-up needed. Freed disk space is immediately available.';
  } else if (finalStatus === 'APPLIED') {
    reasoning = rawMsg || `"${name}" registry/system configuration written and verified active.`;
    solution = 'Change is active now. Some kernel/network tweaks apply immediately; system-wide policies apply cleanly across new processes or after a reboot.';
  } else if (finalStatus === 'REVERTED') {
    reasoning = rawMsg || `"${name}" restored cleanly back to factory Windows defaults.`;
    solution = 'Default Windows behavior has been restored.';
  } else if (finalStatus === 'BLOCKED') {
    reasoning = rawMsg || `"${name}" has been terminated, locked from launching on disk, and queued in Active Process Guard.`;
    solution = 'The process is prevented from running. If you determine this was a False Positive, use "RE-ENABLE (FALSE POSITIVE)" in Network Lab to restore it.';
  } else if (finalStatus === 'RE-ENABLED' || finalStatus === 'TRUSTED') {
    reasoning = rawMsg || `"${name}" permissions were restored and added to the Verified False Positive allowlist.`;
    solution = 'The application can run and connect normally again, and will appear as NEEDED (TRUSTED FP) in future scans.';
  } else {
    reasoning = rawMsg || `"${name}" executed and verified cleanly.`;
    solution = 'No further action needed.';
  }

  return {
    actionStatus: finalStatus,
    reasoning,
    solution,
    message: rawMsg || reasoning,
    sampleLocked,
    lockedCount,
    lockedSize: Number(res?.lockedSize || 0),
    lockedSizeFormatted: res?.lockedSizeFormatted || formatBytes(res?.lockedSize || 0),
    deletedCount,
    freedSize,
    freedSizeFormatted: res?.freedSizeFormatted || formatBytes(freedSize),
    success: !['FAILED', 'ADMIN REQUIRED'].includes(finalStatus)
  };
}
