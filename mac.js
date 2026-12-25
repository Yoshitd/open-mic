// JavaScript for Automation. Each script defines run(argv) and prints a string.

/** Bundle id of the app whose window is right behind ours, for a recording started by clicking in this window. */
export const APP_BEHIND = `function run() {
  ObjC.import('AppKit'); ObjC.import('CoreGraphics');
  var front = $.NSWorkspace.sharedWorkspace.frontmostApplication;
  if (front.isNil()) return '';
  var list = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(1 | 16, 0))) || [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].kCGWindowLayer !== 0 || list[i].kCGWindowOwnerPID === front.processIdentifier) continue;
    var app = $.NSRunningApplication.runningApplicationWithProcessIdentifier(list[i].kCGWindowOwnerPID);
    if (!app.isNil() && !app.bundleIdentifier.isNil()) return ObjC.unwrap(app.bundleIdentifier);
  }
  return '';
}`;

/** Turns the sound down to argv[0] percent of what it is. Prints the volume before and after, or '' when there is nothing to turn down. */
export const TURN_DOWN = `function run(argv) {
  var app = Application.currentApplication(); app.includeStandardAdditions = true;
  var now = app.getVolumeSettings(), low = Math.round(now.outputVolume * argv[0] / 100);
  if (now.outputMuted || !(now.outputVolume > 5)) return '';
  app.setVolume(null, { outputVolume: low });
  return now.outputVolume + ' ' + low;
}`;

/** Puts the volume back to argv[0] if it is still at argv[1]. Somebody who changed it meanwhile keeps their own. */
export const TURN_UP = `function run(argv) {
  var app = Application.currentApplication(); app.includeStandardAdditions = true;
  var now = app.getVolumeSettings();
  if (now.outputMuted || !(Math.abs(now.outputVolume - argv[1]) < 3)) return 'left';
  app.setVolume(null, { outputVolume: Number(argv[0]) });
  return 'back';
}`;

/** 'yes' when key presses are allowed for this app. */
export const MAY_TYPE = `function run() {
  ObjC.import('ApplicationServices');
  return $.AXIsProcessTrusted() ? 'yes' : 'no';
}`;
