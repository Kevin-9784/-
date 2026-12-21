--!nocheck
-- Build scenery offline and dump its parts as JSON for tests/preview.html.
--   lune run roblox/tests/dump circuit <id> <out.json>
--   lune run roblox/tests/dump car <out.json>
--   lune run roblox/tests/dump hub <out.json>
local fs = require("@lune/fs")
local serde = require("@lune/serde")
local process = require("@lune/process")
local H = require("./harness")
local roblox = require("@lune/roblox")
local CFrame = roblox.CFrame

local what = process.args[1]
local out
local t0 = os.clock()
if what == "circuit" then
	local id = process.args[2]
	out = process.args[3]
	local TrackData = H.shared("TrackData")
	local TrackWorld = H.shared("Physics.TrackWorld")
	local CircuitBuilder = H.shared("Build.CircuitBuilder")
	local data = TrackData.get(id)
	local world = TrackWorld.new(data)
	local res = CircuitBuilder.build(data, world, {})
	local counts = {}
	for _, f in res.model:GetChildren() do
		counts[f.Name] = #f:GetChildren()
	end
	print(id, "parts", res.parts, serde.encode("json", counts), string.format("%.2fs", os.clock() - t0))
	local Config = H.shared("Config")
	local parts = H.dumpParts(res.model)
	local track = {}
	for i = 0, data.n - 1, 2 do
		table.insert(track, { data.x[i], data.y[i], data.z[i] })
	end
	fs.writeFile(out, serde.encode("json", {
		parts = parts,
		origin = { Config.CIRCUIT_ORIGIN.X, Config.CIRCUIT_ORIGIN.Y, Config.CIRCUIT_ORIGIN.Z },
		S = Config.STUDS_PER_METER,
		grid = data.grid[1],
		track = track,
		ds = data.ds * 2,
	}))
elseif what == "car" then
	out = process.args[2]
	local Config = H.shared("Config")
	local CarModel = H.shared("Build.CarModel")
	local car = CarModel.build(Config.Liveries[1])
	car:setPose(CFrame.new(0, 0, 0), 0.25, { 0.3, 0.3, 0.3, 0.3 })
	fs.writeFile(out, serde.encode("json", { parts = H.dumpParts(car.model) }))
	print("car parts", #car.model:GetDescendants())
elseif what == "hub" then
	out = process.args[2]
	local HubBuilder = H.shared("Build.HubBuilder")
	local hub = HubBuilder.build(H.workspace)
	fs.writeFile(out, serde.encode("json", { parts = H.dumpParts(hub.model) }))
	print("hub parts", #hub.model:GetDescendants())
end
