--!nocheck
-- Lap simulation of the Luau car physics driven by the autopilot on every
-- circuit. Run from the repository root:  lune run roblox/tests/lapsim [pace]
local process = require("@lune/process")
local H = require("./harness")

local TrackData = H.shared("TrackData")
local TrackWorld = H.shared("Physics.TrackWorld")
local CarPhysics = H.shared("Physics.CarPhysics")
local Autopilot = H.shared("Autopilot")
local Session = H.shared("Session")
local Format = H.shared("Format")

local pace = tonumber(process.args[1]) or 0.88
local only = process.args[2]
local failures = 0
for _, id in TrackData.ORDER do
	if only and only ~= id then
		continue
	end
	local data = TrackData.get(id)
	local world = TrackWorld.new(data)
	local car = CarPhysics.new(world)
	local g = data.grid[1]
	car:reset({ x = g[1], y = g[2], z = g[3], yaw = g[4] })
	local ap = Autopilot.new(world, car, { pace = pace })
	local laps, bests, messages = {}, 0, {}
	local session = Session.new(world, {
		onLap = function(info)
			table.insert(laps, Format.time(info.time) .. (if info.valid then "" else "*"))
		end,
		onBest = function(rec, ghost)
			bests += 1
			assert(#ghost > 100, "ghost too small")
		end,
		onMessage = function(text)
			messages[text] = (messages[text] or 0) + 1
		end,
	})
	session:startLights()
	car.hold = true
	local dt = 1 / 240
	local t, hits, stuck = 0, 0, 0
	local clock = os.clock()
	while t < 420 and #laps < 2 do
		car:step(dt, ap:control())
		session:update(dt, car)
		t += dt
		if car.impact > 1 then
			hits += 1
		end
		if car:speed() < 3 and t > 12 then
			stuck += 1
		end
	end
	local msg = {}
	for k, v in messages do
		table.insert(msg, k .. " x" .. v)
	end
	local ok = #laps == 2 and stuck == 0
	if not ok then
		failures += 1
	end
	print(string.format("%-12s laps %-22s bests %d | wall hits %4d | stuck %5d | %s | sim %.1fs in %.1fs cpu",
		id, table.concat(laps, " "), bests, hits, stuck, table.concat(msg, ", "), t, os.clock() - clock))
	if bests > 0 then
		assert(session.ghost and #session.ghost.x > 100, "ghost not stored")
	end
end
if failures > 0 then
	process.exit(1)
end
