-- Builds a circuit out of primitive parts from its centreline data.
--
-- Runs on the client that drives (circuits are local scenery; the car
-- physics never touches Roblox collisions). Geometry mirrors the Blender
-- build: asphalt with white edge lines, red/white kerbs, grass/gravel/asphalt
-- run-off, concrete/armco/tyre barriers, embankments down to the ground,
-- pit building, grandstands, start gantry with lights, landmarks and trees.
--
-- All placement is computed in metres in the physics frame and converted to
-- studs at the end: world = Config.CIRCUIT_ORIGIN + metres * STUDS_PER_METER.

local Config = require(script.Parent.Parent.Config)
local Parts = require(script.Parent.Parts)
local TrackWorld = require(script.Parent.Parent.Physics.TrackWorld)

local S = Config.STUDS_PER_METER
local ORIGIN = Config.CIRCUIT_ORIGIN
local UP = Vector3.yAxis

local CircuitBuilder = {}

local LINE_W = 0.2 -- white edge line width (m)
local KERB_H = 0.03
local SLOPE = TrackWorld.EMBANKMENT_SLOPE

local COLORS = {
	asphalt = Color3.fromRGB(62, 64, 68),
	runoffAsphalt = Color3.fromRGB(92, 96, 104),
	line = Color3.fromRGB(236, 236, 236),
	kerbRed = Color3.fromRGB(205, 32, 32),
	kerbWhite = Color3.fromRGB(240, 240, 240),
	gravel = Color3.fromRGB(196, 178, 140),
	concrete = Color3.fromRGB(206, 206, 200),
	armco = Color3.fromRGB(170, 175, 182),
	tyre = Color3.fromRGB(28, 28, 30),
	tyreBelt = Color3.fromRGB(30, 64, 160),
	pitLane = Color3.fromRGB(74, 76, 80),
	garageDoor = Color3.fromRGB(52, 55, 60),
	glass = Color3.fromRGB(92, 120, 140),
	roof = Color3.fromRGB(225, 226, 228),
	trunk = Color3.fromRGB(96, 72, 52),
	water = Color3.fromRGB(34, 84, 110),
	gantry = Color3.fromRGB(30, 30, 34),
	lightOff = Color3.fromRGB(40, 8, 8),
}

local GRASS = {
	lush = Color3.fromRGB(78, 128, 58),
	dry = Color3.fromRGB(146, 140, 84),
}

local CROWD = {
	Color3.fromRGB(200, 40, 40),
	Color3.fromRGB(240, 200, 40),
	Color3.fromRGB(40, 90, 200),
	Color3.fromRGB(235, 235, 235),
	Color3.fromRGB(30, 150, 80),
	Color3.fromRGB(240, 120, 30),
}

-- metres in the physics frame -> world studs
local function W(p: Vector3): Vector3
	return ORIGIN + p * S
end

type Ctx = {
	data: any,
	world: any,
	n: number,
	model: Model,
	folders: { [string]: Folder },
	count: number,
	onProgress: ((number, string) -> ())?,
	yield: boolean,
	base: number,
	grass: Color3,
	stage: string,
	progress: number,
}

local function folder(ctx: Ctx, name: string): Folder
	local f = ctx.folders[name]
	if not f then
		f = Instance.new("Folder")
		f.Name = name
		f.Parent = ctx.model
		ctx.folders[name] = f
	end
	return f
end

local function tick(ctx: Ctx)
	ctx.count += 1
	if ctx.yield and ctx.count % 500 == 0 then
		if ctx.onProgress then
			ctx.onProgress(ctx.progress, ctx.stage)
		end
		task.wait()
	end
end

local function stage(ctx: Ctx, name: string, progress: number)
	ctx.stage = name
	ctx.progress = progress
	if ctx.onProgress then
		ctx.onProgress(progress, name)
	end
	if ctx.yield then
		task.wait()
	end
end

-- generic part in world-studs space from a metre-space frame and size
local function put(ctx: Ctx, f: string, className: string, cf: CFrame, size: Vector3, props: { [string]: any })
	local p = table.clone(props)
	p.CFrame = cf
	p.Size = size * S
	local part = Parts.make(className, p, folder(ctx, f))
	tick(ctx)
	return part
end

-- metre-space frame (position in metres) -> world CFrame in studs
local function frame(pos: Vector3, right: Vector3, up: Vector3, back: Vector3): CFrame
	return CFrame.fromMatrix(W(pos), right, up, back)
end

local function P(ctx: Ctx, i: number): Vector3
	local d = ctx.data
	i %= ctx.n
	return Vector3.new(d.x[i], d.y[i], d.z[i])
end

local function heading(ctx: Ctx, i: number): number
	local w = ctx.world
	i %= ctx.n
	return math.atan2(w.tx[i], w.tz[i])
end

local function angleDiff(a: number, b: number): number
	local d = b - a
	return math.abs(math.atan2(math.sin(d), math.cos(d)))
end

-- Split the closed centreline into runs of samples [i0, i0 + k] that can be
-- drawn as one straight block. `ok(i0, j)` says whether sample j may still
-- join the run that starts at i0.
local function segments(ctx: Ctx, maxK: number, ok: (number, number) -> boolean, first: number?, count: number?)
	local out = {}
	local start = first or 0
	local total = count or ctx.n
	local i = 0
	while i < total do
		local k = 1
		while k < maxK and i + k < total and ok(start + i, start + i + k + 1) do
			k += 1
		end
		table.insert(out, { i0 = start + i, k = k })
		i += k
	end
	return out
end

local MAX_TURN = math.rad(1.3)

local function straightEnough(ctx: Ctx, i0: number, j: number): boolean
	local h0 = heading(ctx, i0)
	if angleDiff(h0, heading(ctx, j - 1)) > MAX_TURN then
		return false
	end
	local w = ctx.world
	return math.abs(w.slope[j % ctx.n] - w.slope[i0 % ctx.n]) < 0.006
end

-- frame of the run from sample i0 to i1 (3D direction with pitch)
local function runFrame(ctx: Ctx, i0: number, i1: number)
	local a, b = P(ctx, i0), P(ctx, i1)
	local f = b - a
	local len = f.Magnitude
	f = f.Unit
	local hor = Vector3.new(f.X, 0, f.Z).Unit
	local left = Vector3.new(hor.Z, 0, -hor.X)
	local right = -left
	local back = -f
	local up = back:Cross(right)
	return a, b, len, f, left, right, up, back
end

-- How far (along the horizontal chord direction `hor`) an edge at lateral
-- offset `o` must run past sample j to reach the cut line through that sample,
-- square to the track there. Neighbouring blocks share the cut line, so their
-- outside edges meet without gaps (inside corners just overlap).
local function cutAt(ctx: Ctx, j: number, hor: Vector3, left: Vector3, o: number): number
	local w = ctx.world
	j %= ctx.n
	local tx, tz = w.tx[j], w.tz[j]
	local fd = math.max(hor.X * tx + hor.Z * tz, 0.2)
	local ld = left.X * tx + left.Z * tz
	return -o * ld / fd
end

local function avg(arr, i0: number, k: number, n: number): number
	local s = 0
	for j = 0, k do
		s += arr[(i0 + j) % n]
	end
	return s / (k + 1)
end

-- A flat band across the track cross-section between lateral offsets a0 and
-- a1 (metres, + = left) with its top `h` above the centreline.
local function band(ctx: Ctx, f: string, seg, a0: number, a1: number, h: number, thick: number, props, alt: number?)
	local i0, i1 = seg.i0, seg.i0 + seg.k
	local a, b, len, dir, left, right, up, back = runFrame(ctx, i0, i1)
	local hor = Vector3.new(dir.X, 0, dir.Z).Unit
	local cp = math.max(dir:Dot(hor), 0.5)
	local eEnd = math.max(cutAt(ctx, i1, hor, left, a0), cutAt(ctx, i1, hor, left, a1)) / cp + 0.03
	local eStart = -math.min(cutAt(ctx, i0, hor, left, a0), cutAt(ctx, i0, hor, left, a1)) / cp + 0.03
	-- past the centre of a tight curve the inside offset line folds back on itself:
	-- keep the folded blocks (they overlap into a fan) rather than leaving gaps
	local length = math.max(math.abs(len + eStart + eEnd), 0.1)
	local mid = (a + b) / 2
		+ dir * ((eEnd - eStart) / 2)
		+ left * ((a0 + a1) / 2)
		+ up * (h + (alt or 0) - thick / 2)
	return put(ctx, f, "Part", frame(mid, right, up, back), Vector3.new(math.abs(a1 - a0), thick, length), props)
end

local function sideArrays(ctx: Ctx, side: number)
	local d = ctx.data
	if side > 0 then
		return d.wl, d.kl, d.bl, d.rl
	end
	return d.wr, d.kr, d.br, d.rr
end

-- ------------------------------------------------------------------ road
local function buildRoad(ctx: Ctx)
	local d, n = ctx.data, ctx.n
	local segs = segments(ctx, 12, function(i0, j)
		return straightEnough(ctx, i0, j)
			and math.abs(d.wl[j % n] - d.wl[i0 % n]) < 0.15
			and math.abs(d.wr[j % n] - d.wr[i0 % n]) < 0.15
	end)
	local road = { Material = Enum.Material.Asphalt, Color = COLORS.asphalt, CastShadow = false }
	local line = { Material = Enum.Material.SmoothPlastic, Color = COLORS.line, CastShadow = false }
	for si, seg in segs do
		local wl = avg(d.wl, seg.i0, seg.k, n)
		local wr = avg(d.wr, seg.i0, seg.k, n)
		local alt = (si % 2) * 0.003
		band(ctx, "Road", seg, -(wr - LINE_W), wl - LINE_W, 0, 0.5, road, alt)
		band(ctx, "Lines", seg, wl - LINE_W, wl, 0, 0.5, line, alt)
		band(ctx, "Lines", seg, -wr, -(wr - LINE_W), 0, 0.5, line, alt)
	end
end

-- ------------------------------------------------------------------ kerbs
local function buildKerbs(ctx: Ctx)
	local n = ctx.n
	for _, side in { 1, -1 } do
		local w, k = sideArrays(ctx, side)
		for i = 0, n - 1 do
			local kw = math.max(k[i], k[(i + 1) % n])
			if kw > 0.05 then
				local wi = (w[i] + w[(i + 1) % n]) / 2
				local seg = { i0 = i, k = 1 }
				local a0, a1 = wi, wi + kw
				if side < 0 then
					a0, a1 = -(wi + kw), -wi
				end
				band(ctx, "Kerbs", seg, a0, a1, KERB_H, 0.4, {
					Material = Enum.Material.SmoothPlastic,
					Color = if i % 2 == 0 then COLORS.kerbRed else COLORS.kerbWhite,
					CastShadow = false,
				}, (i % 2) * 0.003)
			end
		end
	end
end

-- ------------------------------------------------------------------ run-off and barriers
local function wallStyle(ctx: Ctx)
	local style = ctx.data.style.wall
	if style == "tyre" then
		return { thick = 1.0, height = 1.0 }
	elseif style == "armco" then
		return { thick = 0.3, height = 0.8 }
	end
	return { thick = 0.5, height = 1.05 }
end

-- left normal of the track at sample i (horizontal)
local function leftAt(ctx: Ctx, i: number): Vector3
	local w = ctx.world
	i %= ctx.n
	return Vector3.new(w.tz[i], 0, -w.tx[i])
end

-- point on a side line (lateral offsets `line`, + outwards on `side`)
local function sidePoint(ctx: Ctx, i: number, side: number, line): Vector3
	return P(ctx, i) + leftAt(ctx, i) * (side * line[i % ctx.n])
end

-- tan of half the horizontal angle between two directions (joint overlap)
local function halfTurn(u: Vector3, v: Vector3): number
	local a, b = Vector3.new(u.X, 0, u.Z), Vector3.new(v.X, 0, v.Z)
	if a.Magnitude < 1e-3 or b.Magnitude < 1e-3 then
		return 0
	end
	local th = math.acos(math.clamp(a.Unit:Dot(b.Unit), -1, 1))
	return math.tan(math.min(th, 1.6) / 2)
end

-- A wall that follows a side line (barriers move in and out quickly at
-- corners, so walls are drawn point-to-point along the line rather than
-- parallel to the centreline). It spans d0..d1 metres outwards from the line,
-- with its top `h` above the track.
local function wallRun(ctx: Ctx, f: string, seg, side: number, line, d0: number, d1: number, h: number, thick: number, props)
	local i0, i1 = seg.i0, seg.i0 + seg.k
	local qa, qb = sidePoint(ctx, i0, side, line), sidePoint(ctx, i1, side, line)
	local dir = qb - qa
	local len = dir.Magnitude
	local hor = Vector3.new(dir.X, 0, dir.Z)
	if len < 1e-3 or hor.Magnitude < 1e-3 then
		return nil
	end
	dir = dir.Unit
	hor = hor.Unit
	-- where the line folds back on itself (inside of a hairpin) skip the piece
	local track = P(ctx, i1) - P(ctx, i0)
	if hor:Dot(Vector3.new(track.X, 0, track.Z).Unit) < 0.1 then
		return nil
	end
	local left = Vector3.new(hor.Z, 0, -hor.X)
	local right = -left
	local back = -dir
	local up = back:Cross(right)
	local reach = math.max(math.abs(d0), math.abs(d1))
	local e0 = halfTurn(qa - sidePoint(ctx, i0 - 1, side, line), dir) * reach + 0.03
	local e1 = halfTurn(dir, sidePoint(ctx, i1 + 1, side, line) - qb) * reach + 0.03
	local mid = (qa + qb) / 2 + dir * ((e1 - e0) / 2) + left * (side * (d0 + d1) / 2) + up * (h - thick / 2)
	return put(ctx, f, "Part", frame(mid, right, up, back), Vector3.new(math.abs(d1 - d0), thick, len + e0 + e1), props)
end

local function buildRunoffAndBarriers(ctx: Ctx)
	local n = ctx.n
	local d = ctx.data
	local wall = wallStyle(ctx)
	local pit = d.layout.pit
	local pitSet = {}
	if pit then
		for j = 0, pit.count - 1 do
			pitSet[(pit.i0 + j) % n] = pit.side
		end
	end
	local runoffProps = {
		[0] = { Material = Enum.Material.Grass, Color = ctx.grass, CastShadow = false },
		[1] = { Material = Enum.Material.Sand, Color = COLORS.gravel, CastShadow = false },
		[2] = { Material = Enum.Material.Asphalt, Color = COLORS.runoffAsphalt, CastShadow = false },
	}
	for _, side in { 1, -1 } do
		local w, k, b, r = sideArrays(ctx, side)
		local segs = segments(ctx, 10, function(i0, j)
			local a, c = i0 % n, j % n
			return straightEnough(ctx, i0, j)
				and r[a] == r[c]
				and math.abs(b[a] - b[c]) < 0.4
				and math.abs(w[a] - w[c]) < 0.15
				and (k[a] > 0.05) == (k[c] > 0.05)
				and pitSet[a] == pitSet[c]
		end)
		for si, seg in segs do
			local wi = avg(w, seg.i0, seg.k, n)
			local ki = avg(k, seg.i0, seg.k, n)
			local bi = avg(b, seg.i0, seg.k, n)
			local inner = wi + (if ki > 0.05 then ki else 0)
			local alt = (si % 2) * 0.003
			-- run-off reaches a little under the wall so a quickly moving
			-- barrier line never opens a gap between them
			local outer = math.max(b[seg.i0 % n], b[(seg.i0 + seg.k) % n]) + wall.thick * 0.8
			if bi > inner + 0.05 then
				local a0, a1 = inner, outer
				if side < 0 then
					a0, a1 = -outer, -inner
				end
				band(ctx, "Runoff", seg, a0, a1, -0.02, 0.5, runoffProps[r[seg.i0 % n]] or runoffProps[0], alt)
			end
			-- barrier wall (the pit wall is always concrete)
			local isPit = pitSet[seg.i0 % n] == side
			local style = d.style.wall
			local thick, height = wall.thick, wall.height
			if isPit then
				style, thick, height = "concrete", 0.4, 1.1
			end
			if style == "tyre" then
				wallRun(ctx, "Barriers", seg, side, b, 0, thick, height, height + 0.2, {
					Material = Enum.Material.Rubber,
					Color = COLORS.tyre,
				})
				-- conveyor-belt cover on the track side
				wallRun(ctx, "Barriers", seg, side, b, -0.05, 0, height - 0.05, height - 0.1, {
					Material = Enum.Material.SmoothPlastic,
					Color = COLORS.tyreBelt,
				})
			elseif style == "armco" then
				wallRun(ctx, "Barriers", seg, side, b, 0, thick, height, 0.5, {
					Material = Enum.Material.DiamondPlate,
					Color = COLORS.armco,
				})
			else
				wallRun(ctx, "Barriers", seg, side, b, 0, thick, height, height + 0.2, {
					Material = Enum.Material.Concrete,
					Color = COLORS.concrete,
				})
			end
		end
	end
end

-- ------------------------------------------------------------------ embankments
-- Ground beyond the barriers falls away at ~35 degrees to the base level.
local function buildEmbankments(ctx: Ctx)
	local n = ctx.n
	local d = ctx.data
	local wall = wallStyle(ctx)
	local props = { Material = Enum.Material.Grass, Color = ctx.grass, CastShadow = false }
	for _, side in { 1, -1 } do
		local _, _, b = sideArrays(ctx, side)
		local segs = segments(ctx, 10, function(i0, j)
			return straightEnough(ctx, i0, j) and math.abs(b[i0 % n] - b[j % n]) < 0.6
		end)
		for _, seg in segs do
			local i0, i1 = seg.i0, seg.i0 + seg.k
			local a, bb, len, f, left = runFrame(ctx, i0, i1)
			local mid = (a + bb) / 2
			local top = mid.Y - 0.08
			local pitch = math.abs(f.Y)
			-- overshoot below the base so the pitched outer edge never floats
			local h = top - ctx.base + len / 2 * pitch + 0.6
			if top - ctx.base > 0.25 then
				local bOut = avg(b, seg.i0, seg.k, n) + wall.thick
				local out = left * side
				local run = h / SLOPE
				local sd = (out * run - UP * h)
				local slen = sd.Magnitude
				sd = sd.Unit
				-- make the slope direction perpendicular to the (pitched) track
				sd = (sd - f * sd:Dot(f)).Unit
				local y = f:Cross(sd)
				if y.Y < 0 then
					y = -y
				end
				local z = sd:Cross(y)
				local thick = 0.6
				local edge = Vector3.new(mid.X, top, mid.Z) + out * bOut
				local hor = Vector3.new(f.X, 0, f.Z).Unit
				local o0, o1 = side * bOut, side * (bOut + run)
				local eEnd = math.max(cutAt(ctx, i1, hor, left, o0), cutAt(ctx, i1, hor, left, o1)) + 0.1
				local eStart = -math.min(cutAt(ctx, i0, hor, left, o0), cutAt(ctx, i0, hor, left, o1)) + 0.1
				local length = math.max(math.abs(len + eStart + eEnd), 0.2)
				local centre = edge + sd * (slen / 2) - y * (thick / 2) + hor * ((eEnd - eStart) / 2)
				put(ctx, "Embankments", "Part", frame(centre, sd, y, z), Vector3.new(slen + 0.2, thick, length), props)
			end
		end
	end
	-- flat ground tiles under everything
	local minX, maxX, minZ, maxZ = math.huge, -math.huge, math.huge, -math.huge
	for i = 0, n - 1 do
		minX = math.min(minX, d.x[i])
		maxX = math.max(maxX, d.x[i])
		minZ = math.min(minZ, d.z[i])
		maxZ = math.max(maxZ, d.z[i])
	end
	local pad = 1400
	local tile = 2040 / S -- metres per tile (parts are at most 2048 studs)
	local nx = math.ceil((maxX - minX + 2 * pad) / tile)
	local nz = math.ceil((maxZ - minZ + 2 * pad) / tile)
	local x0 = (minX + maxX) / 2 - nx * tile / 2
	local z0 = (minZ + maxZ) / 2 - nz * tile / 2
	for ix = 0, nx - 1 do
		for iz = 0, nz - 1 do
			local c = Vector3.new(x0 + (ix + 0.5) * tile, ctx.base - 1, z0 + (iz + 0.5) * tile)
			put(ctx, "Ground", "Part", CFrame.new(W(c)), Vector3.new(tile + 0.5, 2, tile + 0.5), props)
		end
	end
end

-- ------------------------------------------------------------------ start line, grid, gantry
local function buildStart(ctx: Ctx)
	local d, n = ctx.data, ctx.n
	local line = { Material = Enum.Material.SmoothPlastic, Color = COLORS.line, CastShadow = false }
	local a, _, _, f, left, right, up, back = runFrame(ctx, 0, 1)
	-- start/finish line across the road
	local wl, wr = d.wl[0], d.wr[0]
	local c = a + left * ((wl - wr) / 2) + up * 0.006
	put(ctx, "Lines", "Part", frame(c, right, up, back), Vector3.new(wl + wr, 0.02, 0.6), line)
	-- grid slots: a line in front of each car's nose with short side ticks
	for _, g in d.grid do
		local gp = Vector3.new(g[1], g[2], g[3])
		local yaw = g[4]
		local fw = Vector3.new(math.sin(yaw), 0, math.cos(yaw))
		local lf = Vector3.new(fw.Z, 0, -fw.X)
		local rt = -lf
		local bk = -fw
		local u2 = bk:Cross(rt)
		local front = gp + fw * 3.4 + UP * 0.006
		put(ctx, "Lines", "Part", frame(front, rt, u2, bk), Vector3.new(2.2, 0.02, 0.18), line)
		for _, s in { -1, 1 } do
			local tickPos = front + lf * (s * 1.05) - fw * 0.5
			put(ctx, "Lines", "Part", frame(tickPos, rt, u2, bk), Vector3.new(0.15, 0.02, 1.0), line)
		end
	end
	-- gantry over the line with five pairs of start lights
	local dark = { Material = Enum.Material.Metal, Color = COLORS.gantry }
	local bl, br = d.bl[0] + 0.8, d.br[0] + 0.8
	local base = a + f * 1.0
	for _, off in { bl, -br } do
		put(ctx, "Gantry", "Part", frame(base + left * off + up * 3.2, right, up, back), Vector3.new(0.8, 7.4, 0.8), dark)
	end
	put(ctx, "Gantry", "Part", frame(base + left * ((bl - br) / 2) + up * 6.85, right, up, back), Vector3.new(bl + br + 0.8, 0.9, 0.7), dark)
	local panel = a + f * 0.6
	put(ctx, "Gantry", "Part", frame(panel + up * 5.65, right, up, back), Vector3.new(5.2, 1.7, 0.5), dark)
	local lights = {}
	for k = 1, 5 do
		local pair = {}
		for _, hgt in { 5.15, 5.95 } do
			-- light 1 on the left as the drivers see it
			local pos = panel + left * ((3 - k) * 0.95) + up * hgt - f * 0.3
			local cf = frame(pos, right, up, back) * CFrame.Angles(0, math.pi / 2, 0)
			local lamp = put(ctx, "Gantry", "Part", cf, Vector3.new(0.12, 0.52, 0.52), {
				Shape = Enum.PartType.Cylinder,
				Material = Enum.Material.SmoothPlastic,
				Color = COLORS.lightOff,
				Name = "StartLight" .. k,
			})
			table.insert(pair, lamp)
		end
		lights[k] = pair
	end
	return lights
end

-- ------------------------------------------------------------------ pits
local function buildPits(ctx: Ctx)
	local pit = ctx.data.layout.pit
	if not pit then
		return
	end
	local side = pit.side
	local segs = segments(ctx, 4, function(i0, j)
		return straightEnough(ctx, i0, j)
	end, pit.i0, pit.count)
	local lane0, lane1 = pit.lane, pit.lane + pit.laneWidth
	local g0 = lane1
	local depth = pit.depth
	local laneProps = { Material = Enum.Material.Asphalt, Color = COLORS.pitLane, CastShadow = false }
	local lineProps = { Material = Enum.Material.SmoothPlastic, Color = COLORS.line, CastShadow = false }
	local function lat(a: number, b: number)
		if side > 0 then
			return a, b
		end
		return -b, -a
	end
	for si, seg in segs do
		local alt = (si % 2) * 0.003
		local a0, a1 = lat(lane0 - 0.3, lane1 + 0.6)
		band(ctx, "Pits", seg, a0, a1, -0.01, 0.5, laneProps, alt)
		local l0, l1 = lat(lane0 + pit.laneWidth * 0.42 - 0.12, lane0 + pit.laneWidth * 0.42 + 0.12)
		band(ctx, "Pits", seg, l0, l1, -0.005, 0.5, lineProps, alt)
		-- garages: dark doors at ground level, glazing above, flat roof
		local d0, d1 = lat(g0 + 0.6, g0 + depth)
		band(ctx, "Pits", seg, d0, d1, 5.0, 5.6, { Material = Enum.Material.SmoothPlastic, Color = COLORS.garageDoor })
		local w0, w1 = lat(g0 + 1.2, g0 + depth)
		band(ctx, "Pits", seg, w0, w1, 9.5, 4.5, { Material = Enum.Material.Glass, Color = COLORS.glass, Reflectance = 0.25 })
		local r0, r1 = lat(g0 - 2.5, g0 + depth + 0.3)
		band(ctx, "Pits", seg, r0, r1, 9.9, 0.4, { Material = Enum.Material.SmoothPlastic, Color = COLORS.roof })
		-- white pillars between garage bays (every two samples ~ 6 m)
		local a, b, len, _, left, right, up, back = runFrame(ctx, seg.i0, seg.i0 + seg.k)
		local bays = math.max(1, math.floor(len / 6 + 0.5))
		for bay = 0, bays do
			local p = a:Lerp(b, bay / bays)
			local off = (g0 + 0.3) * side
			put(ctx, "Pits", "Part", frame(p + left * off + up * 2.2, right, up, back), Vector3.new(0.6, 5.6, 0.8), {
				Material = Enum.Material.SmoothPlastic,
				Color = COLORS.roof,
			})
		end
	end
end

-- ------------------------------------------------------------------ grandstands
local function buildGrandstands(ctx: Ctx)
	for gi, g in ctx.data.layout.grandstands do
		local side = g.side
		local depth = g.rows * g.tread
		local top = 1.3 + g.rows * g.rise
		local tiers = 4
		local segs = segments(ctx, 8, function(i0, j)
			return straightEnough(ctx, i0, j)
		end, g.i0, g.count)
		local function lat(a: number, b: number)
			if side > 0 then
				return a, b
			end
			return -b, -a
		end
		for si, seg in segs do
			for t = 0, tiers - 1 do
				local a0, a1 = lat(g.offset + t * depth / tiers, g.offset + (t + 1) * depth / tiers + 0.05)
				local h = 1.3 + (t + 1) * (top - 1.3) / tiers
				band(ctx, "Grandstands", seg, a0, a1, h, h + 1.0, {
					Material = Enum.Material.Fabric,
					Color = CROWD[(gi * 7 + si * 3 + t) % #CROWD + 1],
				})
			end
			local f0, f1 = lat(g.offset - 0.3, g.offset)
			band(ctx, "Grandstands", seg, f0, f1, 1.3, 2.3, { Material = Enum.Material.Concrete, Color = COLORS.concrete })
			local b0, b1 = lat(g.offset + depth, g.offset + depth + 0.4)
			band(ctx, "Grandstands", seg, b0, b1, top + 3.6, top + 4.6, { Material = Enum.Material.Concrete, Color = COLORS.concrete })
			local r0, r1 = lat(g.offset - 1.5, g.offset + depth + 0.6)
			band(ctx, "Grandstands", seg, r0, r1, top + 3.8, 0.3, { Material = Enum.Material.Metal, Color = COLORS.roof })
		end
	end
end

-- ------------------------------------------------------------------ landmarks
local function buildLandmarks(ctx: Ctx)
	local L = ctx.data.layout
	if L.lake then
		local cell = L.lake.cell
		for _, row in L.lake.rows do
			local z, x0, x1 = row[1], row[2], row[3]
			local c = Vector3.new((x0 + x1) / 2, L.lake.y - 0.5, z)
			put(ctx, "Landmarks", "Part", CFrame.new(W(c)), Vector3.new(x1 - x0, 1.0, cell + 0.2), {
				Material = Enum.Material.SmoothPlastic,
				Color = COLORS.water,
				Reflectance = 0.3,
				CastShadow = false,
				Name = "Water",
			})
		end
	end
	for i, b in L.skyline or {} do
		local x, z, w, dd, h, rot = b[1], b[2], b[3], b[4], b[5], b[6]
		local tone = 105 + (i * 37) % 60
		local c = Vector3.new(x, (h - 20) / 2, z)
		put(ctx, "Landmarks", "Part", CFrame.new(W(c)) * CFrame.Angles(0, rot, 0), Vector3.new(w, h + 20, dd), {
			Material = if i % 3 == 0 then Enum.Material.Concrete else Enum.Material.Glass,
			Color = Color3.fromRGB(tone - 15, tone, tone + 20),
			Reflectance = 0.15,
			Name = "Tower",
		})
	end
	if L.tower then
		local t = L.tower
		local gy = ctx.world:groundAt(t.x, t.z, ctx.base, 2) - 0.5
		local base = Vector3.new(t.x, gy, t.z)
		local concrete = { Material = Enum.Material.Concrete, Color = Color3.fromRGB(225, 225, 222) }
		local core = Parts.column(W(base), 5.2 * S, 78 * S, concrete, folder(ctx, "Landmarks"))
		tick(ctx)
		core.Name = "ObservationTower"
		Parts.column(W(base + UP * 70), 17 * S, 3.2 * S, concrete, folder(ctx, "Landmarks"))
		Parts.column(W(base + UP * 73.2), 16.6 * S, 3 * S, {
			Material = Enum.Material.Glass,
			Color = COLORS.glass,
			Reflectance = 0.3,
		}, folder(ctx, "Landmarks"))
		-- the red "veil" of steel cables
		local red = { Material = Enum.Material.SmoothPlastic, Color = Color3.fromRGB(200, 30, 40) }
		for k = 0, 15 do
			local ang = 2 * math.pi * k / 16
			local prev
			for j = 0, 4 do
				local tt = j / 4
				local r = 8.0 + 11.0 * tt + 7.0 * math.sin(math.pi * tt)
				local aa = ang + 0.35 * tt
				local pnt = base + Vector3.new(r * math.cos(aa), 70 * (1 - tt), r * math.sin(aa))
				if prev then
					Parts.rod(W(prev), W(pnt), 0.6 * S, red, folder(ctx, "Landmarks"))
					tick(ctx)
				end
				prev = pnt
			end
		end
	end
end

-- ------------------------------------------------------------------ trees
local TREE_KINDS = {
	broadleaf = { trunk = 0.5, trunkH = 3.4, crown = Vector3.new(6.5, 6.2, 6.5), color = { 66, 118, 50 } },
	pine = { trunk = 0.4, trunkH = 2.6, crown = Vector3.new(4.2, 10.5, 4.2), color = { 38, 84, 52 } },
	oak = { trunk = 0.7, trunkH = 2.8, crown = Vector3.new(9.0, 6.4, 9.0), color = { 92, 108, 56 } },
}

local function buildTrees(ctx: Ctx, limit: number)
	local d = ctx.data
	local wall = wallStyle(ctx)
	local trunkProps = { Material = Enum.Material.Wood, Color = COLORS.trunk, CastShadow = true }
	local count = 0
	for i, tr in d.trees do
		if count >= limit then
			break
		end
		local kind = TREE_KINDS[d.treeTypes[tr.kind + 1]] or TREE_KINDS.broadleaf
		local sc = tr.scale
		local gy = ctx.world:groundAt(tr.x, tr.z, ctx.base, wall.thick)
		local base = Vector3.new(tr.x, gy - 0.3, tr.z)
		local trunkH = kind.trunkH * sc
		local trunk = Parts.column(W(base), kind.trunk * sc * S, (trunkH + 1.5) * S, trunkProps, folder(ctx, "Trees"))
		trunk.Name = "Trunk"
		tick(ctx)
		local shade = 0.85 + 0.3 * ((i * 7919) % 97) / 97
		local c = kind.color
		local crownSize = kind.crown * sc
		local centre = base + UP * (trunkH + crownSize.Y / 2 - 0.4)
		local crown = Parts.ellipsoid(CFrame.new(W(centre)) * CFrame.Angles(0, tr.rot, 0), crownSize * S, {
			Material = Enum.Material.Grass,
			Color = Color3.fromRGB(
				math.clamp(c[1] * shade, 0, 255),
				math.clamp(c[2] * shade, 0, 255),
				math.clamp(c[3] * shade, 0, 255)
			),
			CastShadow = true,
		}, folder(ctx, "Trees"))
		crown.Name = "Crown"
		tick(ctx)
		count += 1
	end
end

--- Build the circuit. Returns { model, lights = {{part, part} x5}, base }.
--- opts: parent, onProgress(fraction, text), yield (spread over frames),
--- trees (max number of trees, default all).
function CircuitBuilder.build(data, world, opts: { [string]: any }?)
	local o = opts or {}
	local model = Instance.new("Model")
	model.Name = "Circuit_" .. data.id
	local ctx: Ctx = {
		data = data,
		world = world,
		n = data.n,
		model = model,
		folders = {},
		count = 0,
		onProgress = o.onProgress,
		yield = o.yield == true,
		base = data.elevation[1] - 1.0,
		grass = GRASS[data.style.grass] or GRASS.lush,
		stage = "",
		progress = 0,
	}
	stage(ctx, "Laying asphalt", 0.05)
	buildRoad(ctx)
	stage(ctx, "Painting kerbs", 0.2)
	buildKerbs(ctx)
	stage(ctx, "Run-off and barriers", 0.3)
	buildRunoffAndBarriers(ctx)
	stage(ctx, "Shaping the land", 0.5)
	buildEmbankments(ctx)
	stage(ctx, "Pit building and grandstands", 0.65)
	local lights = buildStart(ctx)
	buildPits(ctx)
	buildGrandstands(ctx)
	buildLandmarks(ctx)
	stage(ctx, "Planting trees", 0.8)
	buildTrees(ctx, o.trees or math.huge)
	stage(ctx, "Finishing", 0.98)
	model.Parent = o.parent
	return { model = model, lights = lights, base = ctx.base, parts = ctx.count }
end

return CircuitBuilder
