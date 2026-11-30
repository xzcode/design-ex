import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nativeClipboard=vi.hoisted(()=>({native:false,writeText:vi.fn(),readText:vi.fn()}));
vi.mock('@tauri-apps/api/core',()=>({invoke:vi.fn(),isTauri:()=>nativeClipboard.native}));
vi.mock('@tauri-apps/plugin-clipboard-manager',()=>({writeText:nativeClipboard.writeText,readText:nativeClipboard.readText}));

beforeEach(()=>{vi.resetModules();vi.clearAllMocks();nativeClipboard.native=false;});
afterEach(()=>vi.unstubAllGlobals());

describe('clipboard authority and fallback',()=>{
 it('surfaces native write/read failures without claiming a usable system copy or reading at startup',async()=>{
  nativeClipboard.native=true;
  nativeClipboard.writeText.mockRejectedValue(new Error('Native clipboard busy'));
  nativeClipboard.readText.mockRejectedValue(new Error('Native clipboard unavailable'));
  const clipboard=await import('../../apps/desktop/src/platform');
  expect(nativeClipboard.readText).not.toHaveBeenCalled();
  await expect(clipboard.writeClipboardText('selection')).rejects.toThrow('Native clipboard busy');
  expect(nativeClipboard.readText).not.toHaveBeenCalled();
  await expect(clipboard.readClipboardText()).rejects.toThrow('Native clipboard unavailable');
  nativeClipboard.writeText.mockResolvedValue(undefined);
  await expect(clipboard.writeClipboardText('selection')).resolves.toEqual({system:true});
 });

 it('uses the explicit browser fallback after a rejected Copy and respects later successful system copies and clears',async()=>{
  const system={writeText:vi.fn().mockRejectedValue(new Error('Permission denied')),readText:vi.fn().mockResolvedValue('stale OS payload')};
  vi.stubGlobal('navigator',{clipboard:system});
  const clipboard=await import('../../apps/desktop/src/platform');
  expect(system.readText).not.toHaveBeenCalled();
  await expect(clipboard.writeClipboardText('app selection')).resolves.toEqual({system:false});
  await expect(clipboard.readClipboardText()).resolves.toBe('app selection');
  expect(system.readText).not.toHaveBeenCalled();

  system.writeText.mockResolvedValue(undefined);
  await expect(clipboard.writeClipboardText('next selection')).resolves.toEqual({system:true});
  system.readText.mockResolvedValue('new external OS text');
  await expect(clipboard.readClipboardText()).resolves.toBe('new external OS text');
  system.readText.mockResolvedValue('');
  await expect(clipboard.readClipboardText()).resolves.toBeNull();
  system.readText.mockRejectedValue(new Error('Read permission denied'));
  await expect(clipboard.readClipboardText()).resolves.toBe('next selection');
 });
});
