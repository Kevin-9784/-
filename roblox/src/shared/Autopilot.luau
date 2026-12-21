-- Simple driver used for the attract/demo laps and for automated lap tests:
-- pure-pursuit steering along the centreline and a curvature-based speed plan.

local CarPhysics = require(script.Parent.Physics.CarPhysics)
local CAR = CarPhysics.CAR

local Autopilot = {}
Autopilot.__index = Autopilot

function Autopilot.new(world, car, opts: { pace: number?, lineOffset: number? }?)
	local self = setmetatable({}, Autopilot)
	self.world = world
	self.car = car
	local pace = (opts and opts.pace) or 0.88
	self.pace = pace
	self.lineOffset = (opts and opts.lineOffset) or 0
	local n = world.n
	-- curvature from the heading change over +-3 samples
	local k = table.create(n)
	for i = 0, n - 1 do
		local a = math.atan2(world.tx[(i - 3) % n], world.tz[(i - 3) % n])
		local b = math.atan2(world.tx[(i + 3) % n], world.tz[(i + 3) % n])
		local d = b - a
		d = math.atan2(math.sin(d), math.cos(d))
		k[i] = math.abs(d) / (6 * world.ds)
	end
	-- grip envelope measured from the car model (skidpad test):
	-- a_max(v) ~= g * (1.55 + 0.000405 v^2)
	local g0 = 9.81 * 1.55 * pace
	local g2 = 9.81 * 0.000405 * pace
	local vmax = table.create(n)
	for i = 0, n - 1 do
		local den = k[i] - g2
		vmax[i] = if den <= 0 then 95 else math.min(95, math.sqrt(g0 / den))
	end
	-- braking envelope (backwards pass, wraps round the lap)
	for _ = 1, 2 do
		for i = n - 1, 0, -1 do
			local vj = vmax[(i + 1) % n]
			local dec = (g0 + g2 * vj * vj) * 0.92 + 0.0008 * vj * vj
			vmax[i] = math.min(vmax[i], math.sqrt(vj * vj + 2 * dec * world.ds))
		end
	end
	self.vmax = vmax
	return self
end

function Autopilot:control()
	local car = self.car
	local w = self.world
	local q = car.q
	local n = w.n
	local speed = car:speed()
	local look = 5 + speed * 0.3
	local j = (q.i + math.round(look / w.ds)) % n
	local tx = w.x[j] + w.tz[j] * self.lineOffset
	local tz = w.z[j] - w.tx[j] * self.lineOffset
	local dx = tx - car.x
	local dz = tz - car.z
	-- pure pursuit relative to the direction of travel, plus the body slip
	-- angle so the front wheels follow the velocity when the car slides
	local sy = math.sin(car.yaw)
	local cy = math.cos(car.yaw)
	local u = car.vx * sy + car.vz * cy
	local v = car.vx * cy - car.vz * sy
	local beta = if speed > 3 then math.atan2(v, math.max(u, 3)) else 0
	local fwd = dx * sy + dz * cy
	local left = dx * cy - dz * sy
	local alpha = math.atan2(left, fwd) - beta
	local L = CAR.a + CAR.b
	local delta = math.atan2(2 * L * math.sin(alpha), math.max(look, 1)) + beta * 0.8
	local maxSteer = math.min(CAR.steerMax, 0.045 + 4.6 / math.max(speed, 1))
	local steer = math.clamp(delta / maxSteer, -1, 1)
	local target = self.vmax[(q.i + 2) % n]
	local throttle, brake = 0, 0
	if speed < target - 1 then
		throttle = 1
	elseif speed < target + 0.5 then
		throttle = 0.4
	else
		brake = math.min(1, (speed - target) / 6)
	end
	-- ease off when the rear is sliding
	if car.slipR > 0.1 then
		throttle = math.min(throttle, 0.25)
	end
	return { throttle = throttle, brake = brake, steer = steer }
end

return Autopilot
