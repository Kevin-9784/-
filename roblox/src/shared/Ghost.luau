-- Best-lap ghost: records the car pose every GHOST_DT seconds and packs it
-- into a compact string (centimetres / milliradians) that fits comfortably in
-- a RemoteEvent and a DataStore value. Playback uses Catmull-Rom splines.

local Ghost = {}

local GHOST_DT = 0.2
Ghost.DT = GHOST_DT

export type Samples = { x: { number }, y: { number }, z: { number }, yaw: { number } }

local Recorder = {}
Recorder.__index = Recorder

function Ghost.recorder()
	return setmetatable({ timer = GHOST_DT, parts = {} }, Recorder)
end

function Recorder:add(dt: number, x: number, y: number, z: number, yaw: number)
	self.timer += dt
	-- the first sample is taken immediately at the start of the lap
	while self.timer >= GHOST_DT do
		self.timer -= GHOST_DT
		table.insert(
			self.parts,
			string.format("%d,%d,%d,%d", math.round(x * 100), math.round(y * 100), math.round(z * 100), math.round(yaw * 1000))
		)
	end
end

function Recorder:encode(): string
	return table.concat(self.parts, ";")
end

function Ghost.decode(s: string): Samples
	local out = { x = {}, y = {}, z = {}, yaw = {} }
	if s == "" then
		return out
	end
	local unwrap = 0
	local prev = nil
	for i, item in string.split(s, ";") do
		local f = string.split(item, ",")
		out.x[i] = (tonumber(f[1]) or 0) / 100
		out.y[i] = (tonumber(f[2]) or 0) / 100
		out.z[i] = (tonumber(f[3]) or 0) / 100
		local yaw = (tonumber(f[4]) or 0) / 1000
		-- keep yaw continuous so interpolation never spins the car
		if prev then
			local d = yaw + unwrap - prev
			unwrap -= math.round(d / (2 * math.pi)) * 2 * math.pi
		end
		out.yaw[i] = yaw + unwrap
		prev = out.yaw[i]
	end
	return out
end

local function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number
	local t2 = t * t
	return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t2 * t)
end

--- Interpolated pose at time t into the lap, or nil past the end.
function Ghost.sample(g: Samples, t: number)
	local n = #g.x
	local f = t / GHOST_DT
	local k = math.floor(f) + 1
	if n < 2 or k < 1 or k + 1 > n then
		return nil
	end
	local u = f - math.floor(f)
	local a, b, c, d = math.max(1, k - 1), k, k + 1, math.min(n, k + 2)
	return {
		x = catmull(g.x[a], g.x[b], g.x[c], g.x[d], u),
		y = catmull(g.y[a], g.y[b], g.y[c], g.y[d], u),
		z = catmull(g.z[a], g.z[b], g.z[c], g.z[d], u),
		yaw = catmull(g.yaw[a], g.yaw[b], g.yaw[c], g.yaw[d], u),
	}
end

return Ghost
