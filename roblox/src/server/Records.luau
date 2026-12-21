-- Player records and circuit leaderboards.
--
-- Per player (DataStore "ApexGP_Records_v1", key "u<UserId>"):
--   { version, settings = {...}, tracks = { [circuitId] = {
--       best, sectors = {s1, s2, s3}, bestSectors = {s1, s2, s3},
--       laps, profile = {...}, ghost = "..." } } }
-- Times are seconds; 0 means "none" (DataStore values are JSON, so the
-- arrays never contain holes).
--
-- Per circuit (OrderedDataStore "ApexGP_Lap_<circuitId>"): UserId -> best
-- lap in milliseconds, for the fastest-laps boards in the paddock.
--
-- When DataStores are unavailable (a place that was never published, or
-- Studio without "Enable Studio Access to API Services") everything keeps
-- working in memory for the session.

local DataStoreService = game:GetService("DataStoreService")
local Players = game:GetService("Players")

local Records = {}
Records.__index = Records

local STORE_NAME = "ApexGP_Records_v1"
local LAP_STORE_PREFIX = "ApexGP_Lap_"
local VERSION = 1
local TOP_N = 10
local MAX_GHOST = 120000 -- characters
local MAX_LAP_TIME = 900 -- s

export type TrackRecord = {
	best: number,
	sectors: { number },
	bestSectors: { number },
	laps: number,
	profile: { number },
	ghost: string,
}

export type Entry = { userId: number, name: string, ms: number }

local function isNumber(v: any): boolean
	return type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge
end

local function defaultSettings()
	return { tc = true, abs = true, autoGear = true, steer = true, camera = 1, ghost = true }
end

local function emptyTrack(): TrackRecord
	return { best = 0, sectors = { 0, 0, 0 }, bestSectors = { 0, 0, 0 }, laps = 0, profile = {}, ghost = "" }
end

local function numbers3(v: any): { number }
	local out = { 0, 0, 0 }
	if type(v) == "table" then
		for i = 1, 3 do
			if isNumber(v[i]) and v[i] > 0 then
				out[i] = v[i]
			end
		end
	end
	return out
end

-- make sure stored data has the expected shape whatever version wrote it
local function sanitize(raw: any)
	local data = { version = VERSION, settings = defaultSettings(), tracks = {} }
	if type(raw) ~= "table" then
		return data
	end
	if type(raw.settings) == "table" then
		for k, v in data.settings do
			if type(raw.settings[k]) == type(v) then
				data.settings[k] = raw.settings[k]
			end
		end
	end
	if type(raw.tracks) == "table" then
		for id, t in raw.tracks do
			if type(id) == "string" and type(t) == "table" then
				local rec = emptyTrack()
				rec.best = if isNumber(t.best) and t.best > 0 then t.best else 0
				rec.sectors = numbers3(t.sectors)
				rec.bestSectors = numbers3(t.bestSectors)
				rec.laps = if isNumber(t.laps) then math.max(0, math.floor(t.laps)) else 0
				if type(t.profile) == "table" then
					rec.profile = t.profile
				end
				if type(t.ghost) == "string" then
					rec.ghost = t.ghost
				end
				data.tracks[id] = rec
			end
		end
	end
	return data
end

function Records.new()
	local self = setmetatable({}, Records)
	self.profiles = {} -- [userId] = { data, dirty, canSave, loaded }
	self.top = {} -- [circuitId] = { Entry }
	self.names = {} -- userId -> name cache
	self.ordered = {}
	local ok, store = pcall(function()
		return DataStoreService:GetDataStore(STORE_NAME)
	end)
	self.available = ok
	self.store = if ok then store else nil
	if not ok then
		warn("[ApexGP] DataStores unavailable, records are kept for this session only:", store)
	end
	return self
end

-- a DataStore call failed because the place has no API access: stop trying
function Records:_checkAccess(err: any)
	local msg = tostring(err)
	if string.find(msg, "403") or string.find(msg, "publish") or string.find(msg, "API") then
		if self.available then
			warn("[ApexGP] DataStores unavailable, records are kept for this session only:", msg)
		end
		self.available = false
	end
end

function Records:_ordered(id: string)
	if not self.available then
		return nil
	end
	local s = self.ordered[id]
	if s == nil then
		local ok, res = pcall(function()
			return DataStoreService:GetOrderedDataStore(LAP_STORE_PREFIX .. id)
		end)
		s = if ok then res else false
		self.ordered[id] = s
	end
	return if s then s else nil
end

--- Load a player's data (yields). Safe to call once per player.
function Records:load(player: Player)
	local uid = player.UserId
	local entry = { data = sanitize(nil), dirty = false, canSave = true, loaded = false }
	self.profiles[uid] = entry
	if self.available and self.store then
		local ok, res
		for attempt = 1, 3 do
			ok, res = pcall(function()
				return self.store:GetAsync("u" .. uid)
			end)
			if ok then
				break
			end
			self:_checkAccess(res)
			if not self.available then
				break
			end
			task.wait(attempt * 2)
		end
		if ok then
			entry.data = sanitize(res)
		elseif self.available then
			-- never overwrite stored records we could not read
			entry.canSave = false
			warn("[ApexGP] could not load records for", player.Name, res)
		end
	end
	entry.loaded = true
	self.names[uid] = player.DisplayName
	return entry
end

--- Wait (up to `timeout` s) until a player's data is loaded.
function Records:waitFor(player: Player, timeout: number?): boolean
	local t0 = os.clock()
	while os.clock() - t0 < (timeout or 15) do
		local e = self.profiles[player.UserId]
		if e and e.loaded then
			return true
		end
		task.wait(0.1)
	end
	return false
end

function Records:save(player: Player, release: boolean?)
	local uid = player.UserId
	local entry = self.profiles[uid]
	if not entry then
		return
	end
	if entry.dirty and entry.canSave and self.available and self.store then
		local data = entry.data
		local ok, err = pcall(function()
			self.store:UpdateAsync("u" .. uid, function()
				return data
			end)
		end)
		if ok then
			entry.dirty = false
		else
			self:_checkAccess(err)
			warn("[ApexGP] could not save records for", player.Name, err)
		end
	end
	if release then
		self.profiles[uid] = nil
	end
end

function Records:saveAll()
	for _, p in Players:GetPlayers() do
		self:save(p)
	end
end

function Records:settings(player: Player)
	local e = self.profiles[player.UserId]
	return if e then e.data.settings else defaultSettings()
end

function Records:setSettings(player: Player, s: any)
	local e = self.profiles[player.UserId]
	if not e or type(s) ~= "table" then
		return
	end
	for k, v in e.data.settings do
		if type(s[k]) == type(v) then
			if type(v) == "number" then
				e.data.settings[k] = math.clamp(math.floor(s[k]), 1, 4)
			else
				e.data.settings[k] = s[k]
			end
		end
	end
	e.dirty = true
end

function Records:trackRecord(player: Player, id: string): TrackRecord
	local e = self.profiles[player.UserId]
	if not e then
		return emptyTrack()
	end
	local t = e.data.tracks[id]
	if not t then
		t = emptyTrack()
		e.data.tracks[id] = t
	end
	return t
end

--- Validate and store a finished lap. lap = { time, sectors = {3},
--- profile = {...}?, ghost = string? } (profile and ghost only with a new
--- personal best). Returns ok, isPersonalBest, isCircuitRecord.
function Records:submitLap(player: Player, id: string, lap: any, length: number, minAverage: number): (boolean, boolean, boolean)
	if type(lap) ~= "table" or not isNumber(lap.time) then
		return false, false, false
	end
	local t = lap.time
	-- faster than physically possible, or absurdly slow
	if t < length / minAverage or t > MAX_LAP_TIME then
		return false, false, false
	end
	local sectors = numbers3(lap.sectors)
	local sum = sectors[1] + sectors[2] + sectors[3]
	if math.abs(sum - t) > 0.05 then
		return false, false, false
	end
	local rec = self:trackRecord(player, id)
	local e = self.profiles[player.UserId]
	rec.laps += 1
	for i = 1, 3 do
		if rec.bestSectors[i] == 0 or sectors[i] < rec.bestSectors[i] then
			rec.bestSectors[i] = sectors[i]
		end
	end
	local isBest = rec.best == 0 or t < rec.best
	local isRecord = false
	if isBest then
		rec.best = t
		rec.sectors = sectors
		if type(lap.profile) == "table" and #lap.profile <= length / 10 + 20 then
			local prof = {}
			for i, v in lap.profile do
				if not isNumber(v) then
					prof = {}
					break
				end
				prof[i] = v
			end
			rec.profile = prof
		end
		if type(lap.ghost) == "string" and #lap.ghost <= MAX_GHOST then
			rec.ghost = lap.ghost
		end
		isRecord = self:_recordTop(id, player, t)
		local store = self:_ordered(id)
		if store then
			local ms = math.round(t * 1000)
			task.spawn(function()
				local ok, err = pcall(function()
					store:UpdateAsync(tostring(player.UserId), function(old)
						if type(old) == "number" and old <= ms then
							return nil
						end
						return ms
					end)
				end)
				if not ok then
					self:_checkAccess(err)
				end
			end)
		end
	end
	if e then
		e.dirty = true
	end
	return true, isBest, isRecord
end

-- update the in-memory top list; true when this is the new fastest lap
function Records:_recordTop(id: string, player: Player, t: number): boolean
	local list = self.top[id] or {}
	self.top[id] = list
	local ms = math.round(t * 1000)
	local previousBest = if list[1] then list[1].ms else math.huge
	local found = false
	for _, item in list do
		if item.userId == player.UserId then
			found = true
			if ms < item.ms then
				item.ms = ms
			end
			item.name = player.DisplayName
		end
	end
	if not found then
		table.insert(list, { userId = player.UserId, name = player.DisplayName, ms = ms })
	end
	table.sort(list, function(a, b)
		return a.ms < b.ms
	end)
	while #list > TOP_N do
		table.remove(list)
	end
	return ms < previousBest
end

function Records:_name(userId: number): string
	local cached = self.names[userId]
	if cached then
		return cached
	end
	local p = Players:GetPlayerByUserId(userId)
	if p then
		self.names[userId] = p.DisplayName
		return p.DisplayName
	end
	local ok, name = pcall(function()
		return Players:GetNameFromUserIdAsync(userId)
	end)
	local result = if ok and name then name else ("Player " .. userId)
	self.names[userId] = result
	return result
end

--- Refresh a circuit's top list from the OrderedDataStore (yields).
function Records:fetchTop(id: string)
	local store = self:_ordered(id)
	if not store then
		return
	end
	local ok, pages = pcall(function()
		return store:GetSortedAsync(true, TOP_N)
	end)
	if not ok then
		self:_checkAccess(pages)
		return
	end
	local list = {}
	local seen = {}
	for _, item in pages:GetCurrentPage() do
		local uid = tonumber(item.key)
		if uid and isNumber(item.value) then
			seen[uid] = true
			table.insert(list, { userId = uid, name = self:_name(uid), ms = item.value })
		end
	end
	-- keep laps set this session that the store does not show yet
	for _, item in self.top[id] or {} do
		if not seen[item.userId] then
			table.insert(list, item)
		else
			for _, l in list do
				if l.userId == item.userId and item.ms < l.ms then
					l.ms = item.ms
				end
			end
		end
	end
	table.sort(list, function(a, b)
		return a.ms < b.ms
	end)
	while #list > TOP_N do
		table.remove(list)
	end
	self.top[id] = list
end

function Records:topList(id: string): { Entry }
	return self.top[id] or {}
end

return Records
