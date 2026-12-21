-- The starter car as a Roblox model.
--
-- By default it is assembled from primitive parts (an MVP single-seater:
-- nose, wings, sidepods, halo, airbox, suspension and four spinning wheels).
-- If a Model named Config.IMPORTED_CAR_NAME exists in ReplicatedStorage (the
-- Blender car imported with Studio's 3D Importer, see README), that is used
-- instead.
--
-- Car local frame: origin on the ground below the centre of gravity,
-- forward = -Z (Roblox LookVector), right = +X, up = +Y. Dimensions below are
-- in metres and scaled to studs.

local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Config = require(script.Parent.Parent.Config)
local Parts = require(script.Parent.Parts)

local S = Config.STUDS_PER_METER

local CarModel = {}
CarModel.__index = CarModel

local CARBON = Color3.fromRGB(34, 34, 38)
local DARK = Color3.fromRGB(20, 20, 22)
local TYRE = Color3.fromRGB(24, 24, 26)
local RIM = Color3.fromRGB(70, 72, 78)
local WHITE = Color3.fromRGB(240, 240, 242)

-- metres -> local CFrame (f = forward)
local function at(x: number, y: number, f: number, rx: number?, ry: number?, rz: number?): CFrame
	return CFrame.new(x * S, y * S, -f * S) * CFrame.Angles(rx or 0, ry or 0, rz or 0)
end

local function v3(x: number, y: number, z: number): Vector3
	return Vector3.new(x * S, y * S, z * S)
end

-- wheel hub centres (metres): FL, FR, RL, RR
local HUBS = {
	{ x = -0.80, f = 1.95, w = 0.30, front = true, left = true },
	{ x = 0.80, f = 1.95, w = 0.30, front = true, left = false },
	{ x = -0.78, f = -1.65, w = 0.40, front = false, left = true },
	{ x = 0.78, f = -1.65, w = 0.40, front = false, left = false },
}
local WHEEL_R = 0.36

local function buildBody(model: Model, root: BasePart, livery)
	local body = Instance.new("Folder")
	body.Name = "Body"
	body.Parent = model
	local driver = {}
	local function part(kind: string, name: string, size: Vector3, cf: CFrame, color: Color3, material: Enum.Material?)
		local p = Parts.make(kind, {
			Name = name,
			Size = size * S,
			CFrame = root.CFrame * cf,
			Color = color,
			Material = material or Enum.Material.SmoothPlastic,
			CastShadow = true,
		}, body)
		return p
	end
	local function rod(name: string, a: Vector3, b: Vector3, d: number, color: Color3)
		local cf = root.CFrame
		return Parts.rod(cf * (a * S), cf * (b * S), d * S, {
			Name = name,
			Color = color,
			Material = Enum.Material.SmoothPlastic,
		}, body)
	end
	local paint, accent = livery.primary, livery.accent
	-- in rod() vectors are (x, y, z) with z = -forward
	local function p3(x: number, y: number, f: number): Vector3
		return Vector3.new(x, y, -f)
	end

	-- floor, plank and diffuser
	part("Part", "Floor", Vector3.new(1.42, 0.04, 3.5), at(0, 0.05, -0.15), CARBON)
	part("Part", "FloorEdge", Vector3.new(1.86, 0.025, 2.0), at(0, 0.045, -0.6), CARBON)
	part("WedgePart", "Diffuser", Vector3.new(1.0, 0.24, 0.5), at(0, 0.17, -2.2), CARBON)
	part("Part", "Gearbox", Vector3.new(0.30, 0.24, 0.55), at(0, 0.30, -2.1), CARBON)

	-- monocoque and nose (a wedge rises from the nose tip to the cockpit)
	part("Part", "Chassis", Vector3.new(0.60, 0.42, 1.9), at(0, 0.34, 0.15), paint)
	part("WedgePart", "Nose", Vector3.new(0.32, 0.30, 1.95), at(0, 0.30, 2.05), paint)
	part("Part", "NoseUnder", Vector3.new(0.28, 0.12, 1.6), at(0, 0.21, 2.0), paint)
	part("Part", "NoseTip", Vector3.new(0.24, 0.09, 0.14), at(0, 0.195, 3.0), accent)

	-- front wing: main plane, two flaps, endplates and pylons
	part("Part", "FrontWing", Vector3.new(1.90, 0.025, 0.45), at(0, 0.09, 2.80), CARBON)
	part("Part", "FrontFlap1", Vector3.new(1.80, 0.02, 0.22), at(0, 0.14, 2.66, -0.35), paint)
	part("Part", "FrontFlap2", Vector3.new(1.70, 0.02, 0.18), at(0, 0.195, 2.55, -0.6), paint)
	for _, side in { -1, 1 } do
		part("Part", "FrontEndplate", Vector3.new(0.03, 0.26, 0.62), at(side * 0.95, 0.17, 2.72), accent)
		part("Part", "WingPylon", Vector3.new(0.03, 0.14, 0.30), at(side * 0.1, 0.17, 2.70), CARBON)
	end

	-- sidepods with intakes, tapering towards the rear
	for _, side in { -1, 1 } do
		part("Part", "Sidepod", Vector3.new(0.48, 0.38, 1.45), at(side * 0.56, 0.31, -0.35), paint)
		part("Part", "SidepodIntake", Vector3.new(0.40, 0.22, 0.04), at(side * 0.56, 0.36, 0.39), DARK)
		part("WedgePart", "SidepodTail", Vector3.new(0.40, 0.34, 0.8), at(side * 0.5, 0.29, -1.45, 0, math.pi, 0), paint)
		part("Part", "SidepodStripe", Vector3.new(0.10, 0.012, 1.2), at(side * 0.56, 0.506, -0.3), accent)
		part("Part", "BrakeDuctF", Vector3.new(0.06, 0.20, 0.22), at(side * 0.62, 0.36, 1.95), CARBON)
		part("Part", "BrakeDuctR", Vector3.new(0.06, 0.20, 0.22), at(side * 0.58, 0.36, -1.65), CARBON)
	end

	-- engine cover, airbox and T-cam
	part("Part", "EngineBay", Vector3.new(0.52, 0.42, 1.4), at(0, 0.34, -1.5), paint)
	part("WedgePart", "EngineCover", Vector3.new(0.44, 0.36, 1.25), at(0, 0.73, -1.6, 0, math.pi, 0), paint)
	part("Part", "Airbox", Vector3.new(0.30, 0.36, 0.40), at(0, 0.77, -0.78), paint)
	part("Part", "AirboxIntake", Vector3.new(0.18, 0.14, 0.02), at(0, 0.84, -0.575), DARK)
	part("Part", "TCam", Vector3.new(0.10, 0.05, 0.08), at(0, 0.975, -0.76), accent)
	part("Part", "Fin", Vector3.new(0.015, 0.16, 0.9), at(0, 0.93, -1.5), paint)

	-- cockpit, driver, halo and mirrors
	part("Part", "Cockpit", Vector3.new(0.44, 0.02, 0.85), at(0, 0.555, -0.10), DARK)
	for _, side in { -1, 1 } do
		part("Part", "Headrest", Vector3.new(0.07, 0.08, 0.5), at(side * 0.19, 0.59, -0.35), CARBON)
	end
	local helmet = part("Part", "Helmet", Vector3.new(0.27, 0.27, 0.27), at(0, 0.66, -0.36), accent)
	;(helmet :: Part).Shape = Enum.PartType.Ball
	local visor = part("Part", "Visor", Vector3.new(0.2, 0.07, 0.05), at(0, 0.68, -0.24), DARK, Enum.Material.Glass)
	table.insert(driver, helmet)
	table.insert(driver, visor)
	local haloD = 0.045
	rod("HaloPillar", p3(0, 0.555, 0.38), p3(0, 0.775, 0.30), haloD, CARBON)
	for _, side in { -1, 1 } do
		rod("Halo", p3(0, 0.775, 0.30), p3(side * 0.21, 0.76, -0.05), haloD, CARBON)
		rod("Halo", p3(side * 0.21, 0.76, -0.05), p3(side * 0.25, 0.70, -0.45), haloD, CARBON)
		rod("HaloMount", p3(side * 0.25, 0.70, -0.45), p3(side * 0.26, 0.57, -0.52), haloD, CARBON)
		rod("MirrorStalk", p3(side * 0.30, 0.56, 0.35), p3(side * 0.45, 0.66, 0.38), 0.02, CARBON)
		part("Part", "Mirror", Vector3.new(0.14, 0.06, 0.05), at(side * 0.47, 0.67, 0.38), paint)
	end

	-- rear wing, beam wing and rain light
	part("Part", "RearWing", Vector3.new(0.98, 0.03, 0.34), at(0, 0.80, -2.42, -0.15), paint)
	part("Part", "RearFlap", Vector3.new(0.98, 0.025, 0.20), at(0, 0.885, -2.56, -0.45), accent)
	part("Part", "BeamWing", Vector3.new(0.90, 0.02, 0.16), at(0, 0.46, -2.38), CARBON)
	for _, side in { -1, 1 } do
		part("Part", "RearEndplate", Vector3.new(0.03, 0.46, 0.66), at(side * 0.505, 0.73, -2.45), accent)
		part("Part", "SwanNeck", Vector3.new(0.04, 0.32, 0.10), at(side * 0.06, 0.64, -2.30), CARBON)
	end
	part("Part", "RainLight", Vector3.new(0.08, 0.05, 0.02), at(0, 0.40, -2.64), Color3.fromRGB(255, 30, 30), Enum.Material.Neon)

	-- suspension (static wishbones and push rods)
	for _, side in { -1, 1 } do
		rod("FrontUpper", p3(side * 0.26, 0.46, 2.05), p3(side * 0.70, 0.46, 1.95), 0.035, CARBON)
		rod("FrontLower", p3(side * 0.20, 0.20, 2.12), p3(side * 0.70, 0.27, 1.95), 0.035, CARBON)
		rod("FrontPush", p3(side * 0.24, 0.22, 1.82), p3(side * 0.68, 0.42, 1.95), 0.03, CARBON)
		rod("RearUpper", p3(side * 0.24, 0.48, -1.55), p3(side * 0.66, 0.47, -1.65), 0.035, CARBON)
		rod("RearLower", p3(side * 0.22, 0.20, -1.50), p3(side * 0.66, 0.26, -1.65), 0.035, CARBON)
	end
	return driver
end

local function buildWheel(model: Model, carRoot: BasePart, hub, livery)
	local wm = Instance.new("Model")
	wm.Name = "Wheel"
	wm.Parent = model
	local hubCF = carRoot.CFrame * at(hub.x, WHEEL_R, hub.f)
	local out = if hub.left then -1 else 1 -- outward along X
	local w = hub.w
	local tyre = Parts.make("Part", {
		Name = "Tyre",
		Shape = Enum.PartType.Cylinder,
		Size = v3(w, 2 * WHEEL_R, 2 * WHEEL_R),
		CFrame = hubCF,
		Color = TYRE,
		Material = Enum.Material.SmoothPlastic,
		CastShadow = true,
	}, wm)
	local function disc(name: string, thick: number, dia: number, offset: number, color: Color3, material: Enum.Material?)
		Parts.make("Part", {
			Name = name,
			Shape = Enum.PartType.Cylinder,
			Size = v3(thick, dia, dia),
			CFrame = hubCF * CFrame.new(out * offset * S, 0, 0),
			Color = color,
			Material = material or Enum.Material.SmoothPlastic,
			CastShadow = false,
		}, wm)
	end
	-- sidewall marking ring, rim and rim face (layered outwards)
	disc("Marking", 0.006, 0.64, w / 2 + 0.002, Color3.fromRGB(225, 35, 35))
	disc("Sidewall", 0.008, 0.58, w / 2 + 0.004, TYRE)
	disc("Rim", 0.01, 0.46, w / 2 + 0.008, RIM, Enum.Material.Metal)
	disc("RimFace", 0.01, 0.34, w / 2 + 0.012, Color3.fromRGB(40, 40, 44))
	-- two contrasting spokes so the rotation is visible
	for k = 0, 1 do
		Parts.make("Part", {
			Name = "Spoke",
			Size = v3(0.012, if k == 0 then 0.40 else 0.05, if k == 0 then 0.05 else 0.40),
			CFrame = hubCF * CFrame.new(out * (w / 2 + 0.018) * S, 0, 0),
			Color = livery.accent,
			Material = Enum.Material.SmoothPlastic,
			CastShadow = false,
		}, wm)
	end
	-- the nut
	disc("Nut", 0.03, 0.08, w / 2 + 0.02, livery.accent)
	wm.PrimaryPart = tyre
	return {
		model = wm,
		root = tyre,
		offset = carRoot.CFrame:ToObjectSpace(hubCF),
		rest = CFrame.identity,
		front = hub.front,
	}
end

local function makeRoot(model: Model, at: CFrame?): BasePart
	local root = Parts.make("Part", {
		Name = "Root",
		Size = Vector3.new(1, 1, 1),
		Transparency = 1,
		CFrame = at or CFrame.identity,
		CastShadow = false,
	}, model)
	model.PrimaryPart = root
	return root
end

local function weldWheel(w)
	for _, d in w.model:GetDescendants() do
		if d:IsA("BasePart") and d ~= w.root then
			local weld = Instance.new("WeldConstraint")
			weld.Part0 = w.root
			weld.Part1 = d
			weld.Parent = d
			d.Anchored = false
			d.Massless = true
		end
	end
end

local function finish(self)
	-- body parts follow the anchored root through welds; wheels are moved
	-- individually every frame
	Parts.weldAll(self.model:FindFirstChild("Body") :: Instance, self.root)
	for _, w in self.wheels do
		weldWheel(w)
	end
end

export type Options = {
	ghost: boolean?, -- translucent best-lap ghost look
	name: string?,
	at: CFrame?, -- where to build it (display cars that never move)
}

--- Build the part-made starter car. livery = {primary, accent}
function CarModel.build(livery, opts: Options?)
	local self = setmetatable({}, CarModel)
	local model = Instance.new("Model")
	model.Name = (opts and opts.name) or "ApexCar"
	self.model = model
	self.root = makeRoot(model, opts and opts.at)
	self.driverParts = buildBody(model, self.root, livery)
	self.wheels = {}
	for i, hub in HUBS do
		local w = buildWheel(model, self.root, hub, livery)
		w.model.Name = ({ "Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR" })[i]
		self.wheels[i] = w
	end
	finish(self)
	if opts and opts.ghost then
		self:makeGhost()
	end
	return self
end

--- Use the imported Blender car if one is present in ReplicatedStorage.
function CarModel.create(livery, opts: Options?)
	local template = ReplicatedStorage:FindFirstChild(Config.IMPORTED_CAR_NAME)
	if template and template:IsA("Model") then
		local ok, result = pcall(CarModel.fromImported, template, livery, opts)
		if ok then
			return result
		end
		warn("[ApexGP] could not use the imported car model, falling back to parts:", result)
	end
	return CarModel.build(livery, opts)
end

-- name tag -> colour and material for imported parts (blender/export_roblox_car.py
-- names each mesh after its material); "paint" and "accent" take the livery
local IMPORTED_LOOK = {
	{ "paint" },
	{ "accent" },
	{ "white", WHITE, Enum.Material.SmoothPlastic },
	{ "carbon", CARBON, Enum.Material.SmoothPlastic },
	{ "susp", DARK, Enum.Material.Metal },
	{ "dark", DARK, Enum.Material.SmoothPlastic },
	{ "tyre", TYRE, Enum.Material.SmoothPlastic },
	{ "mark", Color3.fromRGB(230, 30, 25), Enum.Material.SmoothPlastic },
	{ "rim", RIM, Enum.Material.Metal },
	{ "helmet", Color3.fromRGB(248, 210, 20), Enum.Material.SmoothPlastic },
	{ "visor", DARK, Enum.Material.Glass },
	{ "light", Color3.fromRGB(255, 30, 30), Enum.Material.Neon },
}

--- The wheel called `tag` ("fl", ...): a Model or part named like wheel_FL, or,
--- if the importer flattened the hierarchy, all parts named wheel_FL_* gathered
--- into a new Model (the largest part, the tyre, is its root).
local function findWheel(model: Instance, tag: string): Instance?
	local key = "wheel_" .. tag
	local parts = {}
	for _, d in model:GetDescendants() do
		local n = string.lower(d.Name)
		if n == key and (d:IsA("Model") or d:IsA("BasePart")) then
			return d
		end
		if d:IsA("BasePart") and string.sub(n, 1, #key + 1) == key .. "_" then
			table.insert(parts, d)
		end
	end
	if #parts == 0 then
		return nil
	end
	-- a Model holding the pieces (an imported empty)? use it whole
	local parent = parts[1].Parent
	if parent and parent:IsA("Model") and parent ~= model then
		local all = true
		for _, p in parts do
			all = all and p.Parent == parent
		end
		if all and #parent:GetChildren() == #parts then
			return parent
		end
	end
	table.sort(parts, function(a, b)
		return a.Size.Magnitude > b.Size.Magnitude
	end)
	local group = Instance.new("Model")
	group.Name = "Wheel_" .. string.upper(tag)
	group.Parent = model
	for _, p in parts do
		p.Parent = group
	end
	group.PrimaryPart = parts[1]
	return group
end

local function centreOf(inst: Instance): (CFrame, Vector3)
	if inst:IsA("Model") then
		return inst:GetBoundingBox()
	end
	return (inst :: BasePart).CFrame, (inst :: BasePart).Size
end

--- Imported model: needs four wheel objects named like wheel_FL, wheel_FR,
--- wheel_RL, wheel_RR (BaseParts or Models). Orientation and scale are
--- worked out from the wheel positions, so any import axis setting works.
function CarModel.fromImported(template: Model, livery, opts: Options?)
	local self = setmetatable({}, CarModel)
	local model = template:Clone()
	model.Name = (opts and opts.name) or "ApexCar"
	local tags = { "fl", "fr", "rl", "rr" }
	local wheelInst = {}
	for i, t in tags do
		wheelInst[i] = findWheel(model, t)
		assert(wheelInst[i], "imported car is missing wheel_" .. string.upper(t))
	end
	local function pos(i: number): Vector3
		return (centreOf(wheelInst[i])).Position
	end
	-- scale so the wheelbase matches the physics model (3.6 m)
	local frontMid = (pos(1) + pos(2)) / 2
	local rearMid = (pos(3) + pos(4)) / 2
	local wheelbase = (frontMid - rearMid).Magnitude
	local factor = (3.6 * S) / wheelbase
	if math.abs(factor - 1) > 0.01 then
		model:ScaleTo(model:GetScale() * factor)
		frontMid = (pos(1) + pos(2)) / 2
		rearMid = (pos(3) + pos(4)) / 2
	end
	local forward = (frontMid - rearMid).Unit
	local right = (pos(2) - pos(1)).Unit
	local up = right:Cross(forward).Unit
	right = forward:Cross(up).Unit
	local _, wsize = centreOf(wheelInst[1])
	local radius = math.max(wsize.X, wsize.Y, wsize.Z) / 2
	local axle = rearMid + (frontMid - rearMid) * (1.65 / 3.6) -- point below the CG, at axle height
	local origin = axle - up * radius
	local frame = CFrame.fromMatrix(origin, right, up, -forward)
	-- recentre: car frame -> identity
	local root = makeRoot(model)
	root.CFrame = frame
	local body = Instance.new("Folder")
	body.Name = "Body"
	body.Parent = model
	local wheelSet = {}
	for i = 1, 4 do
		wheelSet[wheelInst[i]] = true
	end
	for _, d in model:GetChildren() do
		if d ~= root and d ~= body and not wheelSet[d] then
			d.Parent = body
		end
	end
	self.model = model
	self.root = root
	self.driverParts = {}
	self.wheels = {}
	for i = 1, 4 do
		local inst = wheelInst[i]
		local wm = inst
		local wroot: BasePart
		if inst:IsA("Model") then
			wroot = (inst.PrimaryPart or inst:FindFirstChildWhichIsA("BasePart", true)) :: BasePart
		else
			wm = Instance.new("Model")
			wm.Name = "Wheel_" .. string.upper(tags[i])
			wm.Parent = model
			inst.Parent = wm
			wroot = inst :: BasePart
		end
		wm.Parent = model
		local hubCF = CFrame.fromMatrix(pos(i), right, up, -forward)
		self.wheels[i] = {
			model = wm,
			root = wroot,
			offset = frame:ToObjectSpace(hubCF),
			rest = hubCF:ToObjectSpace(wroot.CFrame),
			front = i <= 2,
		}
	end
	-- colours by part name: livery on paint/accent, fixed colours elsewhere
	for _, d in model:GetDescendants() do
		if d:IsA("BasePart") then
			local n = string.lower(d.Name)
			for _, look in IMPORTED_LOOK do
				if string.find(n, look[1], 1, true) then
					if look[1] == "paint" then
						d.Color = livery.primary
					elseif look[1] == "accent" then
						d.Color = livery.accent
					else
						d.Color = look[2]
						d.Material = look[3]
					end
					break
				end
			end
			if string.find(n, "helmet", 1, true) or string.find(n, "visor", 1, true) then
				table.insert(self.driverParts, d)
			end
			d.CastShadow = true
			d.CanCollide = false
			d.CanTouch = false
			d.CanQuery = false
			d.Anchored = true
		end
	end
	root.Anchored = true
	-- move to the identity frame like the built car (or to opts.at)
	local inv = ((opts and opts.at) or CFrame.identity) * frame:Inverse()
	for _, d in model:GetDescendants() do
		if d:IsA("BasePart") then
			d.CFrame = inv * d.CFrame
		end
	end
	for _, w in self.wheels do
		w.root.Anchored = true
	end
	finish(self)
	if opts and opts.ghost then
		self:makeGhost()
	end
	return self
end

--- Translucent look for the best-lap ghost.
function CarModel:makeGhost()
	for _, d in self.model:GetDescendants() do
		if d:IsA("BasePart") and d ~= self.root then
			d.Material = Enum.Material.ForceField
			d.Color = Color3.fromRGB(120, 200, 255)
			d.CastShadow = false
		end
	end
end

--- Place the car: `cf` is the car frame (studs), steer the front-wheel angle
--- (radians, + = left) and spin the wheel rotation angles {FL, FR, RL, RR}.
function CarModel:setPose(cf: CFrame, steer: number, spin: { number }?)
	self.root.CFrame = cf
	for i, w in self.wheels do
		local rot = CFrame.identity
		if w.front then
			rot = CFrame.Angles(0, steer, 0)
		end
		if spin then
			rot = rot * CFrame.Angles(-spin[i], 0, 0)
		end
		w.root.CFrame = cf * w.offset * rot * w.rest
	end
end

function CarModel:setDriverVisible(visible: boolean)
	for _, p in self.driverParts do
		p.LocalTransparencyModifier = if visible then 0 else 1
	end
end

function CarModel:destroy()
	self.model:Destroy()
end

--- Physics pose (metres, yaw convention of CarPhysics) -> car frame in studs.
function CarModel.frameFor(origin: Vector3, x: number, y: number, z: number, yaw: number, pitch: number?, roll: number?): CFrame
	return CFrame.new(origin + Vector3.new(x, y, z) * S)
		* CFrame.Angles(0, yaw + math.pi, 0)
		* CFrame.Angles(pitch or 0, 0, -(roll or 0))
end

return CarModel
