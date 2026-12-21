-- Other players' cars on the same circuit, drawn from the poses the server
-- relays. Poses are buffered and shown slightly in the past so the motion
-- is interpolated smoothly between updates.

local Players = game:GetService("Players")

local Shared = game:GetService("ReplicatedStorage"):WaitForChild("ApexGP")
local Config = require(Shared:WaitForChild("Config"))
local Net = require(Shared:WaitForChild("Net"))
local CarModel = require(Shared:WaitForChild("Build"):WaitForChild("CarModel"))
local Ui = require(Shared:WaitForChild("Ui"))

local RemoteCars = {}
RemoteCars.__index = RemoteCars

local DELAY = 1.5 / Config.POSE_RATE -- render this far behind the newest pose
local TIMEOUT = 6
local WHEEL_R = 0.36

local function lerpAngle(a: number, b: number, t: number): number
	local d = math.atan2(math.sin(b - a), math.cos(b - a))
	return a + d * t
end

function RemoteCars.new(circuitId: string, origin: Vector3, parent: Instance)
	local self = setmetatable({}, RemoteCars)
	self.circuit = circuitId
	self.origin = origin
	self.parent = parent
	self.cars = {} -- userId -> entry
	self.conns = {}
	table.insert(self.conns, Players.PlayerRemoving:Connect(function(p)
		self:_remove(p.UserId)
	end))
	return self
end

function RemoteCars:_add(player: Player)
	local view = CarModel.create(Config.liveryFor(player.UserId), { name = "Car_" .. player.Name })
	view.model.Parent = self.parent
	local tag = Ui.new("BillboardGui", {
		Name = "NameTag",
		Size = UDim2.fromOffset(160, 30),
		StudsOffset = Vector3.new(0, 5.5, 0),
		MaxDistance = 450,
		LightInfluence = 0,
		Adornee = view.root,
	}, view.model)
	Ui.label(tag, player.DisplayName, {
		Size = UDim2.fromScale(1, 1),
		Font = Ui.BOLD,
		TextSize = 16,
		TextStrokeTransparency = 0.4,
	})
	local entry = { player = player, view = view, snaps = {}, last = os.clock(), spin = 0, pose = nil }
	self.cars[player.UserId] = entry
	-- leave the circuit -> remove the car
	table.insert(self.conns, player:GetAttributeChangedSignal(Net.CIRCUIT_ATTRIBUTE):Connect(function()
		if player:GetAttribute(Net.CIRCUIT_ATTRIBUTE) ~= self.circuit then
			self:_remove(player.UserId)
		end
	end))
	return entry
end

function RemoteCars:_remove(userId: number)
	local e = self.cars[userId]
	if e then
		e.view:destroy()
		self.cars[userId] = nil
	end
end

function RemoteCars:onPose(userId: number, x, y, z, yaw, pitch, roll, steer, speed)
	if userId == Players.LocalPlayer.UserId then
		return
	end
	local player = Players:GetPlayerByUserId(userId)
	if not player or player:GetAttribute(Net.CIRCUIT_ATTRIBUTE) ~= self.circuit then
		return
	end
	local e = self.cars[userId] or self:_add(player)
	local now = os.clock()
	e.last = now
	table.insert(e.snaps, { t = now, x = x, y = y, z = z, yaw = yaw, pitch = pitch, roll = roll, steer = steer, speed = speed })
	while #e.snaps > 8 do
		table.remove(e.snaps, 1)
	end
end

--- Move the cars; returns their positions (x, z in metres) for the minimap.
function RemoteCars:update(dt: number): { Vector2 }
	local now = os.clock()
	local at = now - DELAY
	local out = {}
	for uid, e in self.cars do
		if now - e.last > TIMEOUT then
			self:_remove(uid)
			continue
		end
		local snaps = e.snaps
		local a, b = snaps[1], snaps[#snaps]
		for i = 1, #snaps - 1 do
			if snaps[i].t <= at and snaps[i + 1].t >= at then
				a, b = snaps[i], snaps[i + 1]
				break
			end
		end
		local t = 0
		if b.t > a.t then
			t = math.clamp((at - a.t) / (b.t - a.t), 0, 1)
		end
		if at > b.t then
			a, t = b, 0
		end
		local x = a.x + (b.x - a.x) * t
		local y = a.y + (b.y - a.y) * t
		local z = a.z + (b.z - a.z) * t
		local yaw = lerpAngle(a.yaw, b.yaw, t)
		local speed = a.speed + (b.speed - a.speed) * t
		e.spin += speed / WHEEL_R * dt
		local cf = CarModel.frameFor(self.origin, x, y, z, yaw, a.pitch, a.roll)
		e.view:setPose(cf, a.steer + (b.steer - a.steer) * t, { e.spin, e.spin, e.spin, e.spin })
		table.insert(out, Vector2.new(x, z))
	end
	return out
end

function RemoteCars:destroy()
	for uid in self.cars do
		self:_remove(uid)
	end
	for _, c in self.conns do
		c:Disconnect()
	end
	self.conns = {}
end

return RemoteCars
