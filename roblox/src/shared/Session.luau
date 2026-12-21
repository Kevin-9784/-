-- Practice session: start lights, lap and sector timing, track limits, live
-- delta to the best lap and best-lap ghost recording. Pure logic; the client
-- wires the events to the HUD and sends personal bests to the server.

local Ghost = require(script.Parent.Ghost)

local Session = {}
Session.__index = Session

local PROFILE_STEP = 10 -- metres between delta samples
Session.PROFILE_STEP = PROFILE_STEP

export type Record = {
	best: number?,
	sectors: { number }?,
	bestSectors: { [number]: number? },
	profile: { number }?,
	laps: number,
}

function Session.emptyRecord(): Record
	return { best = nil, sectors = nil, bestSectors = {}, profile = nil, laps = 0 }
end

--- events: onLights(on, out), onSector(i, t, colour), onLap(info),
--- onMessage(text, kind), onBest(record, ghostString)
function Session.new(world, events, record: Record?, ghost: string?)
	local self = setmetatable({}, Session)
	self.world = world
	self.L = world.L
	self.sectorBounds = world.data.sectors
	self.events = events or {}
	self.record = record or Session.emptyRecord()
	self.ghost = if ghost and ghost ~= "" then Ghost.decode(ghost) else nil
	self:reset()
	return self
end

function Session:_emit(name: string, ...)
	local fn = self.events[name]
	if fn then
		fn(...)
	end
end

function Session:reset()
	self.phase = "grid" -- grid -> lights -> running
	self.lightsOn = 0
	self.lightTimer = 0
	self.lightsOutAt = 0
	self.time = 0
	self.lapStart = 0
	self.lap = 1
	self.sector = 1
	self.sectorStart = 0
	self.sectorTimes = {}
	self.lastLap = nil
	self.lastS = nil
	self.invalid = false
	self.standing = true
	self.offTimer = 0
	self.profile = {}
	self.ghostRec = Ghost.recorder()
	self.sessionBest = nil
	self.lapTimes = {}
end

function Session:startLights()
	self.phase = "lights"
	self.lightTimer = 0
	self.lightsOn = 0
	self.lightsOutAt = 5 + 0.6 + math.random() * 2.2
end

function Session:lapTime(): number
	return if self.phase == "running" then self.time - self.lapStart else 0
end

--- Live delta to the best lap at distance s (nil when unavailable).
function Session:delta(s: number): number?
	local prof = self.record.profile
	if not prof or self.standing or self.phase ~= "running" then
		return nil
	end
	local f = s / PROFILE_STEP
	local k = math.floor(f)
	if k + 2 > #prof then
		return nil
	end
	local a, b = prof[k + 1], prof[k + 2]
	return self:lapTime() - (a + (b - a) * (f - k))
end

--- Pose of the best-lap ghost at the current lap time (nil when none).
function Session:ghostPose()
	if not self.ghost or self.standing or self.phase ~= "running" then
		return nil
	end
	return Ghost.sample(self.ghost, self:lapTime())
end

function Session:_sectorColour(i: number, t: number): string
	local b = self.record.bestSectors[i]
	if self.invalid then
		return "invalid"
	end
	if b == nil or t < b then
		return "purple"
	end
	return "yellow"
end

function Session:update(dt: number, car)
	self.time += dt
	if self.phase == "lights" then
		self.lightTimer += dt
		local on = math.min(5, math.floor(self.lightTimer))
		if on ~= self.lightsOn and self.lightTimer < self.lightsOutAt then
			self.lightsOn = on
			self:_emit("onLights", on, false)
		end
		if self.lightTimer >= self.lightsOutAt then
			self.lightsOn = 0
			self:_emit("onLights", 0, true)
			self.phase = "running"
			self.lapStart = self.time
			self.sectorStart = self.time
			car.hold = false
		end
		return
	end
	if self.phase ~= "running" then
		return
	end

	local s = car.q.s
	local L = self.L
	if self.lastS == nil then
		self.lastS = s
	end
	local lastS = self.lastS
	local ds = s - lastS
	local forward = if ds > -L / 2 then (if ds < L / 2 then ds else ds - L) else ds + L

	-- track limits: all four wheels beyond the white line
	local off = true
	for _, d in car.wheelLat do
		if d <= 0.18 then
			off = false
			break
		end
	end
	if off then
		self.offTimer += dt
	else
		self.offTimer = 0
	end
	if self.offTimer > 0.15 and not self.invalid then
		self.invalid = true
		self:_emit("onMessage", "TRACK LIMITS · LAP INVALIDATED", "warn")
	end

	-- delta profile (only meaningful on flying laps)
	local k = math.floor(s / PROFILE_STEP)
	local count = #self.profile
	if not self.standing and lastS <= s and k >= count and k - count < 3 then
		while #self.profile <= k do
			table.insert(self.profile, self:lapTime())
		end
	end
	-- ghost recording
	self.ghostRec:add(dt, car.x, car.y, car.z, car.yaw)

	-- sector boundaries
	if self.sector < 3 then
		local b = self.sectorBounds[self.sector]
		if lastS < b and s >= b and forward > 0 and forward < 50 then
			local st = self.time - self.sectorStart
			self.sectorTimes[self.sector] = st
			self:_emit("onSector", self.sector, st, self:_sectorColour(self.sector, st))
			self.sector += 1
			self.sectorStart = self.time
		end
	end

	-- start/finish line
	local crossedLine = lastS > L - 60 and s < 60 and forward > 0
	local crossedBack = lastS < 60 and s > L - 60 and forward < 0
	if crossedBack then
		self.invalid = true
		self:_emit("onMessage", "WRONG WAY", "warn")
	end
	if crossedLine then
		-- laps run line to line; the first crossing after the start begins lap 1
		if self.sector == 3 and not self.standing then
			local lapTime = self.time - self.lapStart
			local st = self.time - self.sectorStart
			self.sectorTimes[3] = st
			self:_emit("onSector", 3, st, self:_sectorColour(3, st))
			self:_finishLap(lapTime)
		end
		self.standing = false
		self:_beginLap()
	end
	self.lastS = s
end

--- Called when the car is put back on track mid-lap.
function Session:invalidate(msg: string?)
	if self.phase == "running" and not self.invalid then
		self.invalid = true
		self:_emit("onMessage", msg or "CAR RESET · LAP INVALIDATED", "warn")
	end
end

function Session:_beginLap()
	self.lapStart = self.time
	self.sectorStart = self.time
	self.sector = 1
	self.invalid = false
	self.offTimer = 0
	self.profile = { 0 }
	self.ghostRec = Ghost.recorder()
	self.sectorTimes = {}
end

function Session:_finishLap(lapTime: number)
	local rec = self.record
	local valid = not self.invalid
	local sectors = { self.sectorTimes[1], self.sectorTimes[2], self.sectorTimes[3] }
	self.lastLap = { time = lapTime, valid = valid, sectors = sectors, lap = self.lap }
	table.insert(self.lapTimes, self.lastLap)
	local isBest = false
	if valid then
		rec.laps = (rec.laps or 0) + 1
		for i = 1, 3 do
			local st = sectors[i]
			if st ~= nil and (rec.bestSectors[i] == nil or st < rec.bestSectors[i]) then
				rec.bestSectors[i] = st
			end
		end
		if self.sessionBest == nil or lapTime < self.sessionBest then
			self.sessionBest = lapTime
		end
		if rec.best == nil or lapTime < rec.best then
			isBest = true
			rec.best = lapTime
			rec.sectors = sectors
			local prof = {}
			for i, v in self.profile do
				prof[i] = math.round(v * 1000) / 1000
			end
			rec.profile = prof
			local encoded = self.ghostRec:encode()
			self.ghost = Ghost.decode(encoded)
			self:_emit("onBest", rec, encoded)
		end
	end
	self:_emit("onLap", {
		time = lapTime,
		valid = valid,
		sectors = sectors,
		lap = self.lap,
		isBest = isBest,
		flying = self.lap > 1,
	})
	self.lap += 1
end

return Session
