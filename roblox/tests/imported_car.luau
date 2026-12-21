--!nocheck
-- Offline check of CarModel.fromImported, the path that uses the Blender car
-- imported into Studio (blender/export_roblox_car.py -> roblox/assets/ApexCar.fbx).
--   lune run roblox/tests/imported_car
--
-- Studio's 3D Importer cannot run here, so this builds what it produces: a
-- Model of parts named after the FBX meshes, turned by an axis conversion,
-- moved and scaled (metres or studs). The game must find the wheels, scale
-- the car to the physics wheelbase and put every wheel on its hub.
local roblox = require("@lune/roblox")
local H = require("./harness")

local CFrame, Vector3, Color3, Instance, Enum = roblox.CFrame, roblox.Vector3, roblox.Color3, roblox.Instance, roblox.Enum

-- Model methods Lune does not implement ------------------------------------------
local function partsOf(model)
	local list = {}
	for _, d in model:GetDescendants() do
		if d:IsA("BasePart") then
			table.insert(list, d)
		end
	end
	return list
end
local function boundingBox(model)
	local frame = if model.PrimaryPart then model.PrimaryPart.CFrame.Rotation else CFrame.identity
	local lo = Vector3.new(math.huge, math.huge, math.huge)
	local hi = -lo
	for _, p in partsOf(model) do
		local h = p.Size / 2
		for _, sx in { -1, 1 } do
			for _, sy in { -1, 1 } do
				for _, sz in { -1, 1 } do
					local c = frame:PointToObjectSpace(p.CFrame:PointToWorldSpace(Vector3.new(sx * h.X, sy * h.Y, sz * h.Z)))
					lo = lo:Min(c)
					hi = hi:Max(c)
				end
			end
		end
	end
	return frame + frame:PointToWorldSpace((lo + hi) / 2), hi - lo
end
roblox.implementMethod("Model", "GetBoundingBox", boundingBox)
roblox.implementMethod("Model", "GetScale", function(self)
	return self:GetAttribute("TestScale") or 1
end)
roblox.implementMethod("Model", "ScaleTo", function(self, s)
	local ratio = s / (self:GetAttribute("TestScale") or 1)
	local centre = boundingBox(self).Position
	for _, p in partsOf(self) do
		p.Size *= ratio
		p.CFrame = p.CFrame.Rotation + centre + (p.CFrame.Position - centre) * ratio
	end
	self:SetAttribute("TestScale", s)
end)

local Config = H.shared("Config")
local CarModel = H.shared("Build.CarModel")
local S = Config.STUDS_PER_METER

local failures = 0
local function check(ok, what)
	if not ok then
		failures += 1
		print("FAIL: " .. what)
	end
end
local function near(a, b, tol)
	return (a - b).Magnitude <= tol
end

-- the FBX meshes, in the car frame (metres; right +X, up +Y, forward -Z).
-- Blender (x left, -y forward, z up) maps to (-x, z, y).
local function blender(x, y, z)
	return Vector3.new(-x, z, y)
end
local BODY = {
	{ "body_paint", blender(0, 0.3, 0.45), Vector3.new(1.4, 0.7, 4.8) },
	{ "body_accent", blender(0, -2.5, 0.2), Vector3.new(1.8, 0.1, 0.4) },
	{ "body_carbon", blender(0, 0.0, 0.1), Vector3.new(1.6, 0.1, 5.4) },
	{ "body_helmet", blender(0, -0.3, 0.78), Vector3.new(0.24, 0.26, 0.28) },
	{ "body_visor", blender(0, -0.42, 0.8), Vector3.new(0.18, 0.06, 0.04) },
	{ "body_light", blender(0, 2.64, 0.4), Vector3.new(0.08, 0.05, 0.02) },
}
local WHEELS = {
	{ "FL", blender(0.80, -1.6, 0.36), 0.317 },
	{ "FR", blender(-0.80, -1.6, 0.36), 0.317 },
	{ "RL", blender(0.78, 2.0, 0.36), 0.417 },
	{ "RR", blender(-0.78, 2.0, 0.36), 0.417 },
}

--- A fake import: `turn` is the importer's axis conversion, `k` studs per
--- metre of the FBX; with `flat` the wheel pieces are not grouped in Models.
local function fakeImport(turn, at, k, flat)
	local model = Instance.new("Model")
	model.Name = Config.IMPORTED_CAR_NAME
	local function piece(name, centre, size, parent)
		local p = Instance.new("MeshPart")
		p.Name = name
		p.Size = size * k
		p.CFrame = at * turn * CFrame.new(centre * k)
		p.Color = Color3.new(0.64, 0.64, 0.64)
		p.Material = Enum.Material.Plastic
		p.Anchored = true
		p.Parent = parent
		return p
	end
	for _, b in BODY do
		piece(b[1], b[2], b[3], model)
	end
	for _, w in WHEELS do
		local label, hub, width = w[1], w[2], w[3]
		local holder = model
		if not flat then
			holder = Instance.new("Model")
			holder.Name = "wheel_" .. label
			holder.Parent = model
		end
		local out = if hub.X > 0 then 1 else -1 -- outboard side (car right is +X)
		piece("wheel_" .. label .. "_tyre", hub, Vector3.new(width, 0.72, 0.72), holder)
		piece("wheel_" .. label .. "_mark", hub, Vector3.new(width - 0.002, 0.61, 0.61), holder)
		piece("wheel_" .. label .. "_rim", hub, Vector3.new(width - 0.036, 0.478, 0.478), holder)
		piece("wheel_" .. label .. "_accent", hub + Vector3.new(out * (width / 2 - 0.03), 0, 0), Vector3.new(0.03, 0.1, 0.1), holder)
	end
	return model
end

-- where the part-built car puts its hubs (metres): x, forward
local HUBS = { { -0.80, 1.95 }, { 0.80, 1.95 }, { -0.78, -1.65 }, { 0.78, -1.65 } }
local livery = { primary = Color3.fromRGB(20, 60, 200), accent = Color3.fromRGB(255, 120, 0) }

local cases = {
	{ "Y-up, facing +Z, metres", CFrame.Angles(0, math.pi, 0), 1, false },
	{ "Z-up kept, studs", CFrame.Angles(-math.pi / 2, 0, 0), S, false },
	{ "flattened wheels, studs", CFrame.Angles(0, math.pi / 2, 0), S, true },
	{ "upside-down axis swap, centimetres", CFrame.Angles(math.pi, 0, math.pi / 2), 100, false },
}
for _, case in cases do
	local name, turn, k, flat = case[1], case[2], case[3], case[4]
	local before = failures
	local template = fakeImport(turn, CFrame.new(12, 3, -40), k, flat)
	local ok, car = pcall(CarModel.fromImported, template, livery, {})
	check(ok, name .. ": fromImported ran (" .. tostring(car) .. ")")
	if ok then
		for i, w in car.wheels do
			local want = Vector3.new(HUBS[i][1] * S, 0.36 * S, -HUBS[i][2] * S)
			check(near(w.offset.Position, want, 0.02 * S), string.format("%s: wheel %d hub at %s, want %s", name, i, tostring(w.offset.Position), tostring(want)))
			check(near(w.offset.UpVector, Vector3.yAxis, 1e-3), name .. ": wheel " .. i .. " upright")
		end
		-- body parts ride on the root through welds (not simulated here), so check
		-- them before moving: car-local offsets with the root at the origin
		local paint = car.model:FindFirstChild("body_paint", true)
		local rel = car.root.CFrame:PointToObjectSpace(paint.CFrame.Position)
		local want = (BODY[1][2] - Vector3.new(0, 0, 0.35)) * S -- origin sits 1.65 m ahead of the rear axle
		check(near(rel, want, 0.02 * S), string.format("%s: body at %s, want %s", name, tostring(rel), tostring(want)))
		-- drive it somewhere: wheels stay on their hubs while steering and spinning
		local cf = CFrame.new(500, 20, -300) * CFrame.Angles(0, 1.1, 0)
		car:setPose(cf, 0.25, { 1.3, 0.4, 2.0, 5.5 })
		for i, w in car.wheels do
			local tyre = w.model:FindFirstChild("wheel_" .. ({ "FL", "FR", "RL", "RR" })[i] .. "_tyre", true)
			check(tyre ~= nil and near(tyre.CFrame.Position, cf:PointToWorldSpace(w.offset.Position), 0.01 * S), name .. ": tyre " .. i .. " follows the pose")
		end
		check(near(car.root.CFrame.Position, cf.Position, 1e-3), name .. ": root follows the pose")
		check(paint.Color == livery.primary, name .. ": livery on body_paint")
		check(car.model:FindFirstChild("body_accent", true).Color == livery.accent, name .. ": accent colour")
		local rim = car.model:FindFirstChild("wheel_FL_rim", true)
		check(rim.Material == Enum.Material.Metal, name .. ": rims are metal")
		check(car.model:FindFirstChild("body_light", true).Material == Enum.Material.Neon, name .. ": rain light glows")
		check(#car.driverParts == 2, name .. ": helmet and visor hide in the cockpit view")
		local s = car.model:GetAttribute("TestScale") or 1
		check(math.abs(s * k - S) < 0.01 * S, string.format("%s: scaled to studs (%.3f)", name, s * k))
	end
	print(string.format("%-36s %s", name, if failures == before then "ok" else "FAILED"))
end

-- CarModel.create picks the template up from ReplicatedStorage
local RS = H.game:GetService("ReplicatedStorage")
local template = fakeImport(CFrame.identity, CFrame.identity, 1, false)
template.Parent = RS
local car = CarModel.create(livery, { name = "MyCar" })
check(car.model:FindFirstChild("body_paint", true) ~= nil, "create() uses the imported car")
template:Destroy()
local built = CarModel.create(livery, { name = "MyCar" })
check(built.model:FindFirstChild("body_paint", true) == nil, "create() falls back to the part-built car")
local broken = fakeImport(CFrame.identity, CFrame.identity, 1, false)
broken:FindFirstChild("wheel_RR"):Destroy()
broken.Parent = RS
local fallback = CarModel.create(livery, {})
check(#fallback.wheels == 4 and fallback.model:FindFirstChild("body_paint", true) == nil, "a broken import falls back to parts")
broken:Destroy()

print(if failures == 0 then "PASS" else string.format("FAIL (%d)", failures))
if failures > 0 then
	require("@lune/process").exit(1)
end
