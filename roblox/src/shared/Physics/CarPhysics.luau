-- Single-seater vehicle dynamics: planar bicycle model with combined-slip
-- tyres, load transfer, aerodynamic drag and downforce, an engine torque
-- curve and an 8-speed gearbox. No ERS, no DRS: a plain starter car.
--
-- Units are SI (metres, seconds, kg). Frame: Y up; heading `yaw` gives
-- forward (sin yaw, 0, cos yaw) and left (cos yaw, 0, -sin yaw). A positive
-- yaw rate turns the car left. The simulation is client-side and fixed-step
-- (240 Hz); Roblox only displays the result.

local TrackWorld = require(script.Parent.TrackWorld)

local SURFACE_PARAMS = TrackWorld.SURFACE_PARAMS

local CarPhysics = {}
CarPhysics.__index = CarPhysics

local CAR = {
	mass = 810, -- kg incl. driver
	iz = 1250, -- yaw inertia kg m^2
	a = 1.95, -- CG -> front axle (m)
	b = 1.65, -- CG -> rear axle (m)
	cgH = 0.29,
	trackF = 1.6,
	trackR = 1.56,
	wheelR = 0.36,
	halfWidth = 0.98,
	noseLen = 3.1,
	tailLen = 2.6,
	mu = 1.65,
	muRear = 1.1, -- wider rear tyres (also keeps the starter car stable)
	tyreB = 16,
	tyreBRear = 19,
	tyreC = 1.5,
	cdA = 1.05,
	clA = 4.2,
	aeroFront = 0.42,
	brakeMax = 46000,
	brakeBias = 0.6,
	rpmIdle = 4000,
	rpmMax = 12500,
	rpmLimit = 12600,
	-- redline speed (km/h) in each gear
	gearTop = { 104, 140, 172, 204, 236, 267, 299, 336 },
	driveEff = 0.92,
	steerMax = 0.34,
}
CarPhysics.CAR = CAR

local RHO = 1.225
local G = 9.81

local TORQUE = { { 3000, 260 }, { 5000, 340 }, { 7000, 420 }, { 9000, 460 }, { 10500, 472 }, { 11500, 462 }, { 12200, 448 }, { 12600, 420 } }

local function torqueAt(rpm: number): number
	-- V6 turbo-like curve, Nm
	if rpm <= TORQUE[1][1] then
		return TORQUE[1][2]
	end
	for k = 2, #TORQUE do
		if rpm <= TORQUE[k][1] then
			local r0, t0 = TORQUE[k - 1][1], TORQUE[k - 1][2]
			local r1, t1 = TORQUE[k][1], TORQUE[k][2]
			return t0 + (t1 - t0) * (rpm - r0) / (r1 - r0)
		end
	end
	return 0
end
CarPhysics.torqueAt = torqueAt

local function clamp(v: number, lo: number, hi: number): number
	if v < lo then
		return lo
	elseif v > hi then
		return hi
	end
	return v
end

local function sign(v: number): number
	if v > 0 then
		return 1
	elseif v < 0 then
		return -1
	end
	return 0
end

export type Input = { throttle: number, brake: number, steer: number }

function CarPhysics.new(world, opts: { [string]: any }?)
	local self = setmetatable({}, CarPhysics)
	self.world = world
	local p = table.clone(CAR)
	if opts then
		for k, v in opts do
			p[k] = v
		end
	end
	p.L = p.a + p.b
	self.p = p
	-- overall ratio (engine rev / wheel rev) per gear from the redline speed
	self.ratios = {}
	for i, kmh in p.gearTop do
		self.ratios[i] = (p.rpmMax * 2 * math.pi / 60) / (kmh / 3.6 / p.wheelR)
	end
	self.assists = { tc = true, abs = true, autoGear = true, steer = true }
	self.q = TrackWorld.makeHit()
	self.wq = { TrackWorld.makeHit(), TrackWorld.makeHit(), TrackWorld.makeHit(), TrackWorld.makeHit() }
	self._corners = {}
	for k = 1, 8 do
		self._corners[k] = { x = 0, z = 0, rx = 0, rz = 0 }
	end
	self:reset({ x = 0, y = 0, z = 0, yaw = 0 })
	return self
end

function CarPhysics:reset(pose)
	self.x = pose.x
	self.z = pose.z
	self.y = pose.y or 0
	self.yaw = pose.yaw
	self.vx = 0
	self.vz = 0
	self.r = 0
	self.u = 0
	self.v = 0
	self.steer = 0
	self.gear = 1
	self.rpm = self.p.rpmIdle
	self.shiftTimer = 0
	self.ax = 0
	self.ay = 0
	self.slipF = 0
	self.slipR = 0
	self.wheelspin = 0
	self.lockF = 0
	self.lockR = 0
	self.stability = 0
	self.wheelAngle = { 0, 0, 0, 0 }
	self.wheelSurf = { 0, 0, 0, 0 }
	self.wheelLat = { 0, 0, 0, 0 }
	self.hold = false
	self.reverseTimer = 0
	self.impact = 0
	self.pitch = 0
	self.roll = 0
	self.drive = 0
	self.throttleIn = 0
	self.brakeIn = 0
	self.hint = -1
	local q = self.world:locate(self.x, self.z, -1, self.q)
	self.hint = q.i
	self.y = q.y
end

function CarPhysics:speed(): number
	return math.sqrt(self.vx * self.vx + self.vz * self.vz)
end

function CarPhysics:speedKmh(): number
	return self:speed() * 3.6
end

function CarPhysics:shiftUp()
	if self.gear < #self.ratios and self.gear >= 0 then
		self.gear = if self.gear == 0 then 1 else self.gear + 1
		self.shiftTimer = 0.05
	elseif self.gear == -1 then
		self.gear = 1
	end
end

function CarPhysics:shiftDown()
	if self.gear > 1 then
		self.gear -= 1
		self.shiftTimer = 0.05
	elseif self.gear == 1 and self:speed() < 2 then
		self.gear = -1
	end
end

local CORNER_PTS = {
	{ CAR.noseLen, CAR.halfWidth * 0.98 },
	{ CAR.noseLen, -CAR.halfWidth * 0.98 },
	{ -CAR.tailLen, CAR.halfWidth * 0.55 },
	{ -CAR.tailLen, -CAR.halfWidth * 0.55 },
	{ 0.5, CAR.halfWidth },
	{ 0.5, -CAR.halfWidth },
	{ -1.6, CAR.halfWidth },
	{ -1.6, -CAR.halfWidth },
}

--- Contact points of the body (nose, tail, sides) in world space.
function CarPhysics:corners()
	local sy = math.sin(self.yaw)
	local cy = math.cos(self.yaw)
	for k, pt in CORNER_PTS do
		local f, l = pt[1], pt[2]
		local c = self._corners[k]
		-- forward (sy, cy), left (cy, -sy)
		c.rx = sy * f + cy * l
		c.rz = cy * f - sy * l
		c.x = self.x + c.rx
		c.z = self.z + c.rz
	end
	return self._corners
end

--- Impulse response for a contact point penetrating a wall with normal n.
function CarPhysics:applyWallContact(c, nx: number, nz: number, pen: number): number
	local m = self.p.mass
	local I = self.p.iz
	-- push out
	self.x += nx * pen
	self.z += nz * pen
	-- velocity of the contact point: v + w x r, w about +y: (r.z w, -r.x w)
	local vpx = self.vx + c.rz * self.r
	local vpz = self.vz - c.rx * self.r
	local vn = vpx * nx + vpz * nz
	if vn >= 0 then
		return 0
	end
	local rn = c.rz * nx - c.rx * nz -- torque arm (r x n)
	local e = 0.18
	local jn = (-(1 + e) * vn) / (1 / m + (rn * rn) / I)
	-- tangential friction impulse
	local tx = -nz
	local tz = nx
	local vt = vpx * tx + vpz * tz
	local rt = c.rz * tx - c.rx * tz
	local jt = -vt / (1 / m + (rt * rt) / I)
	local jtMax = 0.35 * jn
	jt = clamp(jt, -jtMax, jtMax)
	self.vx += (jn * nx + jt * tx) / m
	self.vz += (jn * nz + jt * tz) / m
	self.r += (rn * jn + rt * jt) / I
	local hit = -vn
	self.impact = math.max(self.impact, hit)
	return hit
end

local function loadSens(Fz: number, Fz0: number): number
	return clamp(1 - 0.07 * (Fz / Fz0 - 1), 0.82, 1.05)
end

local function ellipse(Fx: number, cap: number): number
	local r = Fx / cap
	return math.sqrt(math.max(0.04, 1 - r * r))
end

--- Advance the simulation by dt seconds. input: throttle, brake (0..1),
--- steer (-1..1, positive = left).
function CarPhysics:step(dt: number, input: Input)
	local p = self.p
	local m = p.mass
	local sy = math.sin(self.yaw)
	local cy = math.cos(self.yaw)
	-- body-frame velocity
	local u = self.vx * sy + self.vz * cy
	local v = self.vx * cy - self.vz * sy
	local speed = math.sqrt(u * u + v * v)

	-- ground ------------------------------------------------------------
	local q = self.world:locate(self.x, self.z, self.hint, self.q)
	self.hint = q.i
	self.y = q.y
	local along = sy * q.tx + cy * q.tz -- heading vs track direction
	local grade = q.slope * along
	local gEff = clamp(G + q.vcurv * u * u, 0.25 * G, 3 * G)

	-- wheel surfaces (FL, FR, RL, RR)
	local gripF, gripR, rollDrag, vdrag = 0, 0, 0, 0
	for k = 1, 4 do
		local f = if k <= 2 then p.a else -p.b
		local half = if k <= 2 then p.trackF / 2 else p.trackR / 2
		local l = if k % 2 == 1 then half else -half
		local wx = self.x + sy * f + cy * l
		local wz = self.z + cy * f - sy * l
		local wq = self.world:locate(wx, wz, self.hint, self.wq[k], 6)
		self.wheelSurf[k] = wq.surf
		self.wheelLat[k] = if wq.lat > 0 then wq.lat - wq.wl else -wq.lat - wq.wr -- > 0 beyond the white line
		local sp = SURFACE_PARAMS[wq.surf]
		if k <= 2 then
			gripF += sp.grip / 2
		else
			gripR += sp.grip / 2
		end
		rollDrag += sp.drag / 4
		vdrag += sp.vdrag / 4
	end

	-- steering ------------------------------------------------------------
	-- speed-sensitive lock; extra lock is allowed in the direction that
	-- points the front wheels along the direction of travel (catching slides)
	local maxSteer
	if self.assists.steer then
		maxSteer = math.min(p.steerMax, 0.045 + 4.6 / math.max(speed, 1))
	else
		maxSteer = math.min(p.steerMax, 0.06 + 6.5 / math.max(speed, 1))
	end
	local beta = if speed > 3 then math.atan2(v, math.max(math.abs(u), 3)) else 0 -- body slip, + = sliding left
	if sign(input.steer) == sign(beta) and beta ~= 0 then
		maxSteer = math.min(p.steerMax, maxSteer + math.abs(beta))
	end
	local target = clamp(input.steer, -1, 1) * maxSteer
	local rate = (if math.abs(target) > math.abs(self.steer) then 1.6 else 2.6) * (0.4 + maxSteer)
	self.steer += clamp(target - self.steer, -rate * dt, rate * dt)
	local delta = self.steer

	-- aero & loads -------------------------------------------------------
	local qd = 0.5 * RHO * u * u
	local drag = qd * p.cdA
	local df = qd * p.clA
	local wF = (m * gEff * p.b) / p.L + df * p.aeroFront - (m * self.ax * p.cgH) / p.L
	local wR = (m * gEff * p.a) / p.L + df * (1 - p.aeroFront) + (m * self.ax * p.cgH) / p.L
	local Fzf = math.max(wF, 300)
	local Fzr = math.max(wR, 300)
	local muF = p.mu * gripF * loadSens(Fzf, (m * G * p.b) / p.L)
	local muR = p.mu * p.muRear * gripR * loadSens(Fzr, (m * G * p.a) / p.L)

	-- engine / gearbox ---------------------------------------------------
	local throttleIn = if self.hold then 0 else clamp(input.throttle, 0, 1)
	local brakeIn = clamp(input.brake, 0, 1)
	self.shiftTimer = math.max(0, self.shiftTimer - dt)
	-- reverse: hold the brake while stopped
	if self.gear > 0 and speed < 0.8 and brakeIn > 0.5 and throttleIn < 0.05 then
		self.reverseTimer += dt
		if self.reverseTimer > 0.6 and self.assists.autoGear then
			self.gear = -1
		end
	elseif self.gear == -1 and throttleIn > 0.1 and u > -0.8 then
		self.gear = 1
		self.reverseTimer = 0
	else
		self.reverseTimer = 0
	end

	local throttle = throttleIn
	local brake = brakeIn
	if self.gear == -1 then
		-- in reverse the brake pedal drives backwards, the throttle brakes
		throttle = brakeIn
		brake = throttleIn
	end
	local gearIdx = math.max(self.gear, 1)
	local ratio = if self.gear == -1 then self.ratios[1] else self.ratios[gearIdx]
	local wheelRpm = (math.abs(u) / p.wheelR) * 60 / (2 * math.pi)
	local rpm = wheelRpm * ratio
	local roadRpm = rpm -- engine speed if the clutch were fully closed
	local launchRpm = p.rpmIdle + throttle * 5500
	local clutchSlip = false
	if rpm < launchRpm and self.gear ~= 0 then
		rpm = math.max(rpm, math.min(launchRpm, p.rpmIdle + 7000))
		clutchSlip = true
	end
	if self.hold then
		rpm = p.rpmIdle + clamp(input.throttle, 0, 1) * 8000
	end
	local Fdrive = 0
	if self.gear ~= 0 and self.shiftTimer <= 0 and not self.hold then
		local T = if rpm >= p.rpmLimit then 0 else torqueAt(rpm)
		Fdrive = (T * ratio * p.driveEff / p.wheelR) * throttle
		if self.gear == -1 then
			Fdrive = -math.min(Fdrive, 3500) * (if u < -5 then 0 else 1)
		end
	end
	-- engine braking
	if self.gear > 0 and throttle < 0.05 and u > 1 then
		Fdrive -= 900 + 900 * (rpm / p.rpmMax)
	end
	self.rpm += (rpm - self.rpm) * math.min(1, dt * 25)

	-- automatic gearbox
	if self.assists.autoGear and self.gear > 0 and self.shiftTimer <= 0 then
		if self.rpm > 12150 and self.gear < #self.ratios and not clutchSlip then
			self:shiftUp()
		elseif self.gear > 1 then
			local lower = wheelRpm * self.ratios[self.gear - 1]
			if lower < 11400 and (roadRpm < 7600 or (brake > 0.3 and lower < 10800)) then
				self:shiftDown()
			end
		end
	end

	-- tyres ----------------------------------------------------------------
	local sgnU = if u >= 0 then 1 else -1
	local uEff = math.max(math.abs(u), 5)
	local alphaF = math.atan2(v + p.a * self.r, uEff) - delta * sgnU
	local alphaR = math.atan2(v - p.b * self.r, uEff)
	local FyF0 = -muF * Fzf * math.sin(p.tyreC * math.atan(p.tyreB * alphaF))
	local FyR0 = -muR * Fzr * math.sin(p.tyreC * math.atan(p.tyreBRear * alphaR))
	local capF = muF * Fzf
	local capR = muR * Fzr
	-- grip left for longitudinal force on the friction ellipse
	local roomF = math.sqrt(math.max(0, capF * capF - FyF0 * FyF0))
	local roomR = math.sqrt(math.max(0, capR * capR - FyR0 * FyR0))

	-- longitudinal
	local brakeF = brake * p.brakeMax * p.brakeBias
	local brakeR = brake * p.brakeMax * (1 - p.brakeBias)
	local Fxf = -brakeF * sgnU
	local Fxr = Fdrive - brakeR * sgnU
	self.lockF = 0
	self.lockR = 0
	self.wheelspin = 0
	-- front axle: brakes only
	if math.abs(Fxf) > 0 then
		if self.assists.abs then
			local lim = math.max(0.4 * capF, roomF * 0.98)
			if math.abs(Fxf) > lim then
				Fxf = sign(Fxf) * lim
			end
		elseif math.abs(Fxf) > capF then
			Fxf = sign(Fxf) * capF * 0.8
			self.lockF = 1
		end
	end
	-- rear axle: drive and brakes. Slip angle at which the rear tyre peaks;
	-- past it the assists back off.
	local peakR = math.tan(math.pi / (2 * p.tyreC)) / p.tyreBRear
	local overR = math.abs(alphaR) - 0.8 * peakR
	local driving = Fdrive > 0 and brake < 0.05
	if driving and self.assists.tc then
		local lim = math.max(0.1 * capR, roomR * 0.8)
		if overR > 0 then
			lim *= math.max(0.1, 1 - overR * 14)
		end
		if Fxr > lim then
			Fxr = lim
		end
	elseif not driving and self.assists.abs and math.abs(Fxr) > 0 then
		local lim = math.max(0.3 * capR, roomR * 0.85)
		if math.abs(Fxr) > lim then
			Fxr = sign(Fxr) * lim
		end
	end
	if math.abs(Fxr) > capR then
		Fxr = sign(Fxr) * capR * 0.82
		if Fdrive > 0 and sign(Fxr) == sgnU then
			self.wheelspin = 1
		else
			self.lockR = 1
		end
	end
	local Fyf = FyF0 * (if self.lockF == 1 then 0.15 else ellipse(Fxf, capF))
	local Fyr = FyR0 * (if self.lockR == 1 or self.wheelspin == 1 then 0.35 else ellipse(Fxr, capR))
	self.slipF = math.abs(alphaF)
	self.slipR = math.abs(alphaR)

	-- stationary: no rolling backwards on slopes when braking/holding
	local standing = speed < 0.6 and (brake > 0.1 or self.hold) and throttle < 0.05

	-- forces ---------------------------------------------------------------
	local cd = math.cos(delta)
	local sd = math.sin(delta)
	local roll = (0.012 * m * G + rollDrag * m * G + vdrag * m * G * math.abs(u)) * sgnU * math.min(1, math.abs(u) / 1.5)
	local Fx = Fxr + Fxf * cd - Fyf * sd - drag * sgnU - roll - m * G * grade
	local Fy = Fyr + Fyf * cd + Fxf * sd
	local Mz = p.a * (Fyf * cd + Fxf * sd) - p.b * Fyr - self.r * 900
	-- stability assist (part of TC): a yaw moment against oversteer, the way
	-- per-wheel braking would do it on a road car
	self.stability = 0
	if self.assists.tc and u > 8 then
		local excess = math.abs(alphaR) - math.abs(alphaF) - 0.015
		if excess > 0 and math.abs(alphaR) > 0.6 * peakR then
			local k = math.min(1, excess / 0.06)
			Mz -= sign(self.r) * k * 0.3 * capR * p.b
			self.stability = k
		end
	end

	-- brakes cannot push a nearly stopped car backwards
	if math.abs(u) < 1.0 and brake > 0 and sign(Fx) ~= sgnU and math.abs(Fdrive) < 1 then
		Fx = -u * m / math.max(dt, 1e-3) * 0.5
	end

	local axB = Fx / m
	local ayB = Fy / m
	self.ax += (axB - self.ax) * math.min(1, dt * 20)
	self.ay += (ayB - self.ay) * math.min(1, dt * 20)

	-- integrate in the world frame
	self.vx += (axB * sy + ayB * cy) * dt
	self.vz += (axB * cy - ayB * sy) * dt
	self.r += (Mz / p.iz) * dt

	-- low-speed kinematic blend keeps parking-speed handling sane
	u = self.vx * sy + self.vz * cy
	v = self.vx * cy - self.vz * sy
	local sp2 = math.sqrt(u * u + v * v)
	if sp2 < 4.5 then
		local k = clamp((sp2 - 1.0) / 3.5, 0, 1)
		local rKin = (u * math.tan(delta)) / p.L
		self.r = self.r * k + rKin * (1 - k)
		v = v * k + rKin * p.b * (1 - k)
		self.vx = u * sy + v * cy
		self.vz = u * cy - v * sy
	end
	if standing then
		self.vx *= 0.8
		self.vz *= 0.8
		self.r *= 0.8
	end
	if self.hold then
		self.vx = 0
		self.vz = 0
		self.r = 0
	end

	self.yaw += self.r * dt
	self.x += self.vx * dt
	self.z += self.vz * dt

	-- walls ------------------------------------------------------------------
	self.impact = 0
	self.world:collide(self)

	-- visual attitude -------------------------------------------------------
	local sy2 = math.sin(self.yaw)
	local cy2 = math.cos(self.yaw)
	self.u = self.vx * sy2 + self.vz * cy2
	self.v = self.vx * cy2 - self.vz * sy2
	local pitchT = math.atan(grade) - clamp(self.ax, -60, 30) * 0.0011
	local rollT = clamp(self.ay, -60, 60) * 0.0013
	local ka = math.min(1, dt * 8)
	self.pitch += (pitchT - self.pitch) * ka
	self.roll += (rollT - self.roll) * ka
	local spin = (self.u / p.wheelR) * dt
	for w = 1, 4 do
		local front = w <= 2
		local s = spin
		if (front and self.lockF == 1) or (not front and self.lockR == 1) then
			s = 0
		end
		if not front and self.wheelspin == 1 then
			s = spin * 1.8 + 0.3 * dt * 60
		end
		self.wheelAngle[w] += s
	end
	self.drive = Fdrive
	self.brakeIn = brake
	self.throttleIn = throttle
end

return CarPhysics
