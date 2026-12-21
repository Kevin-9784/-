-- Draws a circuit outline into a GUI container out of rotated Frames.
-- Used by the paddock map boards, the circuit intro card and the HUD minimap.
--
-- The map is top-down with north up and is never mirrored: screen x follows
-- world +X and screen y (down) follows world +Z, which matches the circuits
-- as built in the Workspace.

local TrackMap = {}

export type Options = {
	thickness: number?, -- line width (px)
	padding: number?, -- margin inside the canvas (px)
	segments: number?, -- about how many line pieces to draw
	color: Color3?, -- single colour, or
	sectorColors: { Color3 }?, -- one colour per sector
	startColor: Color3?, -- start/finish tick (nil = none)
	zIndex: number?,
}

export type Map = {
	frame: Frame,
	project: (x: number, z: number) -> Vector2,
	scale: number,
}

--- Draw `data` (TrackData.get) into a new transparent Frame of `width` x
--- `height` pixels parented to `parent`. Returns the frame and a function
--- that turns world metres (x, z) into pixel positions inside it.
function TrackMap.draw(parent: Instance, data, width: number, height: number, opts: Options?): Map
	local o = opts or {}
	local thickness = o.thickness or 4
	local pad = (o.padding or 8) + thickness
	local n = data.n
	local zIndex = o.zIndex or 1

	local minX, maxX, minZ, maxZ = math.huge, -math.huge, math.huge, -math.huge
	for i = 0, n - 1 do
		minX = math.min(minX, data.x[i])
		maxX = math.max(maxX, data.x[i])
		minZ = math.min(minZ, data.z[i])
		maxZ = math.max(maxZ, data.z[i])
	end
	local scale = math.min((width - 2 * pad) / (maxX - minX), (height - 2 * pad) / (maxZ - minZ))
	local ox = (width - (maxX - minX) * scale) / 2
	local oz = (height - (maxZ - minZ) * scale) / 2
	local function project(x: number, z: number): Vector2
		return Vector2.new(ox + (x - minX) * scale, oz + (z - minZ) * scale)
	end

	local frame = Instance.new("Frame")
	frame.Name = "TrackMap"
	frame.BackgroundTransparency = 1
	frame.Size = UDim2.fromOffset(width, height)
	frame.ZIndex = zIndex

	local step = math.max(1, math.floor(n / (o.segments or 180)))
	local bounds = data.sectors or {}
	local function colourAt(i: number): Color3
		local sc = o.sectorColors
		if not sc then
			return o.color or Color3.new(1, 1, 1)
		end
		local s = i * data.ds
		local k = 1
		for j, b in bounds do
			if s >= b then
				k = j + 1
			end
		end
		return sc[math.min(k, #sc)]
	end

	local i = 0
	while i < n do
		local j = math.min(i + step, n)
		local a = project(data.x[i], data.z[i])
		local b = project(data.x[j % n], data.z[j % n])
		local d = b - a
		local seg = Instance.new("Frame")
		seg.Name = "Seg"
		seg.BorderSizePixel = 0
		seg.BackgroundColor3 = colourAt(i)
		seg.AnchorPoint = Vector2.new(0.5, 0.5)
		seg.Position = UDim2.fromOffset((a.X + b.X) / 2, (a.Y + b.Y) / 2)
		-- a little longer than the chord so the joints close
		seg.Size = UDim2.fromOffset(d.Magnitude + thickness * 0.8, thickness)
		seg.Rotation = math.deg(math.atan2(d.Y, d.X))
		seg.ZIndex = zIndex
		seg.Parent = frame
		i = j
	end

	if o.startColor then
		-- tick across the track at the start/finish line
		local a = project(data.x[0], data.z[0])
		local b = project(data.x[1], data.z[1])
		local d = b - a
		local tick = Instance.new("Frame")
		tick.Name = "StartLine"
		tick.BorderSizePixel = 0
		tick.BackgroundColor3 = o.startColor
		tick.AnchorPoint = Vector2.new(0.5, 0.5)
		tick.Position = UDim2.fromOffset(a.X, a.Y)
		tick.Size = UDim2.fromOffset(thickness * 0.9, thickness * 3.2)
		tick.Rotation = math.deg(math.atan2(d.Y, d.X))
		tick.ZIndex = zIndex + 1
		tick.Parent = frame
	end

	frame.Parent = parent
	return { frame = frame, project = project, scale = scale }
end

TrackMap.SECTOR_COLORS = {
	Color3.fromRGB(230, 60, 60),
	Color3.fromRGB(70, 150, 240),
	Color3.fromRGB(245, 200, 40),
}

return TrackMap
