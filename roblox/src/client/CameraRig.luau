-- Chase, far chase, T-cam and cockpit cameras for the driven car.
-- Works in metres (physics frame) and converts to studs for the Camera.

local Workspace = game:GetService("Workspace")

local Shared = game:GetService("ReplicatedStorage"):WaitForChild("ApexGP")
local Config = require(Shared:WaitForChild("Config"))

local S = Config.STUDS_PER_METER

local CameraRig = {}
CameraRig.__index = CameraRig

CameraRig.MODES = { "chase", "far", "tcam", "cockpit" }
CameraRig.LABELS = { chase = "Chase cam", far = "Far chase", tcam = "T-cam", cockpit = "Cockpit" }

function CameraRig.new(world, origin: Vector3)
	local self = setmetatable({}, CameraRig)
	self.world = world
	self.origin = origin
	self.index = 1
	self.mode = "chase"
	self.camYaw = 0
	self.pos = Vector3.zero
	self.initialised = false
	self.shake = 0
	self.rng = Random.new()
	return self
end

function CameraRig:setIndex(i: number)
	self.index = ((i - 1) % #CameraRig.MODES) + 1
	self.mode = CameraRig.MODES[self.index]
	self.initialised = false
end

function CameraRig:next(): string
	self:setIndex(self.index + 1)
	return CameraRig.LABELS[self.mode]
end

function CameraRig:label(): string
	return CameraRig.LABELS[self.mode]
end

local function wrap(a: number): number
	return math.atan2(math.sin(a), math.cos(a))
end

--- carFrame: the car's CFrame in studs (as given to CarModel:setPose).
function CameraRig:update(car, carFrame: CFrame, carView, dt: number)
	local cam = Workspace.CurrentCamera
	cam.CameraType = Enum.CameraType.Scriptable
	local speed = car:speed()
	local inside = self.mode == "cockpit" or self.mode == "tcam"
	if carView then
		carView:setDriverVisible(self.mode ~= "cockpit")
	end
	if inside then
		-- fixed to the car body (car frame: forward = -Z, metres -> studs)
		local eye, target
		if self.mode == "cockpit" then
			eye, target = Vector3.new(0, 0.86, -0.5), Vector3.new(0, 0.62, -12)
		else
			eye, target = Vector3.new(0, 1.12, 0.2), Vector3.new(0, 0.7, -14)
		end
		local e = carFrame:PointToWorldSpace(eye * S)
		local t = carFrame:PointToWorldSpace(target * S)
		local s = self.shake * math.min(speed / 30, 1)
		e += Vector3.new(0, (self.rng:NextNumber() - 0.5) * s * 0.01 * S, 0)
		cam.CFrame = CFrame.lookAt(e, t, carFrame.UpVector)
		cam.FieldOfView = if self.mode == "cockpit" then 72 else 66
	else
		local far = self.mode == "far"
		local dist = if far then 9.5 else 6.6
		local height = if far then 3.0 else 1.85
		-- camera heading lags the car (shows slides) and leans into the velocity
		local velYaw = if speed > 3 then math.atan2(car.vx, car.vz) else car.yaw
		local want = car.yaw + wrap(velYaw - car.yaw) * 0.35
		if not self.initialised then
			self.camYaw = want
		end
		self.camYaw += wrap(want - self.camYaw) * math.min(1, dt * 6)
		local bx = car.x - math.sin(self.camYaw) * dist
		local bz = car.z - math.cos(self.camYaw) * dist
		local by = car.y + height
		local gy = self.world:heightAt(bx, bz, car.hint)
		by = math.max(by, gy + 1.0)
		local target = Vector3.new(bx, by, bz)
		if not self.initialised then
			self.pos = target
		end
		local k = math.min(1, dt * 12)
		local ky = math.min(1, dt * 4)
		local p = self.pos
		self.pos = Vector3.new(p.X + (target.X - p.X) * k, p.Y + (target.Y - p.Y) * ky, p.Z + (target.Z - p.Z) * k)
		local s = self.shake * 0.04
		local shake = Vector3.new((self.rng:NextNumber() - 0.5) * s, (self.rng:NextNumber() - 0.5) * s, 0)
		local look = Vector3.new(car.x + math.sin(car.yaw) * 4.5, car.y + 0.9, car.z + math.cos(car.yaw) * 4.5)
		cam.CFrame = CFrame.lookAt(self.origin + (self.pos + shake) * S, self.origin + look * S)
		cam.FieldOfView = 58 + math.min(speed / 90, 1) * 10
	end
	self.shake *= math.exp(-dt * 6)
	self.initialised = true
end

--- Slow orbit around a point (studs) for the intro card.
function CameraRig:orbit(center: Vector3, angle: number, dist: number, height: number)
	local cam = Workspace.CurrentCamera
	cam.CameraType = Enum.CameraType.Scriptable
	local eye = center + Vector3.new(math.sin(angle) * dist, height, math.cos(angle) * dist)
	cam.CFrame = CFrame.lookAt(eye, center + Vector3.new(0, 0.6 * S, 0))
	cam.FieldOfView = 45
end

return CameraRig
