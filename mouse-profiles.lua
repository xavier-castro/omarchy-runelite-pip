local keys = { Shift = "Shift_L", Ctrl = "Control_L", Alt = "Alt_L", Space = "space", Escape = "Escape" }
local modifiers = { Shift_L = true, Control_L = true, Alt_L = true }
for letter in ("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"):gmatch(".") do
  keys[letter] = letter:lower()
end
for i = 1, 12 do
  keys["F" .. i] = "F" .. i
end

local state = os.getenv("XDG_STATE_HOME")
if not state or state == "" then state = os.getenv("HOME") .. "/.local/state" end
local path = state .. "/omarchy-runelite-pip/mouse-profiles"

local function active_key(slot)
  local file = io.open(path, "r")
  if not file then return end
  local record = file:read(65)
  file:close()
  if not record or #record > 64 then return end

  local index, fields = record:match("^v1 ([0-3]) (.+)\n$")
  if not index then return end
  local mapped = {}
  for name in (fields .. " "):gmatch("([^ ]*) ") do
    if not keys[name] then return end
    mapped[#mapped + 1] = keys[name]
  end
  if #mapped == 8 then return mapped[tonumber(index) * 2 + slot] end
end

local directory = debug.getinfo(1, "S").source:match("^@(.*/)") or "./"
local helper = (directory .. "mouse-x11.lua"):gsub("'", "'\\''")

-- A native send_key_state tap would also clear a held XWayland modifier.
local function x11(key, action)
  return io.popen("exec luajit '" .. helper .. "' " .. key .. " " .. action, "w")
end

return function(bind, is_runelite_main, mice)
  local taps, held = {}, {}
  local function send(key, state, address)
    if address then
      return hl.dispatch(hl.dsp.send_key_state({ mods = "", key = key, state = state, window = "address:" .. address }))
    end
    if not taps[key] then
      taps[key] = {
        down = hl.dsp.send_key_state({ mods = "", key = key, state = "down" }),
        up = hl.dsp.send_key_state({ mods = "", key = key, state = "up" }),
      }
    end
    return hl.dispatch(taps[key][state])
  end

  local function end_hold(hold)
    if hold.pipe then
      hold.pipe:close()
      hold.pipe = nil
      return { ok = true }
    end
    local window = hl.get_active_window()
    if window and window.address == hold.address then return send(hold.key, "up") end
    return send(hold.key, "up", hold.address)
  end

  hl.on("window.active", function(window)
    for _, hold in pairs(held) do
      if hold.pipe and (not window or window.address ~= hold.address) then
        end_hold(hold)
        -- Consume the pending physical release without sending another key.
        hold.cancelled = true
      end
    end
  end)

  local function press(slot)
    local window = hl.get_active_window()
    if not is_runelite_main(window) then return { ok = false } end
    local key = active_key(slot)
    if not key then return { ok = false } end
    local other = held[3 - slot]
    if other and not other.cancelled and other.key == key then
      held[slot] = other
      return { ok = true, request_release = true }
    end
    local hold = { key = key, address = window.address }
    if window.xwayland and (modifiers[key] or (other and other.pipe)) then
      local pipe = x11(key, modifiers[key] and "hold" or "tap")
      if not pipe then return { ok = false } end
      if not modifiers[key] then
        pipe:close()
        return { ok = true }
      end
      hold.pipe = pipe
    else
      local result = send(key, "down")
      if not result.ok then return result end
      if not modifiers[key] then return send(key, "up") end
    end
    held[slot] = hold
    return { ok = true, request_release = true }
  end

  local function release(slot)
    local hold = held[slot]
    held[slot] = nil
    if hold.cancelled or held[3 - slot] == hold then return { ok = true } end
    return end_hold(hold)
  end

  local function register(button, slot)
    bind(button, "RuneLite: Mouse" .. (slot + 3) .. " profile", function()
      if held[slot] then return release(slot) end
      return press(slot)
    end, {
      auto_consuming = true,
      device = { list = mice },
    })
  end

  register("mouse:275", 1)
  register("mouse:276", 2)
end
