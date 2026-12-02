#!/usr/bin/env bash
# Bounded launch evidence for the requested native macOS architecture. No TCC changes.
set -euo pipefail
python3 - "$@" <<'PY'
import datetime
import json
import os
from pathlib import Path
import platform
import plistlib
import signal
import subprocess
import sys
import time

if len(sys.argv) < 2:
    raise SystemExit('usage: macos-smoke.sh APP_BUNDLE [OUTPUT_DIRECTORY]')
app = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2] if len(sys.argv) > 2 else 'test-results/native-macos').resolve()
out.mkdir(parents=True, exist_ok=True)
expected_arch = sys.argv[3] if len(sys.argv) > 3 else 'arm64'
binary = app / 'Contents/MacOS/design-ex-desktop'
plist_path = app / 'Contents/Info.plist'
if plist_path.is_file():
    with plist_path.open('rb') as stream:
        executable = plistlib.load(stream).get('CFBundleExecutable', '')
    if isinstance(executable, str) and executable and Path(executable).name == executable:
        binary = app / 'Contents/MacOS' / executable
report = {
    'timestamp': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'platform': platform.platform(),
    'architecture': platform.machine(),
    'app': str(app),
    'binary': str(binary),
    'launchAttempted': False,
    'processObserved': False,
    'aliveAfterObservation': False,
    'screenshotCaptured': False,
    'renderVerification': 'Not automatically assessed. A captured screenshot must be inspected separately.',
    'limitations': ['No interaction or native file-dialog test', 'No hardware GPU claim', 'No TCC permissions changed'],
}
owned_pids = set()

def process_ids():
    result = subprocess.run(['/bin/ps', '-axo', 'pid=,command='], text=True, capture_output=True, timeout=3)
    found = []
    for line in result.stdout.splitlines():
        fields = line.strip().split(None, 1)
        if len(fields) == 2 and (fields[1] == str(binary) or fields[1].startswith(str(binary) + ' ')):
            found.append(int(fields[0]))
    return found

try:
    if platform.system() != 'Darwin' or platform.machine() != expected_arch:
        raise RuntimeError('Unexpected macOS runner architecture: ' + platform.machine())
    elif not binary.is_file():
        raise RuntimeError('Built macOS executable is missing')
    elif process_ids():
        raise RuntimeError('The exact test bundle is already running; refusing to reuse or terminate it')
    else:
        report['launchAttempted'] = True
        launched = subprocess.run(['/usr/bin/open', '-n', str(app)], capture_output=True, text=True, timeout=10)
        report['openExitCode'] = launched.returncode
        (out / 'open.log').write_text(launched.stdout + launched.stderr)
        if launched.returncode:
            raise RuntimeError('Launch Services could not open the bundle')
        start = time.monotonic()
        while time.monotonic() - start < 20:
            running = process_ids()
            owned_pids.update(running)
            if running:
                report['processObserved'] = True
                report['pids'] = sorted(owned_pids)
            if report['processObserved'] and not running:
                raise RuntimeError('The application exited during the observation window')
            time.sleep(1)
        report['aliveAfterObservation'] = bool(process_ids())
        report['observationSeconds'] = round(time.monotonic() - start, 2)
        if not report['aliveAfterObservation']:
            raise RuntimeError('No live application process was observed')
        try:
            capture = subprocess.run(['/usr/sbin/screencapture', '-x', str(out / 'desktop.png')], capture_output=True, text=True, timeout=8)
            report['screenshotExitCode'] = capture.returncode
            report['screenshotCaptured'] = capture.returncode == 0 and (out / 'desktop.png').is_file()
            (out / 'screenshot.log').write_text(capture.stdout + capture.stderr)
        except subprocess.TimeoutExpired:
            report['screenshotTimeout'] = True
            (out / 'screenshot.log').write_text('Display capture exceeded the 8-second bound.\n')
        if not report['screenshotCaptured']:
            report['screenshotLimitation'] = 'Display capture unavailable. Only process startup/stability is evidenced; no permission change attempted.'
        predicate = ' OR '.join('processIdentifier == %d' % pid for pid in owned_pids)
        if predicate:
            try:
                logs = subprocess.run(['/usr/bin/log', 'show', '--last', '1m', '--style', 'compact', '--predicate', predicate], capture_output=True, text=True, timeout=8)
                (out / 'application.log').write_text((logs.stdout + logs.stderr)[-150000:])
            except subprocess.TimeoutExpired:
                report['logLimitation'] = 'Bounded log collection timed out.'
except Exception as exc:
    report['error'] = str(exc)
finally:
    # Only terminate exact test-bundle processes observed after our own launch.
    try:
        cleanup_pids = owned_pids.intersection(process_ids())
    except Exception as exc:
        cleanup_pids = set()
        report['cleanupWarning'] = str(exc)
    terminated_pids = []
    for pid in cleanup_pids:
        try:
            os.kill(pid, signal.SIGTERM)
            terminated_pids.append(pid)
        except ProcessLookupError:
            pass
    report['terminatedTestPids'] = sorted(terminated_pids)
    (out / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps(report, ensure_ascii=False))

raise SystemExit(1 if report.get('error') else 0)
PY
