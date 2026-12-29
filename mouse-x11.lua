-- Hyprland clears its synthetic modifier mask after every send_key_state.
-- XTEST keeps the mask set for clicks in RuneLite's XWayland window.
local ffi = require("ffi")
ffi.cdef[[
  void *XOpenDisplay(const char *);
  unsigned long XStringToKeysym(const char *);
  unsigned char XKeysymToKeycode(void *, unsigned long);
  int XTestFakeKeyEvent(void *, unsigned int, int, unsigned long);
  int XFlush(void *);
  int XCloseDisplay(void *);
]]
local x, test = ffi.load("X11"), ffi.load("Xtst")
local display = x.XOpenDisplay(nil)
if display == nil then os.exit(1) end

local code = x.XKeysymToKeycode(display, x.XStringToKeysym(arg[1]))
if code == 0 then os.exit(1) end
test.XTestFakeKeyEvent(display, code, 1, 0)
x.XFlush(display)
-- The binding closes stdin on release, focus loss or compositor shutdown.
if arg[2] == "hold" then io.read() end
test.XTestFakeKeyEvent(display, code, 0, 0)
x.XCloseDisplay(display)
