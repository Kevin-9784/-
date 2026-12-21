-- Track-relative world: nearest-centreline queries, surfaces, elevation and
-- walls. Pure Luau (numbers only, metres, Y up) so it runs on the server, the
-- client and in the offline tests alike.

local TrackWorld = {}
TrackWorld.__index = TrackWorld

local SURF = { TRACK = 0, KERB = 1, GRASS = 2, GRAVEL = 3, RUNOFF = 4, PIT = 5 }
TrackWorld.SURF = SURF
local RUNOFF_TO_SURF = { [0] = SURF.GRASS, [1] = SURF.GRAVEL, [2] = SURF.RUNOFF }

-- grip multiplier, rolling drag (g), extra drag per (m/s), bumpiness
TrackWorld.SURFACE_PARAMS = {
	[0] = { name = "track", grip = 1.0, drag = 0.0, vdrag = 0.0, bump = 0.0 },
	[1] = { name = "kerb", grip = 0.93, drag = 0.0, vdrag = 0.0, bump = 1.0 },
	[2] = { name = "grass", grip = 0.55, drag = 0.06, vdrag = 0.0025, bump = 0.35 },
	[3] = { name = "gravel", grip = 0.45, drag = 0.35, vdrag = 0.012, bump = 0.6 },
	[4] = { name = "runoff", grip = 0.96, drag = 0.0, vdrag = 0.0, bump = 0.05 },
	[5] = { name = "pit", grip = 1.0, drag = 0.0, vdrag = 0.0, bump = 0.0 },
}

export type Hit = {
	i: number,
	t: number,
	s: number,
	lat: number,
	y: number,
	tx: number,
	tz: number,
	slope: number,
	vcurv: number,
	wl: number,
	wr: number,
	bl: number,
	br: number,
	surf: number,
}

function TrackWorld.makeHit(): Hit
	return { i = 0, t = 0, s = 0, lat = 0, y = 0, tx = 0, tz = 1, slope = 0, vcurv = 0, wl = 6, wr = 6, bl = 10, br = 10, surf = 0 }
end

local function key(cx: number, cz: number): number
	return cx * 73856093 + cz * 19349663
end

--- data: decoded circuit table from TrackData.get
function TrackWorld.new(data)
	local self = setmetatable({}, TrackWorld)
	local n = data.n
	self.data = data
	self.n = n
	self.ds = data.ds
	self.L = data.length
	self.x, self.y, self.z = data.x, data.y, data.z
	self.wl, self.wr, self.kl, self.kr = data.wl, data.wr, data.kl, data.kr
	self.bl, self.br, self.rl, self.rr = data.bl, data.br, data.rl, data.rr
	local tx, tz, segLen = table.create(n), table.create(n), table.create(n)
	for i = 0, n - 1 do
		local j = (i + 1) % n
		local dx = self.x[j] - self.x[i]
		local dz = self.z[j] - self.z[i]
		local l = math.sqrt(dx * dx + dz * dz)
		if l == 0 then
			l = 1
		end
		tx[i] = dx / l
		tz[i] = dz / l
		segLen[i] = l
	end
	self.tx, self.tz, self.segLen = tx, tz, segLen
	-- slope dy/ds and smoothed vertical curvature d2y/ds2
	local slope, vcurv, raw = table.create(n), table.create(n), table.create(n)
	local ds = self.ds
	for i = 0, n - 1 do
		local a = self.y[(i - 2) % n]
		local b = self.y[i]
		local c = self.y[(i + 2) % n]
		slope[i] = (c - a) / (4 * ds)
		raw[i] = (a - 2 * b + c) / (4 * ds * ds)
	end
	for i = 0, n - 1 do
		local s = 0
		for k = -4, 4 do
			s += raw[(i + k) % n]
		end
		vcurv[i] = s / 9
	end
	self.slope, self.vcurv = slope, vcurv
	-- coarse spatial hash for global lookups
	self.cell = 40
	local grid = {}
	for i = 0, n - 1 do
		local k = key(math.floor(self.x[i] / self.cell), math.floor(self.z[i] / self.cell))
		local arr = grid[k]
		if not arr then
			arr = {}
			grid[k] = arr
		end
		table.insert(arr, i)
	end
	self.grid = grid
	self._q = TrackWorld.makeHit()
	return self
end

--- Nearest centreline segment to (px, pz). With hint >= 0 only nearby
--- segments are searched (continuous tracking); otherwise a global search.
function TrackWorld:locate(px: number, pz: number, hint: number?, out: Hit?, window: number?): Hit
	local n = self.n
	local X, Z, TX, TZ, SL = self.x, self.z, self.tx, self.tz, self.segLen
	local o: Hit = out or TrackWorld.makeHit()
	local h = hint or -1
	local win = window or 14
	local best = math.huge
	local bi, bt = 0, 0
	local function test(i: number)
		local dx = px - X[i]
		local dz = pz - Z[i]
		local t = (dx * TX[i] + dz * TZ[i]) / SL[i]
		if t < 0 then
			t = 0
		elseif t > 1 then
			t = 1
		end
		local ex = dx - TX[i] * t * SL[i]
		local ez = dz - TZ[i] * t * SL[i]
		local d2 = ex * ex + ez * ez
		if d2 < best then
			best = d2
			bi = i
			bt = t
		end
	end
	if h >= 0 then
		for k = -win, win do
			test((h + k) % n)
		end
		-- far from the centreline the hint may be stale: global search
		local lim = math.max(self.bl[bi], self.br[bi]) + 25
		if best > lim * lim then
			return self:locate(px, pz, -1, o)
		end
	else
		local cx = math.floor(px / self.cell)
		local cz = math.floor(pz / self.cell)
		local r = 1
		while r <= 6 and best == math.huge do
			for a = -r, r do
				for b = -r, r do
					local arr = self.grid[key(cx + a, cz + b)]
					if arr then
						for _, i in arr do
							test(i)
							test((i - 1) % n)
						end
					end
				end
			end
			r += 1
		end
		if best == math.huge then
			for i = 0, n - 1 do
				test(i)
			end
		end
	end
	local i = bi
	local j = (i + 1) % n
	local t = bt
	o.i = i
	o.t = t
	o.s = (i + t) * self.ds
	-- lateral offset, positive to the left of the direction of travel
	local dx = px - X[i]
	local dz = pz - Z[i]
	o.lat = dx * TZ[i] - dz * TX[i]
	o.y = self.y[i] + (self.y[j] - self.y[i]) * t
	o.tx = TX[i]
	o.tz = TZ[i]
	o.slope = self.slope[i] + (self.slope[j] - self.slope[i]) * t
	o.vcurv = self.vcurv[i]
	o.wl = self.wl[i] + (self.wl[j] - self.wl[i]) * t
	o.wr = self.wr[i] + (self.wr[j] - self.wr[i]) * t
	o.bl = self.bl[i] + (self.bl[j] - self.bl[i]) * t
	o.br = self.br[i] + (self.br[j] - self.br[i]) * t
	local lat = o.lat
	if lat <= o.wl and lat >= -o.wr then
		o.surf = SURF.TRACK
	elseif lat > 0 then
		o.surf = if lat <= o.wl + self.kl[i] then SURF.KERB else RUNOFF_TO_SURF[self.rl[i]]
	else
		o.surf = if -lat <= o.wr + self.kr[i] then SURF.KERB else RUNOFF_TO_SURF[self.rr[i]]
	end
	return o
end

--- Height of the drivable surface (cross-sections are flat).
function TrackWorld:heightAt(px: number, pz: number, hint: number?): number
	return self:locate(px, pz, hint, self._q).y
end

--- Resolve penetration of the car's corner points into the barriers.
function TrackWorld:collide(car): number
	local q = self._q
	local hit = 0
	for _, c in car:corners() do
		self:locate(c.x, c.z, car.hint, q, 10)
		local pen, nx, nz = 0, 0, 0
		-- left normal of the segment is (tz, -tx)
		if q.lat > q.bl then
			pen = q.lat - q.bl
			nx = -q.tz
			nz = q.tx
		elseif q.lat < -q.br then
			pen = -q.br - q.lat
			nx = q.tz
			nz = -q.tx
		end
		if pen > 0 then
			hit = math.max(hit, car:applyWallContact(c, nx, nz, pen))
		end
	end
	return hit
end

--- Pose on the centreline at distance s (grid slots, resets).
function TrackWorld:poseAt(s: number, lat: number?)
	local n = self.n
	local off = lat or 0
	local f = ((s % self.L) + self.L) % self.L / self.ds
	local i = math.floor(f) % n
	local t = f - math.floor(f)
	local j = (i + 1) % n
	local x = self.x[i] + (self.x[j] - self.x[i]) * t + self.tz[i] * off
	local z = self.z[i] + (self.z[j] - self.z[i]) * t - self.tx[i] * off
	local y = self.y[i] + (self.y[j] - self.y[i]) * t
	local yaw = math.atan2(self.tx[i], self.tz[i])
	return { x = x, y = y, z = z, yaw = yaw, i = i }
end

TrackWorld.EMBANKMENT_SLOPE = 0.7 -- ~35 degrees, used by the circuit builder

--- Ground height used for scenery placement (trees, landmarks) at (px, pz):
--- the circuit's cross-section level out to the barrier (plus `wall`), then
--- the embankment falling away down to `base`.
function TrackWorld:groundAt(px: number, pz: number, base: number, wall: number): number
	local q = self:locate(px, pz, -1, self._q)
	local side = if q.lat > 0 then q.bl else q.br
	local beyond = math.abs(q.lat) - side - wall
	local y = q.y - 0.08
	if beyond > 0 then
		y -= beyond * TrackWorld.EMBANKMENT_SLOPE
	end
	return math.max(base, y)
end

return TrackWorld
