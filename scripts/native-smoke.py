#!/usr/bin/env python3
"""Exercise the production Tauri application through Linux WebKit WebDriver.

Run under xvfb-run and dbus-run-session after building the release binary.
No Selenium dependency, test-only application hooks, or mocked native commands.
Official setup: https://v2.tauri.app/develop/tests/webdriver/manual-setup/
Official CI: https://v2.tauri.app/develop/tests/webdriver/ci/
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import platform
import shutil
import signal
import socket
import struct
import subprocess
import tempfile
import time
import traceback
import urllib.error
import urllib.request
import zipfile
import zlib

ELEMENT = "element-6066-11e4-a52e-4f735466cecf"
TEXT = "Native WebKit · 中文 · مرحبا"


class WebDriverError(RuntimeError):
    pass


def wait_until(action, description, timeout=30):
    deadline = time.monotonic() + timeout
    last = None
    while time.monotonic() < deadline:
        try:
            value = action()
            if value:
                return value
        except (WebDriverError, urllib.error.URLError, ConnectionError) as error:
            last = error
        time.sleep(0.2)
    raise AssertionError(f"Timed out waiting for {description}; last error: {last}")


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class Driver:
    def __init__(self, binary, env, output, generation):
        self.session = None
        self.port = free_port()
        native_port = free_port()
        while native_port == self.port:
            native_port = free_port()
        self.base = f"http://127.0.0.1:{self.port}"
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        self.log = (output / f"driver-{generation}.log").open("w")
        self.process = subprocess.Popen(
            [shutil.which("tauri-driver"), "--port", str(self.port),
             "--native-port", str(native_port), "--native-driver", shutil.which("WebKitWebDriver")],
            env=env, stdout=self.log, stderr=subprocess.STDOUT, start_new_session=True,
        )
        try:
            wait_until(self.ready, "tauri-driver HTTP listener", timeout=30)
            result = self.request("POST", "/session", {
                "capabilities": {"alwaysMatch": {
                    "browserName": "wry",
                    "tauri:options": {"application": str(binary)},
                    "unhandledPromptBehavior": "dismiss",
                }},
            }, timeout=75)
            self.session = result["sessionId"]
            self.capabilities = result.get("capabilities", {})
            self.call("POST", "/timeouts", {"script": 30000, "pageLoad": 30000, "implicit": 0})
            try:
                self.call("POST", "/window/rect", {"width": 1440, "height": 940, "x": 0, "y": 0})
            except WebDriverError:
                # Some WebKitGTK versions expose a fixed application window size.
                pass
        except BaseException:
            self.close()
            raise

    def ready(self):
        if self.process.poll() is not None:
            raise AssertionError(f"tauri-driver exited with {self.process.returncode}; see driver log")
        with socket.create_connection(("127.0.0.1", self.port), timeout=0.5):
            status = self.request("GET", "/status", timeout=2)
            return status.get("ready", True)

    def request(self, method, path, payload=None, timeout=35):
        data = None if payload is None else json.dumps(payload).encode()
        request = urllib.request.Request(self.base + path, data=data, method=method,
                                         headers={"Content-Type": "application/json"})
        try:
            with self.opener.open(request, timeout=timeout) as response:
                raw = response.read()
        except urllib.error.HTTPError as error:
            raise WebDriverError(f"{method} {path}: {error.read().decode(errors='replace')}") from error
        result = json.loads(raw) if raw else {}
        # WebDriver protocol errors use a failing HTTP status. A successful
        # execute-script result may legitimately contain an application's
        # `error` field, including our expected native rejection probe.
        return result.get("value", result)

    def call(self, method, path, payload=None, timeout=35):
        return self.request(method, f"/session/{self.session}{path}", payload, timeout)

    def script(self, source, *args):
        return self.call("POST", "/execute/sync", {"script": source, "args": list(args)})

    def async_script(self, source, *args):
        return self.call("POST", "/execute/async", {"script": source, "args": list(args)})

    def invoke(self, command, args=None, allow_error=False):
        result = self.async_script("""
            const command = arguments[0], args = arguments[1], done = arguments[arguments.length-1];
            // A test probe of the actual production IPC bridge; commands are never mocked.
            window.__TAURI_INTERNALS__.invoke(command,args).then(
              value=>done({ok:true,value}), error=>done({ok:false,error:String(error)}));
        """, command, args or {})
        if not result["ok"] and not allow_error:
            raise AssertionError(f"Native command {command} failed: {result.get('error')}")
        return result if allow_error else result.get("value")

    def element(self, selector):
        return self.call("POST", "/element", {"using": "css selector", "value": selector})[ELEMENT]

    def count(self, selector):
        return self.script("return document.querySelectorAll(arguments[0]).length", selector)

    def reveal(self, selector):
        # WebKit's Element Click does not reliably scroll nested inspector panels.
        # Scroll the real control into view, then retain WebDriver click/key input.
        self.script("const e=document.querySelector(arguments[0]);(e.closest('select')||e).scrollIntoView({block:'center',inline:'nearest'})", selector)

    def click(self, selector):
        self.reveal(selector)
        self.call("POST", f"/element/{self.element(selector)}/click", {})

    def edit_action(self, action):
        self.click('[data-testid="edit-menu"]')
        self.click(f'[data-testid="action-{action}"]')

    def fill(self, selector, value):
        self.reveal(selector)
        element = self.element(selector)
        self.call("POST", f"/element/{element}/click", {})
        # WebKitGTK does not reliably release Control at an embedded NULL in
        # Element Send Keys. Release each key explicitly before typing plain text.
        # Avoid /clear: its empty change event is not a normal replacement edit.
        self.call("POST", "/actions", {"actions": [{
            "type": "key", "id": "design-ex-keyboard", "actions": [
                {"type": "keyDown", "value": "\ue009"},
                {"type": "keyDown", "value": "a"},
                {"type": "keyUp", "value": "a"},
                {"type": "keyUp", "value": "\ue009"},
            ],
        }]})
        self.call("DELETE", "/actions")
        self.call("POST", f"/element/{element}/value", {"text": value})
        actual = self.value(selector)
        assert actual == value, f"Native input {selector}: expected {value!r}, received {actual!r}"

    def value(self, selector):
        return self.script("return document.querySelector(arguments[0]).value", selector)

    def frame_barrier(self):
        return self.async_script("""
            const done=arguments[arguments.length-1], start=performance.now(), frames=[];
            let finished=false, frame=0;
            const finish=completed=>{
              if(finished)return;finished=true;clearTimeout(timer);cancelAnimationFrame(frame);
              const canvas=document.querySelector('[data-testid="artwork-canvas"]'),r=canvas?.getBoundingClientRect();
              done({completed,frames,elapsedMs:performance.now()-start,
                visibilityState:document.visibilityState,hasFocus:document.hasFocus(),dpr:devicePixelRatio,
                canvas:canvas?{width:canvas.width,height:canvas.height,x:r.x,y:r.y,cssWidth:r.width,cssHeight:r.height}:null,
                canvasError:document.querySelector('.canvas-error')?.textContent||null});
            };
            const timer=setTimeout(()=>finish(false),4000);
            frame=requestAnimationFrame(time=>{frames.push(time-start);
              frame=requestAnimationFrame(time=>{frames.push(time-start);finish(true);});});
        """)

    def diagnostics(self):
        self.click(".renderer-status")
        result = self.script("""return Object.fromEntries([...document.querySelectorAll('.diagnostic-row')].map(row=>[row.children[0].textContent,row.children[1].textContent]))""")
        self.click(".popover-dismiss")
        return result

    def backend(self, value):
        self.click('[data-testid="settings"]')
        self.click(f'[data-testid="backend-select"] option[value="{value}"]')
        self.click(".popover-dismiss")
        wait_until(lambda: self.count(".canvas-loading") == 0, f"{value} renderer initialization", 60)
        assert self.count(".canvas-error") == 0, self.script("return document.body.innerText")

    def drag(self, x, y, width, height):
        self.call("POST", "/actions", {"actions": [{
            "type": "pointer", "id": "design-ex-mouse", "parameters": {"pointerType": "mouse"},
            "actions": [
                {"type": "pointerMove", "duration": 0, "origin": "viewport", "x": x, "y": y},
                {"type": "pointerDown", "button": 0},
                {"type": "pointerMove", "duration": 250, "origin": "viewport", "x": x+width, "y": y+height},
                {"type": "pointerUp", "button": 0},
            ],
        }]})
        self.call("DELETE", "/actions")

    def draw(self, tool, x, y, width, height):
        self.click(f'[data-testid="tool-{tool}"]')
        rect = self.call("GET", f'/element/{self.element("[data-testid=canvas-viewport]")}/rect')
        self.drag(round(rect["x"]+x), round(rect["y"]+y), width, height)
        wait_until(lambda: self.count(f'[data-testid="layer-{tool}"]') == 1, f"created {tool}")

    def screenshot(self, path, selector=None):
        endpoint = f"/element/{self.element(selector)}/screenshot" if selector else "/screenshot"
        data = base64.b64decode(self.call("GET", endpoint))
        path.write_bytes(data)
        return data

    def window_closed(self):
        try:
            return not self.call("GET", "/window/handles")
        except WebDriverError as error:
            # Closing the final Tauri window can also end its automation session.
            if any(message in str(error).lower() for message in ("no such window", "invalid session id", "disconnected", "not connected")):
                return True
            raise

    def close(self):
        if self.session:
            try:
                self.call("DELETE", "", timeout=5)
            except Exception:
                pass
            self.session = None
        if self.process.poll() is None:
            try:
                # Only the child process group created by this test is terminated.
                os.killpg(self.process.pid, signal.SIGTERM)
                self.process.wait(timeout=5)
            except (ProcessLookupError, subprocess.TimeoutExpired):
                try:
                    os.killpg(self.process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                self.process.wait(timeout=5)
        self.log.close()


def canvas_orange_pixels(png):
    """Count the test shape's orange pixels in a native WebDriver canvas screenshot."""
    assert png[:8] == b"\x89PNG\r\n\x1a\n", "Native screenshot is not PNG"
    cursor, compressed, width, height, channels = 8, bytearray(), 0, 0, 0
    while cursor+12 <= len(png):
        size = struct.unpack_from(">I", png, cursor)[0]
        kind, data = png[cursor+4:cursor+8], png[cursor+8:cursor+8+size]
        if kind == b"IHDR":
            width, height, depth, color, _, _, interlace = struct.unpack(">IIBBBBB", data)
            assert depth == 8 and color in (2, 6) and interlace == 0, "Unsupported screenshot PNG encoding"
            channels = 3 if color == 2 else 4
        elif kind == b"IDAT":
            compressed.extend(data)
        elif kind == b"IEND":
            break
        cursor += 12+size
    raw = zlib.decompress(compressed)
    stride, previous, cursor, count = width*channels, bytearray(width*channels), 0, 0
    digest = hashlib.sha256()
    assert len(raw) == height*(stride+1), "Unexpected screenshot raster length"
    for _ in range(height):
        method = raw[cursor]
        row = bytearray(raw[cursor+1:cursor+1+stride])
        cursor += stride+1
        for x in range(stride):
            left, up = row[x-channels] if x >= channels else 0, previous[x]
            upper_left = previous[x-channels] if x >= channels else 0
            if method == 1:
                value = left
            elif method == 2:
                value = up
            elif method == 3:
                value = (left+up)//2
            elif method == 4:
                p = left+up-upper_left
                distances = (abs(p-left), abs(p-up), abs(p-upper_left))
                value = (left, up, upper_left)[distances.index(min(distances))]
            else:
                assert method == 0, "Invalid PNG filter"
                value = 0
            row[x] = (row[x]+value) & 255
        for x in range(0, stride, channels):
            r, g, b = row[x:x+3]
            if r > 140 and g < 140 and b < 120 and r-g > 40:
                count += 1
        digest.update(row)
        previous = row
    return {"width": width, "height": height, "orangePixels": count, "pixelSha256": digest.hexdigest()}


def validate_recovery(data, output):
    assert data and data[:4] == b"PK\x03\x04", "Native recovery is not an EXDESIGN ZIP"
    (output / "native-recovery.exdesign").write_bytes(data)
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        manifest = json.loads(archive.read("manifest.json"))
        document_bytes = archive.read("document.json")
        document = json.loads(document_bytes)
        assert hashlib.sha256(document_bytes).hexdigest() == manifest["documentSha256"]
        assert document["schemaVersion"] == 11, "Recovery must persist current schema"
        assert manifest["version"] == 1, "M1 retains the EXDESIGN container version"
        nodes = list(document["nodes"].values())
        counts = {kind: sum(node["type"] == kind for node in nodes) for kind in ("ellipse", "text", "raster")}
        assert all(counts.values()), f"Expected edited objects are missing: {counts}"
        assert any(node.get("text") == TEXT for node in nodes), "Unicode text did not reach native recovery"
        images = []
        for asset in manifest["assets"]:
            resource = archive.read(asset["path"])
            descriptor = document["assets"][asset["id"]]
            assert hashlib.sha256(resource).hexdigest() == descriptor["sha256"]
            assert resource.startswith(b"\x89PNG\r\n\x1a\n")
            pixels = canvas_orange_pixels(resource)
            assert pixels["orangePixels"] > 1000, "Raster export did not preserve orange artwork pixels"
            images.append({"bytes": len(resource), **pixels})
        assert images, "Rasterize did not export and preserve a PNG asset"
    return {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "schemaVersion": document["schemaVersion"],
            "pages": len(document["pageIds"]), "nodes": counts, "pngAssets": images}


def latest_recovery(driver, predicate=None, require_m1=True):
    """Wait for this edit sequence, since a status icon may refer to an older write."""
    def read_if_current():
        loaded = driver.invoke("recovery_load")
        if not loaded:
            return None
        data = bytes(loaded)
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            document = json.loads(archive.read("document.json"))
        nodes = list(document["nodes"].values())
        current = any(node.get("text") == TEXT for node in nodes)
        current = current and all(any(node["type"] == kind for node in nodes) for kind in ("raster", "ellipse"))
        return data if (current or not require_m1) and (predicate is None or predicate(document)) else None
    return wait_until(read_if_current, "latest native recovery archive", 30)


def archive_document(data):
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        return json.loads(archive.read("document.json"))


def archived_images(data):
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        manifest = json.loads(archive.read("manifest.json"))
        return sorted(archive.read(asset["path"]) for asset in manifest["assets"])


def exercise_m1(driver, output):
    """Daily-editor flows through production controls and the real OS clipboard.

    The only clipboard reads are the application handlers for the two Paste
    actions below. Neither the test nor startup probes the user's clipboard.
    This display and profile are isolated by the workflow.
    """
    source_bytes = latest_recovery(driver)
    source = archive_document(source_bytes)
    source_ids = set(source["nodes"])
    source_images = archived_images(source_bytes)
    assert len(source["pageIds"]) == 1 and source_images

    driver.edit_action("selectAll")
    driver.click('[data-testid="align-left"]')
    driver.edit_action("copy")
    wait_until(lambda: driver.count(".busy-shield") == 0, "native system clipboard Copy")
    assert driver.count('[role="alert"]') == 0, driver.script("return document.body.innerText")

    # A replacement document cannot access the original editor's node/asset map.
    # Successful Paste therefore exercises the real native clipboard transport.
    driver.click('[data-testid="file-menu"]')
    driver.click('[data-testid="new-document"]')
    wait_until(lambda: driver.count('[data-testid="discard-changes"]') == 1, "new-document confirmation")
    driver.click('[data-testid="discard-changes"]')
    wait_until(lambda: driver.count(".layer-row") == 0 and driver.count('[data-testid="discard-changes"]') == 0,
               "empty replacement document")
    driver.edit_action("pasteInPlace")
    wait_until(lambda: driver.count(".layer-row") == 3 and driver.count(".busy-shield") == 0,
               "native Paste into a different document")
    driver.edit_action("cut")
    wait_until(lambda: driver.count(".layer-row") == 0 and driver.count(".busy-shield") == 0,
               "native Cut after completed clipboard write")
    driver.edit_action("pasteInPlace")
    wait_until(lambda: driver.count(".layer-row") == 3 and driver.count(".busy-shield") == 0,
               "native Paste after Cut")

    driver.click('[data-testid="add-guide-x"]')
    wait_until(lambda: driver.count('[data-testid="guide-position"]') == 1, "new page guide")
    driver.fill('[data-testid="guide-position"]', "96")
    driver.click('[data-testid="tool-select"]')
    driver.click('[data-testid="page-actions-0"]')
    driver.click('[data-testid="action-pageDuplicate"]')
    wait_until(lambda: driver.count(".page-select") == 2, "duplicate page")
    driver.click('[data-testid="undo"]')
    assert driver.count(".page-select") == 1, "Page duplication was not a single undo action"
    driver.click('[data-testid="redo"]')
    wait_until(lambda: driver.count(".page-select") == 2, "redo page duplication")
    driver.click('[data-testid="page-0"]')

    def m1_state(document):
        if document["id"] == source["id"] or len(document["pageIds"]) != 2:
            return False
        for page_id in document["pageIds"]:
            page = document["nodes"][page_id]
            guides = page.get("guides", [])
            if len(page["children"]) != 3 or len(guides) != 1 or guides[0]["axis"] != "x" or guides[0]["position"] != 96:
                return False
        return True

    data = latest_recovery(driver, m1_state)
    document = archive_document(data)
    assert not (source_ids & set(document["nodes"])), "Clipboard paste reused source document node IDs"
    assert archived_images(data) == source_images, "Native clipboard changed the original embedded image bytes"
    pages = [document["nodes"][page_id] for page_id in document["pageIds"]]
    assert pages[0]["guides"][0]["id"] != pages[1]["guides"][0]["id"], "Duplicate page reused a guide ID"
    for page in pages:
        positions = [document["nodes"][node_id]["transform"][4] for node_id in page["children"]]
        assert max(positions)-min(positions) < 0.000001, f"Native align-left did not survive clipboard: {positions}"
    driver.frame_barrier()
    driver.screenshot(output / "native-m1-workbench.png")
    return data, {"systemClipboardAcrossDocuments": True, "cutPasteRoundTrip": True,
                  "originalImageBytesPreserved": True, "freshNodeIds": True, "alignLeftPersisted": True,
                  "guidePersisted": {"axis": "x", "position": 96}, "duplicatedGuideHasNewId": True,
                  "pageDuplicateUndoRedo": True, "schemaVersion": document["schemaVersion"], "pages": len(pages)}


def exercise_m2(driver, output):
    """Real WebKit canvas and inspector actions against a fresh native document."""
    driver.draw("rectangle", 90, 110, 220, 170)
    driver.draw("ellipse", 155, 155, 80, 70)
    source = archive_document(latest_recovery(driver, lambda d: len(d["nodes"][d["pageIds"][0]]["children"]) == 2, require_m1=False))
    driver.edit_action("selectAll")
    driver.click('[data-testid="boolean-subtract"]')
    wait_until(lambda: driver.count('[data-testid="layer-path"]') == 1 and driver.count('[data-testid="layer-rectangle"]') == 0 and driver.count('[data-testid="layer-ellipse"]') == 0,
               "native subtract result")
    def boolean_result(d):
        children = d["nodes"][d["pageIds"][0]]["children"]
        return len(children) == 1 and d["nodes"][children[0]]["type"] == "path"
    data = latest_recovery(driver, boolean_result, require_m1=False)
    doc = archive_document(data)
    path_id = doc["nodes"][doc["pageIds"][0]]["children"][0]
    original_path = doc["nodes"][path_id]["pathData"]
    assert original_path.count("M") == 2, "Subtract must retain the hole contour"
    assert path_id not in source["nodes"], "Boolean result must have fresh identity"
    driver.click('[data-testid="edit-vector-nodes"]')
    wait_until(lambda: driver.count('[data-testid="anchor-0-0"]') == 1, "native path node mode")
    anchor = driver.script("const r=document.querySelector('[data-testid=anchor-0-0]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}")
    driver.drag(round(anchor["x"]), round(anchor["y"]), 13, 21)
    changed = archive_document(latest_recovery(driver, lambda d: boolean_result(d) and d["nodes"][path_id]["pathData"] != original_path, require_m1=False))
    assert changed["nodes"][path_id]["pathData"] != original_path
    driver.click('[data-testid="undo"]')
    latest_recovery(driver, lambda d: boolean_result(d) and d["nodes"][path_id]["pathData"] == original_path, require_m1=False)
    driver.frame_barrier()
    driver.screenshot(output / "native-m2-node-edit.png")
    driver.click('[data-testid="tool-pen"]')
    rect = driver.call("GET", f'/element/{driver.element("[data-testid=canvas-viewport]")}/rect')
    x, y = round(rect["x"]), round(rect["y"])
    driver.drag(x+350, y+120, 0, 0)
    driver.drag(x+415, y+190, 24, -25)
    driver.drag(x+490, y+145, 0, 0)
    wait_until(lambda: driver.count('[data-testid="pen-anchor"]') == 3, "native pen draft")
    driver.click('[data-testid="finish-pen"]')
    wait_until(lambda: driver.count('[data-testid="layer-path"]') == 2, "native cubic pen completion")
    def pen_result(d):
        children = d["nodes"][d["pageIds"][0]]["children"]
        return len(children) == 2 and any(n["type"] == "path" and n["id"] != path_id and "C" in n["pathData"] and not n["pathData"].endswith("Z") for n in d["nodes"].values())
    pen_data = latest_recovery(driver, pen_result, require_m1=False)
    assert pen_result(archive_document(pen_data)), "Pen cubic geometry was not persisted"
    driver.frame_barrier()
    driver.screenshot(output / "native-m2-pen.png")
    driver.click('[data-testid="undo"]')
    latest_recovery(driver, boolean_result, require_m1=False)
    assert driver.count('[role="alert"]') == 0, driver.script("return document.body.innerText")
    return {"booleanHolePersisted": True, "nodeDragPersisted": True,
            "nodeDragUndo": True, "cubicPenPersisted": True, "penUndo": True}


def exercise_m3(driver, output):
    driver.click('[data-testid="layer-path"]')
    driver.click('[data-testid="gradient-kind"] option[value="linear"]')
    def with_gradient(d):
        return any(n.get("fillGradient", {}).get("kind") == "linear" for n in d["nodes"].values())
    latest_recovery(driver, with_gradient, require_m1=False)
    driver.fill('[data-testid="gradient-color-1"]', "#0055ff")
    driver.click('[data-testid="edit-gradient"]')
    wait_until(lambda: driver.count('[data-testid="gradient-handle-end"]') == 1, "native gradient control handle")
    before = archive_document(latest_recovery(driver, lambda d: any(n.get("fillGradient", {}).get("stops", [{}])[-1].get("color") == "#0055ff" for n in d["nodes"].values()), require_m1=False))
    node = next(n for n in before["nodes"].values() if n.get("fillGradient"))
    end = node["fillGradient"]["end"]
    handle = driver.script("const r=document.querySelector('[data-testid=gradient-handle-end]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}")
    driver.drag(round(handle["x"]), round(handle["y"]), -25, 30)
    latest_recovery(driver, lambda d: d["nodes"].get(node["id"],{}).get("fillGradient",{}).get("end") not in (None,end), require_m1=False)
    driver.click('[data-testid="undo"]')
    latest_recovery(driver, lambda d: d["nodes"].get(node["id"],{}).get("fillGradient",{}).get("end") == end, require_m1=False)
    driver.frame_barrier()
    driver.screenshot(output / "native-m3-gradient.png")
    driver.draw("text", 90, 360, 0, 0)
    driver.fill('[data-testid="text-content"]', "M3 Typography")
    driver.click('[data-testid="text-align-center"]')
    driver.fill('[data-testid="text-line-height"]', "1.5")
    driver.click('[data-testid="tool-select"]')
    latest_recovery(driver, lambda d: any(n.get("text") == "M3 Typography" and n.get("paragraphFormat",{}).get("align")=="center" and n.get("paragraphFormat",{}).get("lineHeight")==1.5 for n in d["nodes"].values()), require_m1=False)
    driver.frame_barrier()
    driver.screenshot(output / "native-m3-typography.png")
    assert driver.count('[role="alert"]') == 0, driver.script("return document.body.innerText")
    return {"gradientStopPersisted": True, "gradientHandleUndo": True, "paragraphFormatPersisted": True}


def exercise_m4(driver, output):
    # Start a new isolated design without relying on the M2/M3 artwork.
    driver.click('[data-testid="file-menu"]')
    driver.click('[data-testid="new-document"]')
    wait_until(lambda: driver.count('[data-testid="discard-changes"]') == 1, "new M4 document confirmation")
    driver.click('[data-testid="discard-changes"]')
    wait_until(lambda: driver.count(".layer-row") == 0, "empty M4 document")
    driver.draw("frame", 70, 80, 450, 340)
    driver.draw("rectangle", 120, 140, 90, 60)
    driver.draw("ellipse", 260, 200, 80, 70)
    driver.click('[data-testid="layer-frame"]')
    driver.click('[data-testid="add-auto-layout"]')
    driver.click('[data-testid="layout-horizontal"]')
    driver.fill('[data-testid="layout-gap"]', "20")
    driver.click('[data-testid="layer-frame"]')
    def layout_doc(d):
        frames = [n for n in d["nodes"].values() if n["type"] == "frame" and n.get("layout",{}).get("direction") == "horizontal" and n["layout"]["gap"] == 20]
        return len(frames)==1 and len(frames[0]["children"])==2
    data = latest_recovery(driver, layout_doc, require_m1=False)
    d=archive_document(data)
    f=next(n for n in d["nodes"].values() if n["type"]=="frame")
    a,b=[d["nodes"][id] for id in f["children"]]
    assert a["transform"][4:]==[12,12], "M4 starting padding not applied"
    assert abs(b["transform"][4]-(12+a["width"]+20)) < 1e-5, "M4 gap not applied"
    driver.click('[data-testid="layer-ellipse"]')
    driver.click('[data-testid="layout-size-width"] option[value="fill"]')
    def fill_doc(d):
        n=d["nodes"].get(b["id"],{})
        frame=d["nodes"].get(f["id"],{})
        return n.get("layoutItem",{}).get("width")=="fill" and abs(n["width"]-(frame["width"]-24-a["width"]-20))<1e-5
    latest_recovery(driver, fill_doc, require_m1=False)
    driver.click('[data-testid="layout-earlier"]')
    latest_recovery(driver, lambda d: d["nodes"].get(f["id"],{}).get("children")==[b["id"],a["id"]], require_m1=False)
    driver.click('[data-testid="undo"]')
    latest_recovery(driver, lambda d: d["nodes"].get(f["id"],{}).get("children")==[a["id"],b["id"]], require_m1=False)
    driver.click('[data-testid="layer-frame"]')
    driver.frame_barrier()
    driver.screenshot(output / "native-m4-layout.png")
    assert driver.count('[role="alert"]')==0, driver.script("return document.body.innerText")
    return {"autoLayoutPersisted":True,"fillSizingPersisted":True,"reorderUndo":True}


def exercise_m5(driver, output):
    # Fresh document, no test hook: create a source frame and linked instance
    # using actual production inspector/toolbar actions.
    driver.click('[data-testid="file-menu"]')
    driver.click('[data-testid="new-document"]')
    wait_until(lambda: driver.count('[data-testid="discard-changes"]') == 1, "new M5 document confirmation")
    driver.click('[data-testid="discard-changes"]')
    wait_until(lambda: driver.count(".layer-row") == 0, "empty M5 document")
    driver.draw("frame", 90, 95, 230, 160)
    driver.draw("rectangle", 120, 130, 100, 60)
    driver.click('[data-testid="layer-frame"]')
    driver.click('[data-testid="create-component"]')
    def main_document(d):
        return any(n.get("component") is not None for n in d["nodes"].values())
    d=archive_document(latest_recovery(driver, main_document, require_m1=False))
    master=next(n for n in d["nodes"].values() if n.get("component") is not None)
    assert len(master["children"])==1
    child_id=master["children"][0]
    driver.click('[data-testid="insert-instance"]')
    def linked_document(d):
        return any(n.get("instanceOf")==master["id"] and len(n["children"])==1 for n in d["nodes"].values())
    d=archive_document(latest_recovery(driver, linked_document, require_m1=False))
    instance=next(n for n in d["nodes"].values() if n.get("instanceOf")==master["id"])
    instance_child=instance["children"][0]
    def select(id):
        driver.click('[data-node-id="'+id+'"]')
    select(instance_child)
    driver.fill('[data-testid="fill-hex"]', "#ff6600")
    driver.click('[data-testid="node-name"]')
    latest_recovery(driver, lambda d: d["nodes"].get(instance_child,{}).get("fill")=="#ff6600", require_m1=False)
    select(child_id)
    driver.fill('[data-testid="fill-hex"]', "#336699")
    driver.click('[data-testid="node-name"]')
    d=archive_document(latest_recovery(driver, lambda d: d["nodes"].get(child_id,{}).get("fill")=="#336699", require_m1=False))
    assert d["nodes"][instance_child]["fill"]=="#ff6600" and "fill" in d["nodes"][instance_child]["componentLink"]["overrides"]
    select(instance_child)
    driver.click('[data-testid="reset-override-fill"]')
    latest_recovery(driver, lambda d: d["nodes"].get(instance_child,{}).get("fill")=="#336699", require_m1=False)
    select(master["id"])
    driver.click('[data-testid="design-library-tab"]')
    driver.click('[data-testid="library-variables"]')
    driver.fill('[data-testid="variable-name"]', "Brand")
    driver.fill('[data-testid="variable-value"]', "#112233")
    driver.click('[data-testid="create-variable"]')
    d=archive_document(latest_recovery(driver, lambda d: bool(d.get("designSystem",{}).get("variables")), require_m1=False))
    token=next(iter(d["designSystem"]["variables"]))
    driver.click('[data-testid="bind-fill"] option[value="'+token+'"]')
    latest_recovery(driver, lambda d: d["nodes"].get(instance["id"],{}).get("fill")=="#112233", require_m1=False)
    driver.fill('[data-testid="variable-value-'+token+'"]', "#225588")
    driver.click('[data-testid="library-search"]')
    latest_recovery(driver, lambda d: d["nodes"].get(master["id"],{}).get("fill")=="#225588" and d["nodes"].get(instance["id"],{}).get("fill")=="#225588", require_m1=False)
    driver.frame_barrier()
    driver.screenshot(output / "native-m5-components.png")
    assert driver.count('[role="alert"]')==0, driver.script("return document.body.innerText")
    return {"liveInstancePersisted":True,"instanceOverridePreserved":True,"overrideReset":True,"colorVariablePropagation":True}


def exercise_m7(driver, output):
    driver.click('[data-testid="file-menu"]')
    driver.click('[data-testid="new-document"]')
    wait_until(lambda: driver.count('[data-testid="discard-changes"]') == 1, "new M7 document confirmation")
    driver.click('[data-testid="discard-changes"]')
    wait_until(lambda: driver.count(".layer-row") == 0, "empty M7 document")
    driver.click('[data-testid="mode-pixel"]')
    driver.fill('[data-testid="pixel-new-width"]', "320")
    driver.fill('[data-testid="pixel-new-height"]', "200")
    driver.click('[data-testid="pixel-new-layer"]')
    wait_until(lambda: driver.count('[data-testid="layer-raster"]') == 1, "native pixel layer")
    blank=archive_document(latest_recovery(driver, lambda d: any(n.get("raster",{}).get("pixelWidth")==320 for n in d["nodes"].values()), require_m1=False))
    layer=next(n for n in blank["nodes"].values() if n.get("raster"))
    assert layer["raster"]["tiles"]=={}
    driver.frame_barrier()
    rect=driver.script("const r=document.querySelector('.pixel-layer-outline').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}")
    x=round(rect["x"]+rect["w"]*235/320);y=round(rect["y"]+rect["h"]*.4)
    driver.drag(x,y,round(rect["w"]*45/320),0)
    def painted(d):
        return set(d["nodes"].get(layer["id"],{}).get("raster",{}).get("tiles",{}))=={"0,0","1,0"}
    data=latest_recovery(driver,painted,require_m1=False)
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        document=archive_document(data)
        for id in document["nodes"][layer["id"]]["raster"]["tiles"].values():
            descriptor=document["assets"][id];resource=archive.read("assets/images/"+id+".png")
            assert hashlib.sha256(resource).hexdigest()==descriptor["sha256"]
            assert resource.startswith(bytes([137,80,78,71,13,10,26,10]))
    driver.frame_barrier()
    driver.screenshot(output / "native-m7-pixels.png")
    driver.click('[data-testid="undo"]')
    latest_recovery(driver,lambda d: d["nodes"].get(layer["id"],{}).get("raster",{}).get("tiles")=={},require_m1=False)
    driver.click('[data-testid="redo"]')
    latest_recovery(driver,painted,require_m1=False)
    assert driver.count('[role="alert"]')==0,driver.script("return document.body.innerText")
    return {"sparseLayerPersisted":True,"crossTileBrushPersisted":True,"strokeUndoRedo":True}


def exercise_m8(driver, output):
    data=latest_recovery(driver,lambda d: any(n.get("raster",{}).get("tiles") for n in d["nodes"].values()),require_m1=False)
    original=archive_document(data)
    layer=next(n for n in original["nodes"].values() if n.get("raster"))
    id=layer["id"]
    driver.click('[data-testid="pixel-panel-adjust"]')
    driver.click('[data-testid="effect-invert"]')
    driver.click('[data-testid="effects-apply"]')
    adjusted=archive_document(latest_recovery(driver,lambda d: d["nodes"].get(id,{}).get("imageEffects",{}).get("invert") is True,require_m1=False))
    assert adjusted["nodes"][id]["raster"]==layer["raster"]
    driver.click('[data-testid="mask-reveal-all"]')
    latest_recovery(driver,lambda d: d["nodes"].get(id,{}).get("mask",{}).get("enabled") is True,require_m1=False)
    driver.click('[data-testid="mask-edit"]')
    wait_until(lambda: driver.count('[data-testid="mask-paint-state"]')==1,"native mask target")
    driver.frame_barrier()
    rect=driver.script("const r=document.querySelector('.pixel-layer-outline').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}")
    x=round(rect["x"]+rect["w"]*250/320);y=round(rect["y"]+rect["h"]*.4)
    driver.drag(x,y,round(rect["w"]*20/320),0)
    masked=archive_document(latest_recovery(driver,lambda d: bool(d["nodes"].get(id,{}).get("mask",{}).get("data",{}).get("tiles")),require_m1=False))
    assert masked["nodes"][id]["raster"]==layer["raster"]
    assert masked["nodes"][id]["imageEffects"]==adjusted["nodes"][id]["imageEffects"]
    driver.frame_barrier()
    driver.screenshot(output/"native-m8-mask.png")
    driver.click('[data-testid="undo"]')
    latest_recovery(driver,lambda d: d["nodes"].get(id,{}).get("mask",{}).get("data",{}).get("tiles")=={},require_m1=False)
    driver.click('[data-testid="redo"]')
    latest_recovery(driver,lambda d: bool(d["nodes"].get(id,{}).get("mask",{}).get("data",{}).get("tiles")),require_m1=False)
    assert driver.count('[role="alert"]')==0,driver.script("return document.body.innerText")
    return {"effectsPersisted":True,"sourceTilesUnchanged":True,"maskPaintPersisted":True,"maskUndoRedo":True}


def exercise_m9(driver, output):
    original=archive_document(latest_recovery(driver,lambda d: any(n.get("raster",{}).get("tiles") for n in d["nodes"].values()),require_m1=False))
    layer=next(n for n in original["nodes"].values() if n.get("raster"))
    id=layer["id"]
    driver.click('[data-testid="pixel-panel-photo"]')
    driver.click('[data-testid="photo-embed-source"]')
    latest_recovery(driver,lambda d: d["nodes"][id].get("photo",{}).get("embeddedSource")==layer["raster"],require_m1=False)
    driver.click('[data-testid="photo-add-adjustment"]')
    driver.click('[data-testid="photo-adjustment"] [data-testid="photo-edit-layer"]')
    driver.click('[data-testid="effect-invert"]')
    driver.click('[data-testid="effects-apply"]')
    latest_recovery(driver,lambda d: any(a["effects"]["invert"] for a in d["nodes"][id].get("photo",{}).get("adjustments",[])),require_m1=False)
    driver.click('[data-testid="photo-back"]')
    driver.click('[data-testid="photo-add-retouch"]')
    driver.click('[data-testid="photo-retouch"] [data-testid="photo-edit-layer"]')
    wait_until(lambda: driver.count('[data-testid="retouch-paint-state"]')==1,"native repair layer target")
    driver.click('[data-testid="pixel-tool-brush"]')
    driver.frame_barrier()
    rect=driver.script("const r=document.querySelector('.pixel-layer-outline').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}")
    x=round(rect["x"]+rect["w"]*.25);y=round(rect["y"]+rect["h"]*.6)
    driver.drag(x,y,round(rect["w"]*.15),0)
    def painted(d):
        return any(r["data"]["tiles"] for r in d["nodes"][id].get("photo",{}).get("retouches",[]))
    data=latest_recovery(driver,painted,require_m1=False)
    result=archive_document(data)["nodes"][id]
    assert result["raster"]==layer["raster"]
    assert result["photo"]["embeddedSource"]==layer["raster"]
    assert result["mask"]==layer["mask"]
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        document=archive_document(data)
        for rid in result["photo"]["retouches"][0]["data"]["tiles"].values():
            resource=archive.read("assets/images/"+rid+".png")
            assert hashlib.sha256(resource).hexdigest()==document["assets"][rid]["sha256"]
    driver.frame_barrier()
    driver.screenshot(output/"native-m9-photo.png")
    driver.click('[data-testid="undo"]')
    latest_recovery(driver,lambda d: not painted(d),require_m1=False)
    driver.click('[data-testid="redo"]')
    latest_recovery(driver,painted,require_m1=False)
    assert driver.count('[role="alert"]')==0,driver.script("return document.body.innerText")
    return {"embeddedSourcePersisted":True,"adjustmentLayerPersisted":True,"repairLayerPersisted":True,"sourceAndMaskUnchanged":True,"repairUndoRedo":True}


def m10_png(width, height, rgba):
    """Deterministic sRGB fixture with real PNG checksums; no imaging dependency."""
    def chunk(kind, payload):
        return struct.pack(">I", len(payload)) + kind + payload + struct.pack(">I", zlib.crc32(kind + payload) & 0xffffffff)
    scan = b"".join(b"\0" + rgba[y * width * 4:(y + 1) * width * 4] for y in range(height))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
            + chunk(b"sRGB", b"\x01") + chunk(b"IDAT", zlib.compress(scan)) + chunk(b"IEND", b""))


def m10_fixtures(output):
    orange = bytes([199, 91, 58, 255]) * (32 * 24)
    blue = bytes([20, 60, 180, 255]) * (24 * 16)
    merged = bytearray(96 * 72 * 4)
    for y in range(24):
        merged[((12 + y) * 96 + 8) * 4:((12 + y) * 96 + 40) * 4] = orange[y * 32 * 4:(y + 1) * 32 * 4]
    ora = output / "native-m10-input.ora"
    with zipfile.ZipFile(ora, "w") as archive:
        archive.writestr("mimetype", b"image/openraster", compress_type=zipfile.ZIP_STORED)
        archive.writestr("stack.xml", b'''<?xml version="1.0" encoding="UTF-8"?>
<image version="0.0.3" w="96" h="72" name="Native interchange">
 <stack><stack name="Native isolated group" isolation="isolate" opacity="1" composite-op="svg:src-over">
  <layer name="Hidden blue" src="data/blue.png" x="40" y="20" opacity="0.5" visibility="hidden" composite-op="svg:screen"/>
  <layer name="Editable orange" src="data/orange.png" x="8" y="12" opacity="1" visibility="visible" composite-op="svg:src-over"/>
 </stack></stack>
</image>''', compress_type=zipfile.ZIP_DEFLATED)
        archive.writestr("data/orange.png", m10_png(32, 24, orange))
        archive.writestr("data/blue.png", m10_png(24, 16, blue))
        archive.writestr("mergedimage.png", m10_png(96, 72, bytes(merged)))
        archive.writestr("Thumbnails/thumbnail.png", m10_png(96, 72, bytes(merged)))
    # Independent LittleCMS sRGB matrix profile; PDF ICCBased color exercises
    # the packaged PDF.js color engine as well as its real module worker.
    icc = base64.b64decode("AAACTGxjbXMEQAAAbW50clJHQiBYWVogB+oACwAeABAADAAHYWNzcEFQUEwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPbWAAEAAAAA0y1sY21zAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALZGVzYwAAAQgAAAA2Y3BydAAAAUAAAABMd3RwdAAAAYwAAAAUY2hhZAAAAaAAAAAsclhZWgAAAcwAAAAUYlhZWgAAAeAAAAAUZ1hZWgAAAfQAAAAUclRSQwAAAggAAAAgZ1RSQwAAAggAAAAgYlRSQwAAAggAAAAgY2hybQAAAigAAAAkbWx1YwAAAAAAAAABAAAADGVuVVMAAAAaAAAAHABzAFIARwBCACAAYgB1AGkAbAB0AC0AaQBuAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAADAAAAAcAE4AbwAgAGMAbwBwAHkAcgBpAGcAaAB0ACwAIAB1AHMAZQAgAGYAcgBlAGUAbAB5WFlaIAAAAAAAAPbWAAEAAAAA0y1zZjMyAAAAAAABDEIAAAXe///zJQAAB5MAAP2Q///7of///aIAAAPcAADAblhZWiAAAAAAAABvoAAAOPUAAAOQWFlaIAAAAAAAACSfAAAPhAAAtsNYWVogAAAAAAAAYpcAALeHAAAY2XBhcmEAAAAAAAMAAAACZmYAAPKnAAANWQAAE9AAAApbY2hybQAAAAAAAwAAAACj1wAAVHsAAEzNAACZmgAAJmYAAA9c")
    content = b"/CS0 cs 0.78 0.36 0.23 scn 0 0 48 36 re f\n"
    objects = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
               b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 48 36] /Resources << /ColorSpace << /CS0 [/ICCBased 5 0 R] >> >> /Contents 4 0 R >>",
               b"<< /Length " + str(len(content)).encode() + b" >>\nstream\n" + content + b"endstream",
               b"<< /N 3 /Alternate /DeviceRGB /Length " + str(len(icc)).encode() + b" >>\nstream\n" + icc + b"\nendstream"]
    pdf = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for index, obj in enumerate(objects, 1):
        offsets.append(len(pdf))
        pdf.extend(f"{index} 0 obj\n".encode() + obj + b"\nendobj\n")
    start = len(pdf)
    pdf.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode())
    for offset in offsets[1:]:
        pdf.extend(f"{offset:010d} 00000 n \n".encode())
    pdf.extend(f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n".encode())
    pdf_path = output / "native-m10-input.pdf"
    pdf_path.write_bytes(pdf)
    return ora, pdf_path


def exercise_m10(driver, output):
    """Import actual external bytes through production UI and persist/edit pixels."""
    ora, pdf = m10_fixtures(output)

    def import_file(path):
        driver.call("POST", f'/element/{driver.element("[data-testid=interchange-file-input]")}/value', {"text": str(path)})
        wait_until(lambda: driver.count('[data-testid="confirm-interchange-import"]') == 1, "native interchange options")
        if path.suffix == ".pdf":
            driver.click('[data-testid="pdf-import-dpi"] option[value="144"]')
        driver.click('[data-testid="confirm-interchange-import"]')
        wait_until(lambda: driver.count('[data-testid="discard-changes"]') == 1 or driver.count('[data-testid="conversion-report"]') == 1,
                   "native import conversion or unsaved-work prompt", 60)
        if driver.count('[data-testid="discard-changes"]'):
            driver.click('[data-testid="discard-changes"]')
        wait_until(lambda: driver.count('[data-testid="conversion-report"]') == 1, "native conversion report", 60)
        driver.click('[data-testid="close-conversion-report"]')
        wait_until(lambda: driver.count(".busy-shield") == 0, "native import completion")
        assert driver.count('[role="alert"]') == 0, driver.script("return document.body.innerText")

    import_file(ora)
    data = latest_recovery(driver, lambda d: d["name"] == "native-m10-input" and len([n for n in d["nodes"].values() if n.get("raster")]) == 2, require_m1=False)
    doc = archive_document(data)
    assert doc["schemaVersion"] == 11 and doc["colorSettings"]["workingSpace"] == "srgb"
    group = next(n for n in doc["nodes"].values() if n["name"] == "Native isolated group")
    assert group["isolation"] == "isolate" and len(group["children"]) == 2
    layer = next(n for n in doc["nodes"].values() if n["name"] == "Editable orange")
    hidden = next(n for n in doc["nodes"].values() if n["name"] == "Hidden blue")
    assert layer["transform"][4:] == [8, 12] and layer["raster"]["pixelWidth"] == 32 and layer["raster"]["pixelHeight"] == 24
    assert not hidden["visible"] and hidden["opacity"] == 0.5 and hidden["blendMode"] == "screen"
    assert group["children"] == [layer["id"], hidden["id"]], "ORA layer order was reversed"
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        for asset_id in layer["raster"]["tiles"].values():
            png = archive.read("assets/images/" + asset_id + ".png")
            assert hashlib.sha256(png).hexdigest() == doc["assets"][asset_id]["sha256"]
            assert canvas_orange_pixels(png)["orangePixels"] == 32 * 24
    driver.click('[data-node-id="' + layer["id"] + '"]')
    driver.click('[data-testid="mode-pixel"]')
    driver.click('[data-testid="pixel-panel-paint"]')
    driver.click('[data-testid="pixel-tool-brush"]')
    driver.frame_barrier()
    rect = driver.script("const r=document.querySelector('.pixel-layer-outline').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}")
    driver.drag(round(rect["x"] + rect["w"] * 0.4), round(rect["y"] + rect["h"] * 0.5), round(rect["w"] * 0.2), 0)
    def painted(d):
        return d["nodes"].get(layer["id"], {}).get("raster", {}).get("tiles") != layer["raster"]["tiles"]
    latest_recovery(driver, painted, require_m1=False)
    driver.click('[data-testid="undo"]')
    latest_recovery(driver, lambda d: not painted(d), require_m1=False)
    driver.click('[data-testid="redo"]')
    painted_doc = archive_document(latest_recovery(driver, painted, require_m1=False))
    driver.click('[data-testid="file-menu"]')
    driver.click('[data-testid="color-settings"]')
    driver.click('[data-testid="document-source-profile"] option[value="display-p3"]')
    driver.click('[data-testid="color-settings-close"]')
    changed = archive_document(latest_recovery(driver, lambda d: d.get("colorSettings", {}).get("untaggedProfile") == "display-p3", require_m1=False))
    assert changed["nodes"] == painted_doc["nodes"], "Changing source policy modified existing working pixels"
    driver.click('[data-testid="undo"]')
    latest_recovery(driver, lambda d: d.get("colorSettings", {}).get("untaggedProfile") == "srgb", require_m1=False)
    driver.click('[data-testid="redo"]')
    ora_result = latest_recovery(driver, lambda d: d.get("colorSettings", {}).get("untaggedProfile") == "display-p3", require_m1=False)
    (output / "native-m10-openraster.exdesign").write_bytes(ora_result)
    driver.frame_barrier()
    driver.screenshot(output / "native-m10-openraster.png")

    import_file(pdf)
    def pdf_result(d):
        return d.get("colorSettings", {}).get("source", {}).get("name") == "PDF color spaces (PDF.js)"
    pdf_data = latest_recovery(driver, pdf_result, require_m1=False)
    pdf_doc = archive_document(pdf_data)
    raster = next(n for n in pdf_doc["nodes"].values() if n.get("raster"))
    assert raster["width"] == 64 and raster["height"] == 48
    assert raster["raster"]["pixelWidth"] == 96 and raster["raster"]["pixelHeight"] == 72
    assert pdf_doc["colorSettings"]["source"]["treatment"] == "converted"
    with zipfile.ZipFile(io.BytesIO(pdf_data)) as archive:
        png = archive.read("assets/images/" + next(iter(raster["raster"]["tiles"].values())) + ".png")
        assert canvas_orange_pixels(png)["orangePixels"] == 96 * 72, "Native PDF color rendering lost the ICCBased page appearance"
    (output / "native-m10-pdf.exdesign").write_bytes(pdf_data)
    driver.frame_barrier()
    driver.screenshot(output / "native-m10-pdf.png")
    assert driver.count('[role="alert"]') == 0, driver.script("return document.body.innerText")
    return {"oraLayerOrderAndIsolation": True, "oraHiddenLayerAndBlend": True, "oraEditablePixels": True,
            "importedPixelUndoRedo": True, "sourcePolicyUndoRedo": True, "sourcePolicyKeptPixels": True,
            "nativePdfRendered": True, "pdfIccBasedAppearance": True, "pdfResolutionAndPhysicalSize": True,
            "schemaVersion": pdf_doc["schemaVersion"], "nativeFileDialogs": False}

def exercise_m12(driver, output):
    """Review and apply the production automation UI without a test hook."""
    previous = archive_document(latest_recovery(driver, require_m1=False))
    driver.click('[data-testid="file-menu"]')
    driver.click('[data-testid="open-automation"]')
    driver.click('[data-testid="automation-example"]')
    driver.click('[data-testid="automation-preview"]')
    wait_until(lambda: driver.count('[data-testid="automation-preview-image"]') == 1, "automation preview")
    assert driver.script("return document.querySelector('[data-testid=automation-apply]').disabled")
    assert archive_document(bytes(driver.invoke("recovery_load"))) == previous
    driver.screenshot(output / "native-m12-review.png")
    driver.click('[data-testid="automation-grant-document.create"]')
    driver.click('[data-testid="automation-apply"]')
    wait_until(lambda: driver.count('[data-testid="automation-dialog"]') == 0, "automation applied")
    def created(d):
        return len(d["nodes"]) == len(previous["nodes"]) + 5 and any(n["name"] == "Dashboard" for n in d["nodes"].values())
    applied_bytes = latest_recovery(driver, created, require_m1=False)
    applied = archive_document(applied_bytes)
    assert applied["schemaVersion"] == 11 and applied["assets"] == previous["assets"]
    assert all(applied["nodes"][key] == node for key, node in previous["nodes"].items() if node["type"] != "page")
    driver.click('[data-testid="undo"]')
    latest_recovery(driver, lambda d: d == previous, require_m1=False)
    driver.click('[data-testid="redo"]')
    restored = latest_recovery(driver, lambda d: d == applied, require_m1=False)
    (output / "native-m12-automation.exdesign").write_bytes(restored)
    driver.frame_barrier()
    driver.screenshot(output / "native-m12-automation.png")
    assert driver.count('[role="alert"]') == 0
    return {"previewPreservedRecovery": True, "authorizationRequired": True, "editableObjectsCreated": True, "oneStepUndoRedo": True, "schemaVersion": 11}

def exercise_m13(driver, output):
    """Exercise the real collaboration service from the packaged native UI."""
    import secrets
    bundle = Path(__file__).resolve().parent.parent / "apps/collaboration/dist/server.mjs"
    assert bundle.is_file(), "Build the collaboration service before native smoke"
    key = secrets.token_hex(32)
    previous = archive_document(latest_recovery(driver, require_m1=False))
    origin = "http://127.0.0.1:18473"
    def request(path, access=None):
        req = urllib.request.Request(origin + path, headers={"Authorization": "Bearer " + access} if access else {})
        with urllib.request.urlopen(req, timeout=5) as response:
            return response.read()
    with tempfile.TemporaryDirectory(prefix="design-ex-native-collab-") as storage:
        env = {**os.environ, "DESIGN_EX_COLLAB_CREATE_TOKEN": key, "DESIGN_EX_COLLAB_DATA": storage,
               "DESIGN_EX_COLLAB_HOST": "127.0.0.1", "DESIGN_EX_COLLAB_PORT": "18473",
               "DESIGN_EX_COLLAB_ORIGINS": ""}
        service = subprocess.Popen(["node", str(bundle)], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            wait_until(lambda: service.poll() is None and json.loads(request("/health")).get("status") == "ok", "collaboration service health", 20)
            driver.click('[data-testid="file-menu"]')
            driver.click('[data-testid="open-collaboration"]')
            driver.click('[data-testid="collab-mode-create"]')
            driver.fill('[data-testid="collab-room-name"]', "Native shared document")
            driver.fill('[data-testid="collab-owner-name"]', "Native owner")
            driver.fill('[data-testid="collab-key"]', key)
            driver.click('[data-testid="collab-connect"]')
            wait_until(lambda: driver.count('[data-testid="collab-head"]') == 1, "native collaboration connection", 45)
            room_id = driver.value('[data-testid="collab-connected-id"]')
            access = driver.value('[data-testid="collab-issued-key"]')
            path = "/v1/rooms/" + room_id
            assert archive_document(request(path + "/revisions/1", access)) == previous
            driver.click('[data-testid="collab-close"]')
            driver.fill('[data-testid="document-name"]', "Shared native revision")
            driver.click('[data-testid="tool-select"]')
            updated = archive_document(latest_recovery(driver, lambda d: d["name"] == "Shared native revision", require_m1=False))
            driver.click('[data-testid="file-menu"]')
            driver.click('[data-testid="open-collaboration"]')
            driver.click('[data-testid="collab-publish"]')
            wait_until(lambda: json.loads(request(path, access))["head"] == 2, "native revision publication", 45)
            wait_until(lambda: driver.script("return document.querySelector('[data-testid=collab-base]')?.textContent") == "2", "native base revision")
            assert archive_document(request(path + "/revisions/2", access)) == updated
            driver.click('[data-testid="collab-disconnect"]')
            driver.click('[data-testid="collab-close"]')
            assert driver.count('[role="alert"]') == 0
            return {"nativeSharedArchive": True, "nativePublish": True, "localDocumentPreserved": True, "schemaVersion": updated["schemaVersion"]}
        finally:
            service.terminate()
            try:
                service.wait(timeout=10)
            except subprocess.TimeoutExpired:
                service.kill()
                service.wait()


def exercise_m15(driver, output):
    """Verify real native recovery is cleared after undo to a clean document."""
    driver.click('[data-testid="file-menu"]')
    driver.click('[data-testid="new-document"]')
    if driver.count('[data-testid="discard-changes"]'):
        driver.click('[data-testid="discard-changes"]')
    wait_until(lambda: driver.count('[data-testid="layer-frame"]') == 0 and driver.count('[data-testid="discard-changes"]') == 0, "new clean native document", 30)
    wait_until(lambda: driver.invoke("recovery_load") is None, "new document recovery cleared", 30)
    driver.fill('[data-testid="document-name"]', "M15 temporary recovery")
    driver.click('[data-testid="tool-select"]')
    latest_recovery(driver, lambda d: d["name"] == "M15 temporary recovery", require_m1=False)
    driver.click('[data-testid="undo"]')
    wait_until(lambda: driver.invoke("recovery_load") is None, "obsolete recovery cleared by undo", 30)
    assert driver.count('[role="alert"]') == 0, driver.script("return document.body.innerText")
    return {"nativeCleanUndoClearedRecovery": True, "schemaVersion": 11}


def wait_ready(driver, recovery=False):
    wait_until(lambda: driver.count('[data-testid="canvas-viewport"]') == 1, "native application DOM", 60)
    wait_until(lambda: driver.count(".canvas-loading") == 0, "native CanvasKit startup", 60)
    assert driver.count(".canvas-error") == 0, driver.script("return document.body.innerText")
    identity = driver.script("""return {ua:navigator.userAgent,href:location.href,
      native:!!window.__TAURI_INTERNALS__,testHook:!!window.__DESIGN_EX__,
      canvas:{width:document.querySelector('canvas').width,height:document.querySelector('canvas').height}}""")
    assert identity["native"] and not identity["testHook"], "Expected the production Tauri bridge without test hooks"
    assert "AppleWebKit" in identity["ua"] and "Chrome/" not in identity["ua"], identity
    assert identity["canvas"]["width"] > 100 and identity["canvas"]["height"] > 100
    if recovery:
        wait_until(lambda: driver.count('[data-testid="resume-recovery"]') == 1, "native recovery prompt", 20)
    else:
        assert driver.count('[data-testid="resume-recovery"]') == 0, "Isolated profile unexpectedly has recovery"
    return identity


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", type=Path, help="Built production Linux Tauri executable")
    parser.add_argument("--output", type=Path, default=Path("test-results/native-linux"))
    args = parser.parse_args()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    report = {"status": "running", "platform": platform.platform(), "startedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
              "claims": {"nativeLinuxWebKit": False, "hardwareGPU": False, "nativeWindows": False, "nativeMacOS": False, "nativeFileDialogs": False}}
    driver = None
    started = time.monotonic()
    try:
        assert platform.system() == "Linux", "This smoke test targets Linux WebKitGTK"
        assert os.environ.get("DISPLAY"), "Run with xvfb-run (or an existing isolated display)"
        assert shutil.which("tauri-driver"), "Install tauri-driver with cargo install tauri-driver --locked"
        assert shutil.which("WebKitWebDriver"), "Install the webkit2gtk-driver package"
        binary = args.binary.resolve()
        assert binary.is_file() and os.access(binary, os.X_OK), f"Missing executable: {binary}"
        with binary.open("rb") as executable:
            report["binary"] = {"path": str(binary), "sha256": hashlib.file_digest(executable, "sha256").hexdigest()}
        report["sourceCommit"] = os.environ.get("GITHUB_SHA") or subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
        if shutil.which("pkg-config"):
            version = subprocess.run(["pkg-config", "--modversion", "webkit2gtk-4.1"], capture_output=True, text=True)
            report["webKitGtkVersion"] = version.stdout.strip() if version.returncode == 0 else "unavailable"
        # Only this isolated profile is created, read, and removed. HOME is never changed.
        with tempfile.TemporaryDirectory(prefix="design-ex-native-smoke-") as temporary:
            profile = Path(temporary)
            env = os.environ.copy()
            for variable, folder in [("XDG_DATA_HOME", "data"), ("XDG_CONFIG_HOME", "config"), ("XDG_CACHE_HOME", "cache")]:
                (profile / folder).mkdir(mode=0o700)
                env[variable] = str(profile / folder)
            env.setdefault("GDK_BACKEND", "x11")
            env.setdefault("WEBKIT_DISABLE_DMABUF_RENDERER", "1")
            report["environment"] = {key: env.get(key) for key in ("DISPLAY", "GDK_BACKEND", "LIBGL_ALWAYS_SOFTWARE", "WEBKIT_DISABLE_DMABUF_RENDERER")}
            driver = Driver(binary, env, output, 1)
            report["runtime"] = wait_ready(driver)
            report["capabilities"] = driver.capabilities
            driver.draw("rectangle", 100, 120, 180, 120)
            driver.fill('[data-testid="fill-hex"]', "#c75b3a")
            driver.click('[data-testid="node-name"]')
            driver.click('[data-testid="rasterize"]')
            wait_until(lambda: driver.count('[data-testid="layer-raster"]') == 1, "native raster export and import", 30)
            assert driver.count('[data-testid="layer-rectangle"]') == 0
            driver.draw("ellipse", 350, 120, 120, 120)
            driver.draw("text", 100, 320, 0, 0)
            report["frameBarriers"] = {"beforeTextEdit": driver.frame_barrier()}
            before_text = canvas_orange_pixels(driver.screenshot(output / "native-text-before-edit.png", '[data-testid="artwork-canvas"]'))
            driver.fill('[data-testid="text-content"]', TEXT)
            driver.click('[data-testid="node-name"]')
            report["frameBarriers"]["afterTextEdit"] = driver.frame_barrier()
            driver.click('[data-testid="undo"]')
            assert driver.value('[data-testid="text-content"]') != TEXT, "Text undo did not restore the previous content"
            report["frameBarriers"]["afterUndo"] = driver.frame_barrier()
            driver.click('[data-testid="redo"]')
            assert driver.value('[data-testid="text-content"]') == TEXT, f"Text redo returned {driver.value('[data-testid=text-content]')!r}"
            report["frameBarriers"]["afterRedo"] = driver.frame_barrier()
            after_text = canvas_orange_pixels(driver.screenshot(output / "native-text-after-redo.png", '[data-testid="artwork-canvas"]'))
            report["presentation"] = {"beforeText": before_text, "afterText": after_text,
                                      "editedCanvasChanged": before_text["pixelSha256"] != after_text["pixelSha256"]}
            wait_until(lambda: driver.count(".recovery-status") == 1, "automatic native recovery write", 30)
            data, report["m1"] = exercise_m1(driver, output)
            report["recovery"] = validate_recovery(data, output)
            matches = list((profile / "data").rglob("recovery.exdesign"))
            assert len(matches) == 1 and matches[0].read_bytes() == data, "IPC did not match actual native recovery file"
            report["recovery"]["actualDiskFileMatched"] = True
            driver.invoke("recovery_save", {"bytes": list(data)})
            assert bytes(driver.invoke("recovery_load")) == data
            rejected = driver.invoke("recovery_save", {"bytes": [1, 2, 3]}, allow_error=True)
            assert not rejected["ok"], "Native layer accepted invalid recovery bytes"
            assert bytes(driver.invoke("recovery_load")) == data, "Rejected write changed recovery"
            report["nativeIpc"] = {"saveLoadExact": True, "invalidWriteRejected": True, "validRecoveryPreserved": True}
            png = driver.screenshot(output / "native-canvas.png", '[data-testid="artwork-canvas"]')
            report["canvasPixels"] = canvas_orange_pixels(png)
            assert report["canvasPixels"]["orangePixels"] > 1000, "Native window canvas did not show edited artwork"
            driver.screenshot(output / "native-workbench.png")
            report["renderer"] = driver.diagnostics()
            # Collect a user-triggered redraw even if the edit frame was stale;
            # diagnose before failing so a single native run preserves the evidence.
            driver.click('[data-testid="fit-canvas"]')
            report["frameBarriers"]["afterFit"] = driver.frame_barrier()
            driver.screenshot(output / "native-after-fit.png")
            report["presentation"]["afterFitRenderer"] = driver.diagnostics()
            if not report["presentation"]["editedCanvasChanged"] or not all(item["completed"] for item in report["frameBarriers"].values()):
                try:
                    driver.backend("cpu")
                    report["frameBarriers"]["cpuProbe"] = driver.frame_barrier()
                    driver.screenshot(output / "native-cpu-probe.png")
                    report["presentation"]["cpuRenderer"] = driver.diagnostics()
                except Exception as error:
                    report["presentation"]["cpuProbeError"] = str(error)
                finally:
                    driver.backend("auto")
            # End the native process, then launch another production process against the same isolated profile.
            driver.close()
            driver = Driver(binary, env, output, 2)
            wait_ready(driver, recovery=True)
            driver.click('[data-testid="resume-recovery"]')
            for kind in ("raster", "ellipse", "text"):
                wait_until(lambda kind=kind: driver.count(f'[data-testid="layer-{kind}"]') == 1, f"restored {kind}", 20)
            assert driver.count(".page-select") == 2, "M1 pages did not survive process recovery"
            assert driver.count('[data-testid="guide-position"]') == 1 and driver.value('[data-testid="guide-position"]') == "96", "M1 guide did not survive process recovery"
            report["m1"]["pagesAndGuideRestoredInNewProcess"] = True
            driver.click('[data-testid="layer-text"]')
            assert driver.value('[data-testid="text-content"]') == TEXT
            report["frameBarriers"]["afterProcessRestore"] = driver.frame_barrier()
            driver.screenshot(output / "native-restored.png")
            wait_until(lambda: driver.count(".recovery-status") == 1, "restored recovery settled", 30)
            driver.invoke("recovery_clear")
            assert driver.invoke("recovery_load") is None
            report["nativeIpc"]["clearConfirmed"] = True
            report["recovery"]["newProcessRestorePassed"] = True
            assert driver.count('[role="alert"]') == 0, driver.script("return document.body.innerText")
            # Crash recovery and an explicit Discard have different lifecycles.
            # Create a fresh recoverable edit, then exercise the actual close UI.
            close_name = "Close lifecycle check"
            driver.fill('[data-testid="node-name"]', close_name)
            driver.click('[data-testid="tool-select"]')
            close_recovery = latest_recovery(driver)
            with zipfile.ZipFile(io.BytesIO(close_recovery)) as archive:
                close_document = json.loads(archive.read("document.json"))
            assert any(node.get("name") == close_name for node in close_document["nodes"].values()), "Close test recovery did not contain the fresh edit"
            driver.click(".window-close")
            wait_until(lambda: driver.count('[data-testid="discard-changes"]') == 1, "dirty-close confirmation")
            driver.click('[data-testid="cancel-changes"]')
            wait_until(lambda: driver.count('[data-testid="discard-changes"]') == 0, "cancelled close dialog")
            assert driver.value('[data-testid="node-name"]') == close_name
            assert driver.value('[data-testid="text-content"]') == TEXT
            assert bytes(driver.invoke("recovery_load")) == close_recovery, "Cancel changed recovery bytes"
            report["closeLifecycle"] = {"cancelRetainedDocument": True, "cancelRetainedRecovery": True}
            driver.screenshot(output / "native-close-cancel.png")
            driver.click(".window-close")
            wait_until(lambda: driver.count('[data-testid="discard-changes"]') == 1, "second dirty-close confirmation")
            try:
                driver.click('[data-testid="discard-changes"]')
            except (WebDriverError, urllib.error.URLError, ConnectionError, TimeoutError) as error:
                # The window may disappear before the click response arrives.
                # The independent window/file checks below must still succeed.
                report["closeLifecycle"]["closeResponse"] = str(error)
            wait_until(driver.window_closed, "native window closed after Discard", 20)
            wait_until(lambda: not list((profile / "data").rglob("recovery.exdesign")), "Discard removed native recovery", 20)
            report["closeLifecycle"]["discardClosedWindow"] = True
            report["closeLifecycle"]["discardRemovedRecoveryFile"] = True
            driver.close()
            driver = Driver(binary, env, output, 3)
            wait_ready(driver)
            assert all(driver.count(f'[data-testid="layer-{kind}"]') == 0 for kind in ("raster", "ellipse", "text")), "Discarded work reappeared on launch"
            assert driver.invoke("recovery_load") is None
            report["closeLifecycle"]["nextProcessStartedEmpty"] = True
            driver.screenshot(output / "native-after-discard.png")
            report["m2"] = exercise_m2(driver, output)
            report["m3"] = exercise_m3(driver, output)
            report["m4"] = exercise_m4(driver, output)
            report["m5"] = exercise_m5(driver, output)
            report["m7"] = exercise_m7(driver, output)
            report["m8"] = exercise_m8(driver, output)
            report["m9"] = exercise_m9(driver, output)
            report["m10"] = exercise_m10(driver, output)
            report["m12"] = exercise_m12(driver, output)
            report["m13"] = exercise_m13(driver, output)
            report["m15"] = exercise_m15(driver, output)
            assert all(item["completed"] for item in report["frameBarriers"].values()), "Native requestAnimationFrame failed the bounded two-frame liveness check"
            assert report["presentation"]["editedCanvasChanged"], "Native canvas pixels stayed unchanged after text edit and redo; inspect fit/CPU diagnostic captures"
            report["claims"]["nativeLinuxWebKit"] = True
            report["status"] = "passed"
            driver.close()
            driver = None
    except BaseException as error:
        report["status"] = "failed"
        report["error"] = str(error)
        report["traceback"] = traceback.format_exc()
        if driver:
            try:
                driver.screenshot(output / "native-failure.png")
                report["failureText"] = driver.script("return document.body.innerText").strip()[:8000]
            except Exception:
                pass
    finally:
        if driver:
            driver.close()
        report["durationSeconds"] = round(time.monotonic()-started, 3)
        (output / "native-smoke.json").write_text(json.dumps(report, indent=2, ensure_ascii=False)+"\n")
        print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0 if report["status"] == "passed" else 1


if __name__ == "__main__":
    raise SystemExit(main())
