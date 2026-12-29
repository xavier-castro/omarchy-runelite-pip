local keys = { Shift = "Shift_L", Ctrl = "Control_L", Space = "space", Escape = "Escape" }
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

return function(bind, is_runelite_main, mice)
  local taps = {}
  local function register(button, slot)
    bind(button, "RuneLite: Mouse" .. (slot + 3) .. " profile", function()
      if not is_runelite_main(hl.get_active_window()) then return { ok = false } end
      local key = active_key(slot)
      if not key then return { ok = false } end
      if not taps[key] then
        taps[key] = {
          down = hl.dsp.send_key_state({ mods = "", key = key, state = "down" }),
          up = hl.dsp.send_key_state({ mods = "", key = key, state = "up" }),
        }
      end
      local result = hl.dispatch(taps[key].down)
      if not result.ok then return result end
      return hl.dispatch(taps[key].up)
    end, {
      auto_consuming = true,
      device = { list = mice },
    })
  end

  register("mouse:275", 1)
  register("mouse:276", 2)
end
