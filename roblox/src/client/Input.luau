-- Driving input: keyboard, gamepad and on-screen touch controls.
--
-- Digital keys are ramped so the car is drivable without analogue input.
-- update(dt) returns { throttle 0..1, brake 0..1, steer -1..1 (+ = left) };
-- discrete actions (shiftUp, shiftDown, camera, reset, pause, ghost, start)
-- are queued and read with takeEvents().

local UserInputService = game:GetService("UserInputService")

local Input = {}
Input.__index = Input

local KEYS = {
	throttle = { Enum.KeyCode.W, Enum.KeyCode.Up },
	brake = { Enum.KeyCode.S, Enum.KeyCode.Down, Enum.KeyCode.Space },
	left = { Enum.KeyCode.A, Enum.KeyCode.Left },
	right = { Enum.KeyCode.D, Enum.KeyCode.Right },
}

local EDGES = {
	[Enum.KeyCode.E] = "shiftUp",
	[Enum.KeyCode.RightShift] = "shiftUp",
	[Enum.KeyCode.Q] = "shiftDown",
	[Enum.KeyCode.RightControl] = "shiftDown",
	[Enum.KeyCode.C] = "camera",
	[Enum.KeyCode.R] = "reset",
	[Enum.KeyCode.P] = "pause",
	[Enum.KeyCode.Tab] = "pause",
	[Enum.KeyCode.G] = "ghost",
	[Enum.KeyCode.Return] = "start",
	[Enum.KeyCode.KeypadEnter] = "start",
	[Enum.KeyCode.ButtonR1] = "shiftUp",
	[Enum.KeyCode.ButtonL1] = "shiftDown",
	[Enum.KeyCode.ButtonY] = "camera",
	[Enum.KeyCode.ButtonX] = "reset",
	[Enum.KeyCode.ButtonStart] = "pause",
	[Enum.KeyCode.ButtonSelect] = "ghost",
	[Enum.KeyCode.ButtonA] = "start",
}

local DEAD = 0.1

local function approach(cur: number, target: number, up: number, down: number, dt: number): number
	local r = (if target > cur then up else down) * dt
	return cur + math.clamp(target - cur, -r, r)
end

function Input.new()
	local self = setmetatable({}, Input)
	self.held = {} -- KeyCode -> true
	self.throttle = 0
	self.brake = 0
	self.steer = 0
	self.events = {}
	self.pad = { throttle = 0, brake = 0, steer = 0, used = false }
	-- set by the touch controls
	self.touch = { throttle = 0, brake = 0, steer = 0, active = false }
	self.enabled = true
	self.conns = {}
	table.insert(self.conns, UserInputService.InputBegan:Connect(function(io, processed)
		self:_began(io, processed)
	end))
	table.insert(self.conns, UserInputService.InputEnded:Connect(function(io)
		self.held[io.KeyCode] = nil
		if io.KeyCode == Enum.KeyCode.ButtonR2 then
			self.pad.throttle = 0
		elseif io.KeyCode == Enum.KeyCode.ButtonL2 then
			self.pad.brake = 0
		end
	end))
	table.insert(self.conns, UserInputService.InputChanged:Connect(function(io)
		self:_changed(io)
	end))
	table.insert(self.conns, UserInputService.WindowFocusReleased:Connect(function()
		table.clear(self.held)
	end))
	return self
end

function Input:_began(io: InputObject, processed: boolean)
	-- typing in chat or a text box
	if processed and io.UserInputType == Enum.UserInputType.Keyboard then
		if io.KeyCode ~= Enum.KeyCode.Tab then
			return
		end
	end
	self.held[io.KeyCode] = true
	local ev = EDGES[io.KeyCode]
	if ev then
		table.insert(self.events, ev)
	end
	if io.KeyCode == Enum.KeyCode.ButtonA then
		self.pad.used = true
	end
end

function Input:_changed(io: InputObject)
	local kc = io.KeyCode
	if kc == Enum.KeyCode.ButtonR2 then
		self.pad.throttle = io.Position.Z
		self.pad.used = true
	elseif kc == Enum.KeyCode.ButtonL2 then
		self.pad.brake = io.Position.Z
		self.pad.used = true
	elseif kc == Enum.KeyCode.Thumbstick1 then
		local x = io.Position.X
		if math.abs(x) < DEAD then
			x = 0
		else
			x = (x - math.sign(x) * DEAD) / (1 - DEAD)
		end
		-- stick right = steer right (negative)
		self.pad.steer = -math.sign(x) * math.abs(x) ^ 1.4
		if x ~= 0 then
			self.pad.used = true
		end
	end
end

function Input:_any(list): boolean
	for _, k in list do
		if self.held[k] then
			return true
		end
	end
	return false
end

--- Queue an action from the GUI (touch buttons, menus).
function Input:push(ev: string)
	table.insert(self.events, ev)
end

function Input:takeEvents(): { string }
	local ev = self.events
	self.events = {}
	return ev
end

function Input:update(dt: number)
	if not self.enabled then
		self.throttle, self.brake, self.steer = 0, 0, 0
		return { throttle = 0, brake = 0, steer = 0 }
	end
	local kT = if self:_any(KEYS.throttle) then 1 else 0
	local kB = if self:_any(KEYS.brake) then 1 else 0
	local kS = (if self:_any(KEYS.left) then 1 else 0) - (if self:_any(KEYS.right) then 1 else 0)
	local keyboard = kT + kB + math.abs(kS) > 0
	if keyboard then
		self.pad.used = false
	end
	local throttle = approach(self.throttle, kT, 5, 9, dt)
	local brake = approach(self.brake, kB, 7, 10, dt)
	local rate = if kS == 0 then 6 else 3.2
	local steer = approach(self.steer, kS, rate, rate, dt)
	if kS ~= 0 and self.steer ~= 0 and math.sign(kS) ~= math.sign(self.steer) then
		steer = approach(self.steer, kS, 7, 7, dt)
	end
	if self.pad.used then
		throttle = math.max(self.pad.throttle, if self.held[Enum.KeyCode.ButtonA] then 1 else 0)
		brake = self.pad.brake
		steer = self.pad.steer
	end
	local t = self.touch
	if t.active then
		throttle = math.max(throttle, t.throttle)
		brake = math.max(brake, t.brake)
		if t.steer ~= 0 then
			steer = approach(self.steer, t.steer, 4, 4, dt)
		elseif not keyboard and not self.pad.used then
			steer = approach(self.steer, 0, 6, 6, dt)
		end
	end
	self.throttle, self.brake, self.steer = throttle, brake, steer
	return { throttle = throttle, brake = brake, steer = steer }
end

function Input:destroy()
	for _, c in self.conns do
		c:Disconnect()
	end
	self.conns = {}
end

return Input
