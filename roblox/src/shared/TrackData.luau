-- Loads and decodes the circuit data modules in Tracks/ (generated from the
-- Blender build by roblox/tools/export_tracks.py).
--
-- Decoded arrays are 0-based: sample i lives at t[i] for i = 0 .. n-1, the
-- same indexing as the original JavaScript, so ports stay line-for-line.
-- All distances are metres in a Y-up frame (x, y, z); the game converts to
-- studs only when it places things in the Workspace.

local Tracks = script.Parent:WaitForChild("Tracks")

local MODULES = {
	["albert-park"] = "AlbertPark",
	monza = "Monza",
	cota = "Cota",
	spa = "Spa",
}

local TrackData = {}
TrackData.ORDER = { "albert-park", "monza", "cota", "spa" }

local cache = {}

local function decodeNumbers(s: string, scale: number, n: number): { [number]: number }
	local parts = string.split(s, ",")
	assert(#parts == n, "track array has the wrong length")
	local out = table.create(n)
	for i = 1, n do
		out[i - 1] = (tonumber(parts[i]) :: number) / scale
	end
	return out
end

local function decodeDigits(s: string, n: number): { [number]: number }
	assert(#s == n, "track digit array has the wrong length")
	local out = table.create(n)
	for i = 1, n do
		out[i - 1] = string.byte(s, i) - 48
	end
	return out
end

local function decodeTrees(s: string)
	local trees = {}
	if s == "" then
		return trees
	end
	for _, item in string.split(s, ";") do
		local f = string.split(item, ",")
		table.insert(trees, {
			x = (tonumber(f[1]) :: number) / 10,
			z = (tonumber(f[2]) :: number) / 10,
			scale = (tonumber(f[3]) :: number) / 100,
			rot = (tonumber(f[4]) :: number) / 100,
			kind = tonumber(f[5]) :: number,
		})
	end
	return trees
end

function TrackData.has(id: string): boolean
	return MODULES[id] ~= nil
end

--- Returns the decoded circuit table for `id` (cached).
function TrackData.get(id: string)
	if cache[id] then
		return cache[id]
	end
	local name = MODULES[id]
	assert(name, "unknown circuit " .. tostring(id))
	local raw = require(Tracks:WaitForChild(name))
	local n = raw.n
	local d = {}
	for k, v in raw do
		d[k] = v
	end
	for _, key in { "x", "y", "z", "wl", "wr", "kl", "kr", "bl", "br" } do
		d[key] = decodeNumbers(raw[key], 100, n)
	end
	d.rl = decodeDigits(raw.rl, n)
	d.rr = decodeDigits(raw.rr, n)
	d.trees = decodeTrees(raw.trees)
	cache[id] = d
	return d
end

return TrackData
