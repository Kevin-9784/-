-- The paddock hub: where players spawn, walk around and pick a circuit.
--
-- Built by the server at the world origin (circuits are built far away on
-- each client). A plaza with the showroom car in the middle, and one garage
-- per circuit on the diagonals. Each garage has a glowing pad with a
-- ProximityPrompt ("Race"), a track-map board, a circuit info board and a
-- fastest-laps board the server keeps up to date.
--
-- Units here are studs (a character is about 5 studs tall).

local Config = require(script.Parent.Parent.Config)
local Parts = require(script.Parent.Parts)
local CarModel = require(script.Parent.CarModel)
local TrackInfo = require(script.Parent.Parent.TrackInfo)
local TrackData = require(script.Parent.Parent.TrackData)
local TrackMap = require(script.Parent.Parent.TrackMap)
local Ui = require(script.Parent.Parent.Ui)

local HubBuilder = {}

HubBuilder.NAME = "ApexGPHub"
HubBuilder.BOARD_ROWS = 10

local GRASS = Color3.fromRGB(86, 140, 64)
local CONCRETE = Color3.fromRGB(196, 196, 190)
local ASPHALT = Color3.fromRGB(58, 60, 64)
local DARK = Color3.fromRGB(28, 30, 36)
local STEEL = Color3.fromRGB(150, 154, 162)
local WHITE = Color3.fromRGB(240, 240, 242)
local EPOXY = Color3.fromRGB(110, 114, 122)

local PLAZA_R = 140
local GARAGE_R = 205 -- distance from the centre to a garage's open front
local GW, GD, GH = 72, 56, 30 -- garage width, depth, height

-- walkable parts collide; decoration doesn't need to
local SOLID = { CanCollide = true, CanQuery = true }

local function with(base: { [string]: any }, extra: { [string]: any }?): { [string]: any }
	local p = table.clone(base)
	for k, v in extra or {} do
		p[k] = v
	end
	return p
end

local function block(parent: Instance, name: string, size: Vector3, cf: CFrame, color: Color3, material: Enum.Material?, extra: { [string]: any }?)
	return Parts.block(with({
		Name = name,
		Size = size,
		CFrame = cf,
		Color = color,
		Material = material or Enum.Material.SmoothPlastic,
	}, extra), parent)
end

-- SurfaceGui on the given face of a board part
local function surface(part: BasePart, face: Enum.NormalId, pixelsPerStud: number): SurfaceGui
	return Ui.new("SurfaceGui", {
		Name = "Gui",
		Face = face,
		SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud,
		PixelsPerStud = pixelsPerStud,
		LightInfluence = 0,
		Brightness = 1.4,
		ResetOnSpawn = false,
		Adornee = part,
	}, part)
end

local function tree(parent: Instance, pos: Vector3, scale: number, rng: Random)
	local trunkH = 9 * scale
	Parts.column(pos, 1.6 * scale, trunkH, {
		Name = "Trunk",
		Color = Color3.fromRGB(96, 72, 52),
		Material = Enum.Material.Wood,
		CanCollide = true,
	}, parent)
	local green = Color3.fromRGB(46 + rng:NextInteger(0, 30), 100 + rng:NextInteger(0, 40), 44 + rng:NextInteger(0, 20))
	local crown = Vector3.new(14, 12, 14) * scale * (0.85 + rng:NextNumber() * 0.3)
	Parts.ellipsoid(CFrame.new(pos + Vector3.new(0, trunkH + crown.Y * 0.32, 0)), crown, {
		Name = "Crown",
		Color = green,
		Material = Enum.Material.Grass,
	}, parent)
end

local function flag(parent: Instance, base: Vector3, facing: Vector3, c1: Color3, c2: Color3)
	Parts.column(base, 0.6, 32, { Name = "Pole", Color = STEEL, Material = Enum.Material.Metal, CanCollide = true }, parent)
	local right = Vector3.new(-facing.Z, 0, facing.X)
	local cf = CFrame.fromMatrix(base + Vector3.new(0, 27.5, 0) + right * 5.4, right, Vector3.yAxis)
	block(parent, "Flag", Vector3.new(10, 6, 0.2), cf, c1, Enum.Material.Fabric)
	block(parent, "FlagStripe", Vector3.new(10, 1.6, 0.25), cf, c2, Enum.Material.Fabric)
end

local function lamp(parent: Instance, base: Vector3)
	Parts.column(base, 1.1, 20, { Name = "LampPost", Color = DARK, Material = Enum.Material.Metal, CanCollide = true }, parent)
	block(parent, "LampHead", Vector3.new(3.4, 0.8, 3.4), CFrame.new(base + Vector3.new(0, 20.2, 0)), DARK, Enum.Material.Metal)
	local glow = block(parent, "LampGlow", Vector3.new(2.6, 0.3, 2.6), CFrame.new(base + Vector3.new(0, 19.7, 0)), Color3.fromRGB(255, 240, 200), Enum.Material.Neon)
	Ui.new("PointLight", { Range = 28, Brightness = 1.2, Color = Color3.fromRGB(255, 230, 190) }, glow)
end

-- ------------------------------------------------------------------ boards
local function mapBoard(parent: Instance, info, data, cf: CFrame)
	local board = block(parent, "MapBoard", Vector3.new(44, 26, 0.6), cf, DARK)
	block(parent, "MapBoardFrame", Vector3.new(45.4, 27.4, 0.4), cf * CFrame.new(0, 0, 0.45), info.colors[1])
	local ppsd = 24
	local gui = surface(board, Enum.NormalId.Front, ppsd)
	local w, h = 44 * ppsd, 26 * ppsd
	Ui.label(gui, string.upper(info.fullName), {
		Position = UDim2.fromOffset(30, 18),
		Size = UDim2.fromOffset(w - 60, 60),
		Font = Ui.BLACK,
		TextSize = 46,
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	Ui.label(gui, string.format("%s  ·  %.3f km  ·  %d turns  ·  %s", info.city, data.length / 1000, info.turns, info.direction), {
		Position = UDim2.fromOffset(30, 76),
		Size = UDim2.fromOffset(w - 60, 34),
		TextSize = 26,
		TextColor3 = Ui.COLORS.dim,
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	local holder = Ui.frame(gui, { Position = UDim2.fromOffset(20, 120), Size = UDim2.fromOffset(w - 40, h - 180) })
	TrackMap.draw(holder, data, w - 40, h - 180, {
		thickness = 9,
		padding = 10,
		segments = 220,
		sectorColors = TrackMap.SECTOR_COLORS,
		startColor = WHITE,
	})
	-- sector legend
	local legend = Ui.frame(gui, { Position = UDim2.fromOffset(30, h - 52), Size = UDim2.fromOffset(w - 60, 34) })
	Ui.list(legend, false, 26)
	for i, c in TrackMap.SECTOR_COLORS do
		local item = Ui.frame(legend, { Size = UDim2.fromOffset(150, 34), LayoutOrder = i })
		Ui.new("Frame", { BackgroundColor3 = c, BorderSizePixel = 0, Size = UDim2.fromOffset(36, 10), Position = UDim2.fromOffset(0, 12) }, item)
		Ui.label(item, "Sector " .. i, {
			Position = UDim2.fromOffset(46, 0),
			Size = UDim2.fromOffset(110, 34),
			TextSize = 24,
			TextXAlignment = Enum.TextXAlignment.Left,
		})
	end
	return board
end

local function infoBoard(parent: Instance, info, data, cf: CFrame)
	local board = block(parent, "InfoBoard", Vector3.new(26, 18, 0.6), cf, DARK)
	local ppsd = 24
	local gui = surface(board, Enum.NormalId.Front, ppsd)
	local w, h = 26 * ppsd, 18 * ppsd
	local bar = Ui.new("Frame", { BackgroundColor3 = info.colors[1], BorderSizePixel = 0, Size = UDim2.fromOffset(w, 14) }, gui)
	Ui.new("Frame", { BackgroundColor3 = info.colors[2], BorderSizePixel = 0, Size = UDim2.fromOffset(w / 3, 14), Position = UDim2.fromOffset(w / 3, 0) }, bar)
	Ui.label(gui, string.upper(info.country), {
		Position = UDim2.fromOffset(28, 30),
		Size = UDim2.fromOffset(w - 56, 44),
		Font = Ui.BLACK,
		TextSize = 38,
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	local facts = {
		{ "Length", string.format("%.3f km", data.length / 1000) },
		{ "Turns", tostring(info.turns) },
		{ "First Grand Prix", tostring(info.firstGp) },
		{ "Direction", info.direction },
	}
	for i, f in facts do
		local y = 80 + (i - 1) * 36
		Ui.label(gui, f[1], {
			Position = UDim2.fromOffset(28, y),
			Size = UDim2.fromOffset(260, 34),
			TextSize = 24,
			TextColor3 = Ui.COLORS.dim,
			TextXAlignment = Enum.TextXAlignment.Left,
		})
		Ui.label(gui, f[2], {
			Position = UDim2.fromOffset(290, y),
			Size = UDim2.fromOffset(w - 318, 34),
			TextSize = 26,
			Font = Ui.BOLD,
			TextXAlignment = Enum.TextXAlignment.Right,
		})
	end
	Ui.label(gui, info.blurb, {
		Position = UDim2.fromOffset(28, 236),
		Size = UDim2.fromOffset(w - 56, h - 250),
		TextSize = 22,
		TextWrapped = true,
		TextColor3 = Color3.fromRGB(205, 210, 220),
		TextXAlignment = Enum.TextXAlignment.Left,
		TextYAlignment = Enum.TextYAlignment.Top,
	})
	return board
end

-- Fastest laps board; the server fills the rows (see Records.server).
local function leaderboard(parent: Instance, info, cf: CFrame)
	local board = block(parent, "Leaderboard", Vector3.new(26, 18, 0.6), cf, DARK)
	local ppsd = 24
	local gui = surface(board, Enum.NormalId.Front, ppsd)
	local w = 26 * ppsd
	Ui.new("Frame", { BackgroundColor3 = info.colors[1], BorderSizePixel = 0, Size = UDim2.fromOffset(w, 14) }, gui)
	Ui.label(gui, "FASTEST LAPS", {
		Position = UDim2.fromOffset(28, 26),
		Size = UDim2.fromOffset(w - 56, 44),
		Font = Ui.BLACK,
		TextSize = 34,
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	local rows = {}
	for i = 1, HubBuilder.BOARD_ROWS do
		local y = 76 + (i - 1) * 34
		local row = Ui.frame(gui, {
			Name = "Row" .. i,
			Position = UDim2.fromOffset(20, y),
			Size = UDim2.fromOffset(w - 40, 32),
			BackgroundTransparency = if i % 2 == 0 then 1 else 0.9,
			BackgroundColor3 = WHITE,
		})
		Ui.label(row, tostring(i), {
			Name = "Pos",
			Position = UDim2.fromOffset(8, 0),
			Size = UDim2.fromOffset(40, 32),
			TextSize = 22,
			Font = Ui.BOLD,
			TextColor3 = if i == 1 then Ui.COLORS.purple else Ui.COLORS.dim,
		})
		local name = Ui.label(row, if i == 1 then "No laps yet - be the first!" else "", {
			Name = "Player",
			Position = UDim2.fromOffset(56, 0),
			Size = UDim2.fromOffset(w - 260, 32),
			TextSize = 22,
			TextXAlignment = Enum.TextXAlignment.Left,
			TextTruncate = Enum.TextTruncate.AtEnd,
		})
		local time = Ui.label(row, "", {
			Name = "Time",
			Position = UDim2.fromOffset(w - 200, 0),
			Size = UDim2.fromOffset(150, 32),
			TextSize = 22,
			Font = Ui.MONO,
			TextXAlignment = Enum.TextXAlignment.Right,
		})
		rows[i] = { name = name, time = time }
	end
	return board, rows
end

-- ------------------------------------------------------------------ garage
local function garage(model: Model, info, angle: number)
	local data = TrackData.get(info.id)
	local folder = Instance.new("Model")
	folder.Name = "Garage_" .. info.id
	folder.Parent = model
	-- frame at the middle of the open front, facing the plaza (LookVector)
	local out = Vector3.new(math.sin(angle), 0, math.cos(angle))
	local front = out * GARAGE_R
	local gcf = CFrame.lookAt(front, Vector3.zero)
	local function L(x: number, y: number, z: number): CFrame
		-- local coordinates: +x right (seen from the plaza: left), +y up, +z into the garage
		return gcf * CFrame.new(x, y, z)
	end
	local c1, c2 = info.colors[1], info.colors[2]

	-- shell
	block(folder, "Floor", Vector3.new(GW, 1, GD), L(0, 0.5, GD / 2), EPOXY, Enum.Material.SmoothPlastic, SOLID)
	block(folder, "BackWall", Vector3.new(GW, GH, 2), L(0, GH / 2, GD + 1), Color3.fromRGB(226, 228, 232), Enum.Material.SmoothPlastic, SOLID)
	for _, s in { -1, 1 } do
		block(folder, "SideWall", Vector3.new(2, GH, GD + 2), L(s * (GW / 2 + 1), GH / 2, GD / 2), Color3.fromRGB(226, 228, 232), Enum.Material.SmoothPlastic, SOLID)
		-- coloured pillar on the front corners
		block(folder, "Pillar", Vector3.new(3, GH + 2, 3), L(s * (GW / 2 + 1), (GH + 2) / 2, -0.5), c1, Enum.Material.SmoothPlastic, SOLID)
	end
	block(folder, "Roof", Vector3.new(GW + 6, 2, GD + 6), L(0, GH + 1, GD / 2), Color3.fromRGB(70, 74, 82), Enum.Material.Metal, SOLID)
	-- facade header with the circuit name
	local header = block(folder, "Header", Vector3.new(GW + 6, 9, 2), L(0, GH - 3.5, -1.2), c1, Enum.Material.SmoothPlastic)
	block(folder, "HeaderStripe", Vector3.new(GW + 6, 1.4, 2.2), L(0, GH - 8.6, -1.2), c2, Enum.Material.Neon)
	local hg = surface(header, Enum.NormalId.Front, 20)
	Ui.label(hg, string.upper(info.name), {
		Size = UDim2.fromScale(1, 1),
		Font = Ui.BLACK,
		TextSize = 120,
		TextColor3 = WHITE,
		TextStrokeTransparency = 0.6,
	})
	-- floor stripe in the circuit colours
	block(folder, "FloorStripe", Vector3.new(GW - 8, 0.1, 2), L(0, 1.05, 6), c2, Enum.Material.SmoothPlastic)

	-- display car in the circuit colours, nose out
	local carAt = L(0, 1, GD * 0.45)
	local car = CarModel.create({ primary = c1, accent = c2 }, { name = "DisplayCar", at = carAt })
	car:setPose(carAt, 0.18, { 0, 0, 0, 0 })
	car.model.Parent = folder

	-- boards: map on the back wall, info and fastest laps on the side walls
	-- (boards face the opening: their Front face points along -z local)
	mapBoard(folder, info, data, L(0, 16, GD - 0.4))
	infoBoard(folder, info, data, L(GW / 2 - 0.4, 13, GD * 0.55) * CFrame.Angles(0, math.pi / 2, 0))
	local _, rows = leaderboard(folder, info, L(-(GW / 2 - 0.4), 13, GD * 0.55) * CFrame.Angles(0, -math.pi / 2, 0))

	-- the race pad in front of the garage
	local padPos = (L(0, 0, -16)).Position
	Parts.disc(padPos + Vector3.new(0, 0.62, 0), 22, 0.3, { Name = "PadRing", Color = c2, Material = Enum.Material.Neon }, folder)
	local pad = Parts.disc(padPos + Vector3.new(0, 0.7, 0), 18, 0.3, {
		Name = "RacePad",
		Color = c1,
		Material = Enum.Material.Neon,
		CanCollide = true,
		CanQuery = true,
	}, folder)
	local prompt = Ui.new("ProximityPrompt", {
		Name = "RacePrompt",
		ActionText = "Race",
		ObjectText = info.name,
		HoldDuration = 0.4,
		MaxActivationDistance = 16,
		RequiresLineOfSight = false,
		KeyboardKeyCode = Enum.KeyCode.E,
		Style = Enum.ProximityPromptStyle.Default,
	}, pad)
	prompt:SetAttribute("CircuitId", info.id)
	-- sign post next to the pad
	local postPos = (L(14, 0, -16)).Position
	Parts.column(postPos, 0.8, 11, { Name = "SignPost", Color = DARK, Material = Enum.Material.Metal, CanCollide = true }, folder)
	local signPos = postPos + Vector3.new(0, 10, 0)
	local sign = block(folder, "Sign", Vector3.new(9, 3.2, 0.4), CFrame.lookAt(signPos, signPos + gcf.LookVector), DARK)
	local sg = surface(sign, Enum.NormalId.Front, 30)
	Ui.label(sg, "DRIVE ▶", {
		Size = UDim2.fromScale(1, 1),
		Font = Ui.BLACK,
		TextSize = 60,
		TextColor3 = c2,
	})

	-- light inside
	local ceilingLight = block(folder, "CeilingLight", Vector3.new(GW - 20, 0.4, 3), L(0, GH - 0.3, GD / 2), WHITE, Enum.Material.Neon)
	Ui.new("SurfaceLight", { Face = Enum.NormalId.Bottom, Range = 30, Brightness = 1.2, Angle = 120 }, ceilingLight)

	return {
		id = info.id,
		model = folder,
		pad = pad,
		prompt = prompt,
		rows = rows,
		-- where a player reappears after leaving the circuit: on the road,
		-- looking at the garage
		spawn = CFrame.lookAt(padPos + Vector3.new(0, 4, 0) + gcf.LookVector * 22, padPos + Vector3.new(0, 4, 0)),
	}
end

-- ------------------------------------------------------------------ showroom
local function showroom(model: Model)
	local folder = Instance.new("Model")
	folder.Name = "Showroom"
	folder.Parent = model
	Parts.disc(Vector3.new(0, 1.2, 0), 48, 1, { Name = "Plinth", Color = DARK, Material = Enum.Material.SmoothPlastic, CanCollide = true, CanQuery = true }, folder)
	Parts.disc(Vector3.new(0, 1.3, 0), 41, 0.2, { Name = "PlinthRing", Color = Color3.fromRGB(255, 70, 40), Material = Enum.Material.Neon }, folder)
	local turntable = Parts.disc(Vector3.new(0, 1.7, 0), 38, 0.5, { Name = "Turntable", Color = Color3.fromRGB(60, 62, 70), Material = Enum.Material.DiamondPlate, CanCollide = true, CanQuery = true }, folder)
	local carAt = CFrame.new(0, 1.7, 0) * CFrame.Angles(0, math.rad(-35), 0)
	local car = CarModel.create(Config.Liveries[1], { name = "ShowroomCar", at = carAt })
	car:setPose(carAt, 0.25, { 0, 0, 0, 0 })
	car.model.Parent = folder
	-- canopy: 8 columns and a ring roof
	for k = 0, 7 do
		local a = k * math.pi / 4 + math.pi / 8
		local p = Vector3.new(math.sin(a) * 30, 0, math.cos(a) * 30)
		Parts.column(p, 1.8, 20, { Name = "Column", Color = WHITE, Material = Enum.Material.SmoothPlastic, CanCollide = true, CanQuery = true }, folder)
		-- spoke from the column to the middle
		local top = p + Vector3.new(0, 21, 0)
		local inner = Vector3.new(0, 21, 0) + p.Unit * 3
		block(folder, "Beam", Vector3.new(2.2, 1.6, (top - inner).Magnitude), CFrame.lookAt((top + inner) / 2, inner), WHITE)
		-- ring segment to the next column
		local b = k * math.pi / 4 + math.pi * 3 / 8
		local q = Vector3.new(math.sin(b) * 30, 21, math.cos(b) * 30)
		block(folder, "Ring", Vector3.new(2.2, 1.6, (q - top).Magnitude + 2), CFrame.lookAt((top + q) / 2, q), WHITE)
	end
	-- the APEX GP sign on top, readable from both sides
	local sign = block(folder, "Sign", Vector3.new(44, 8.5, 1.2), CFrame.new(0, 27.4, 0), Color3.fromRGB(16, 18, 24), Enum.Material.SmoothPlastic)
	for _, face in { Enum.NormalId.Front, Enum.NormalId.Back } do
		local g = surface(sign, face, 16)
		Ui.label(g, "APEX GP", {
			Size = UDim2.fromScale(1, 0.75),
			Font = Ui.BLACK,
			TextSize = 120,
			TextColor3 = WHITE,
		})
		Ui.label(g, "PADDOCK · CHOOSE A CIRCUIT", {
			Position = UDim2.fromScale(0, 0.66),
			Size = UDim2.fromScale(1, 0.3),
			Font = Ui.BOLD,
			TextSize = 34,
			TextColor3 = Color3.fromRGB(255, 70, 40),
		})
	end
	for _, s in { -1, 1 } do
		Parts.column(Vector3.new(s * 15, 21, 0), 1, 2.5, { Name = "SignPost", Color = DARK, Material = Enum.Material.Metal }, folder)
	end
	return { model = folder, car = car, turntable = turntable }
end

-- ------------------------------------------------------------------ help board
local function helpBoard(parent: Instance, cf: CFrame)
	local board = block(parent, "HelpBoard", Vector3.new(24, 15, 0.6), cf, DARK)
	for _, s in { -1, 1 } do
		local p = (cf * CFrame.new(s * 10, 0, 0.6)).Position
		Parts.column(Vector3.new(p.X, 0.4, p.Z), 0.8, p.Y - 0.4, { Name = "Post", Color = DARK, Material = Enum.Material.Metal, CanCollide = true }, parent)
	end
	local gui = surface(board, Enum.NormalId.Front, 24)
	local w, h = 24 * 24, 15 * 24
	Ui.label(gui, "HOW TO DRIVE", {
		Position = UDim2.fromOffset(24, 16),
		Size = UDim2.fromOffset(w - 48, 44),
		Font = Ui.BLACK,
		TextSize = 34,
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	local lines = {
		{ "W / ↑", "Throttle" },
		{ "S / ↓", "Brake" },
		{ "A D / ← →", "Steer" },
		{ "E / Q", "Gear up / down (manual)" },
		{ "C", "Change camera" },
		{ "R", "Back on track" },
		{ "Tab / P", "Pause, assists, leave" },
	}
	for i, l in lines do
		local y = 64 + (i - 1) * 35
		Ui.label(gui, l[1], {
			Position = UDim2.fromOffset(24, y),
			Size = UDim2.fromOffset(170, 34),
			Font = Ui.BOLD,
			TextSize = 24,
			TextColor3 = Color3.fromRGB(255, 70, 40),
			TextXAlignment = Enum.TextXAlignment.Left,
		})
		Ui.label(gui, l[2], {
			Position = UDim2.fromOffset(200, y),
			Size = UDim2.fromOffset(w - 224, 34),
			TextSize = 24,
			TextXAlignment = Enum.TextXAlignment.Left,
		})
	end
	Ui.label(gui, "Gamepad and touch controls work too.", {
		Position = UDim2.fromOffset(24, h - 36),
		Size = UDim2.fromOffset(w - 48, 30),
		TextSize = 20,
		TextColor3 = Ui.COLORS.dim,
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	return board
end

--- Build the hub under `parent` (the Workspace). Returns
--- { model, garages = { [id] = garage }, showroom, spawn }.
function HubBuilder.build(parent: Instance)
	local model = Instance.new("Model")
	model.Name = HubBuilder.NAME
	local rng = Random.new(1996)

	-- ground and plaza
	block(model, "Ground", Vector3.new(1400, 4, 1400), CFrame.new(0, -2, 0), GRASS, Enum.Material.Grass, SOLID)
	Parts.disc(Vector3.new(0, 0.4, 0), PLAZA_R * 2, 0.6, { Name = "Plaza", Color = CONCRETE, Material = Enum.Material.Concrete, CanCollide = true, CanQuery = true }, model)
	Parts.disc(Vector3.new(0, 0.45, 0), PLAZA_R * 2 - 6, 0.1, { Name = "PlazaInlay", Color = Color3.fromRGB(176, 178, 176), Material = Enum.Material.Slate }, model)
	-- checkered band around the showroom
	for k = 0, 47 do
		local a = k * math.pi / 24
		local p = Vector3.new(math.sin(a) * 70, 0.52, math.cos(a) * 70)
		block(model, "Check", Vector3.new(9.3, 0.1, 4), CFrame.lookAt(p, Vector3.new(0, 0.52, 0)), if k % 2 == 0 then WHITE else DARK)
	end

	local garages = {}
	for i, info in TrackInfo.list do
		local angle = math.rad(45 + (i - 1) * 90)
		-- the road from the plaza to the garage
		local dir = Vector3.new(math.sin(angle), 0, math.cos(angle))
		local a, b = dir * (PLAZA_R - 6), dir * (GARAGE_R + 2)
		local mid = (a + b) / 2 + Vector3.new(0, 0.3, 0)
		block(model, "Road", Vector3.new(44, 0.6, (b - a).Magnitude), CFrame.lookAt(mid, mid + dir), ASPHALT, Enum.Material.Asphalt, SOLID)
		for _, s in { -1, 1 } do
			local side = Vector3.new(dir.Z, 0, -dir.X) * (s * 20.5)
			block(model, "RoadLine", Vector3.new(0.8, 0.1, (b - a).Magnitude), CFrame.lookAt(mid + side + Vector3.new(0, 0.32, 0), mid + side + Vector3.new(0, 0.32, 0) + dir), WHITE)
		end
		garages[info.id] = garage(model, info, angle)
		-- flags at the road mouth
		for _, s in { -1, 1 } do
			local side = Vector3.new(dir.Z, 0, -dir.X) * (s * 27)
			flag(model, dir * (PLAZA_R + 4) + side, -dir, info.colors[1], info.colors[2])
		end
	end

	local show = showroom(model)

	-- lamps around the plaza, between the roads
	for k = 0, 7 do
		local a = k * math.pi / 4 + math.pi / 8
		lamp(model, Vector3.new(math.sin(a) * (PLAZA_R - 4), 0.7, math.cos(a) * (PLAZA_R - 4)))
	end

	-- trees outside the plaza, kept clear of the roads and garages
	local placed = 0
	while placed < 70 do
		local a = rng:NextNumber() * math.pi * 2
		local r = PLAZA_R + 30 + rng:NextNumber() * 420
		local p = Vector3.new(math.sin(a) * r, 0, math.cos(a) * r)
		local clear = true
		for i = 1, 4 do
			local ga = math.rad(45 + (i - 1) * 90)
			local d = math.abs(math.atan2(math.sin(a - ga), math.cos(a - ga)))
			if d * r < 70 and r < GARAGE_R + GD + 60 then
				clear = false
			end
		end
		if math.abs(p.X) < 40 and p.Z > 0 and r < 260 then
			clear = false -- the walk in from the spawn
		end
		if clear then
			tree(model, p, 0.9 + rng:NextNumber() * 0.6, rng)
			placed += 1
		end
	end

	-- spawn on the south side of the plaza, facing the showroom
	local spawn = Ui.new("SpawnLocation", {
		Name = "PaddockSpawn",
		Size = Vector3.new(12, 1, 12),
		CFrame = CFrame.new(0, 0.6, 104),
		Anchored = true,
		Neutral = true,
		Duration = 0,
		Color = Color3.fromRGB(255, 70, 40),
		Material = Enum.Material.SmoothPlastic,
		TopSurface = Enum.SurfaceType.Smooth,
		BottomSurface = Enum.SurfaceType.Smooth,
	}, model)
	helpBoard(model, CFrame.lookAt(Vector3.new(30, 9.5, 92), Vector3.new(0, 9.5, 114)))

	model.Parent = parent
	return { model = model, garages = garages, showroom = show, spawn = spawn }
end

return HubBuilder
