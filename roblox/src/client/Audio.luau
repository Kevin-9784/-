-- Car sounds. Roblox has no synthesiser, so the engine, tyre and impact
-- sounds come from audio assets set in Config.Sounds (empty = silent; see
-- the README for picking sounds from the Creator Store).

local SoundService = game:GetService("SoundService")

local Shared = game:GetService("ReplicatedStorage"):WaitForChild("ApexGP")
local Config = require(Shared:WaitForChild("Config"))

local Audio = {}
Audio.__index = Audio

local function sound(id: string, looped: boolean, parent: Instance): Sound?
	if id == nil or id == "" then
		return nil
	end
	local s = Instance.new("Sound")
	s.SoundId = id
	s.Looped = looped
	s.Volume = 0
	s.Parent = parent
	if looped then
		s:Play()
	end
	return s
end

function Audio.new()
	local self = setmetatable({}, Audio)
	local folder = Instance.new("Folder")
	folder.Name = "ApexGPSounds"
	folder.Parent = SoundService
	self.folder = folder
	self.engine = sound(Config.Sounds.Engine, true, folder)
	self.skid = sound(Config.Sounds.Skid, true, folder)
	self.impactSound = sound(Config.Sounds.Impact, false, folder)
	self.beep = sound(Config.Sounds.LightBeep, false, folder)
	self.lastImpact = 0
	self.muted = false
	return self
end

function Audio:update(car, dt: number)
	local on = not self.muted
	if self.engine then
		-- the loop is expected to be recorded at about 6000 rpm
		self.engine.PlaybackSpeed = math.clamp(car.rpm / 6000, 0.5, 2.4)
		local target = if on then 0.25 + 0.45 * car.throttleIn else 0
		self.engine.Volume += (target - self.engine.Volume) * math.min(1, dt * 10)
	end
	if self.skid then
		local slip = math.max(math.abs(car.slipF), math.abs(car.slipR), car.lockF, car.lockR, car.wheelspin)
		local amount = math.clamp((slip - 0.12) * 3, 0, 1) * math.clamp(car:speed() / 10, 0, 1)
		self.skid.Volume = if on then amount * 0.6 else 0
	end
end

function Audio:impact(strength: number)
	local now = os.clock()
	if self.impactSound and not self.muted and now - self.lastImpact > 0.25 then
		self.lastImpact = now
		self.impactSound.Volume = math.clamp(strength / 8, 0.2, 1)
		self.impactSound:Play()
	end
end

function Audio:light(out: boolean)
	if self.beep and not self.muted then
		self.beep.PlaybackSpeed = if out then 1.5 else 1
		self.beep.Volume = 0.5
		self.beep:Play()
	end
end

function Audio:setMuted(m: boolean)
	self.muted = m
end

function Audio:destroy()
	self.folder:Destroy()
end

return Audio
