-- Apex GP server.
--
-- Builds the paddock hub, spawns players there, sends a player to a circuit
-- when they use a garage pad, relays car poses between players on the same
-- circuit, and keeps lap records and the fastest-laps boards.
--
-- The cars are simulated on each driver's own client (see the client
-- scripts); the server only checks submitted laps for plausibility.

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("ApexGP")
local Config = require(Shared:WaitForChild("Config"))
local Net = require(Shared:WaitForChild("Net"))
local Format = require(Shared:WaitForChild("Format"))
local TrackData = require(Shared:WaitForChild("TrackData"))
local TrackInfo = require(Shared:WaitForChild("TrackInfo"))
local HubBuilder = require(Shared:WaitForChild("Build"):WaitForChild("HubBuilder"))
local Records = require(script.Parent:WaitForChild("Records"))

Players.CharacterAutoLoads = false

local remotes = Net.create()
local records = Records.new()
local hub = HubBuilder.build(workspace)

-- circuit lengths for lap validation
local LENGTH = {}
for _, id in TrackData.ORDER do
	LENGTH[id] = TrackData.get(id).length
end

type State = {
	circuit: string?,
	busy: boolean,
	lastPose: number,
	lastLap: number,
	lapsSubmitted: number,
}
local state: { [Player]: State } = {}

-- ------------------------------------------------------------------ boards
local function updateBoard(id: string)
	local garage = hub.garages[id]
	if not garage then
		return
	end
	local list = records:topList(id)
	for i, row in garage.rows do
		local e = list[i]
		if e then
			row.name.Text = e.name
			row.time.Text = Format.time(e.ms / 1000)
		else
			row.name.Text = if i == 1 then "No laps yet - be the first!" else ""
			row.time.Text = ""
		end
	end
end

task.spawn(function()
	while true do
		for _, id in TrackData.ORDER do
			records:fetchTop(id)
			updateBoard(id)
		end
		task.wait(60)
	end
end)

-- ------------------------------------------------------------------ characters
local function spawnInPaddock(player: Player, at: CFrame?)
	if not player.Parent then
		return
	end
	player:LoadCharacter()
	local char = player.Character
	if char and at then
		char:PivotTo(at)
	end
end

local function onCharacter(player: Player, char: Model)
	local humanoid = char:WaitForChild("Humanoid", 10) :: Humanoid?
	if not humanoid then
		return
	end
	humanoid.Died:Connect(function()
		task.delay(3, function()
			local st = state[player]
			if st and st.circuit == nil and player.Character == char then
				spawnInPaddock(player)
			end
		end)
	end)
end

local function enterCircuit(player: Player, id: string)
	local st = state[player]
	if not st or st.circuit or st.busy or not LENGTH[id] then
		return
	end
	st.busy = true
	records:waitFor(player, 15)
	if not player.Parent then
		return
	end
	st.circuit = id
	st.lastLap = os.clock()
	player:SetAttribute(Net.CIRCUIT_ATTRIBUTE, id)
	-- the driver has no character while racing; the client owns the car
	local char = player.Character
	player.Character = nil
	if char then
		char:Destroy()
	end
	remotes.EnterCircuit:FireClient(player, id, {
		record = records:trackRecord(player, id),
		settings = records:settings(player),
		top = records:topList(id),
	})
	st.busy = false
end

local function leaveCircuit(player: Player)
	local st = state[player]
	if not st or not st.circuit or st.busy then
		return
	end
	local id = st.circuit :: string
	st.circuit = nil
	player:SetAttribute(Net.CIRCUIT_ATTRIBUTE, "")
	local garage = hub.garages[id]
	spawnInPaddock(player, if garage then garage.spawn else nil)
end

for id, garage in hub.garages do
	garage.prompt.Triggered:Connect(function(player: Player)
		enterCircuit(player, id)
	end)
end

Players.PlayerAdded:Connect(function(player: Player)
	state[player] = { circuit = nil, busy = false, lastPose = 0, lastLap = 0, lapsSubmitted = 0 }
	player:SetAttribute(Net.CIRCUIT_ATTRIBUTE, "")
	player.CharacterAdded:Connect(function(char)
		onCharacter(player, char)
	end)
	task.spawn(function()
		records:load(player)
	end)
	spawnInPaddock(player)
end)

-- players who joined before this script ran (Studio play solo)
for _, player in Players:GetPlayers() do
	if not state[player] then
		state[player] = { circuit = nil, busy = false, lastPose = 0, lastLap = 0, lapsSubmitted = 0 }
		player:SetAttribute(Net.CIRCUIT_ATTRIBUTE, "")
		player.CharacterAdded:Connect(function(char)
			onCharacter(player, char)
		end)
		task.spawn(function()
			records:load(player)
		end)
		if not player.Character then
			spawnInPaddock(player)
		end
	end
end

Players.PlayerRemoving:Connect(function(player: Player)
	state[player] = nil
	records:save(player, true)
end)

game:BindToClose(function()
	records:saveAll()
end)

task.spawn(function()
	while true do
		task.wait(120)
		records:saveAll()
	end
end)

-- ------------------------------------------------------------------ remotes
remotes.LeaveCircuit.OnServerEvent:Connect(leaveCircuit)

remotes.SaveSettings.OnServerEvent:Connect(function(player: Player, settings: any)
	records:setSettings(player, settings)
end)

local function finite(v: any, limit: number): boolean
	return type(v) == "number" and v == v and math.abs(v) <= limit
end

local POSE_MIN_INTERVAL = 0.5 / Config.POSE_RATE

remotes.Pose.OnServerEvent:Connect(function(player: Player, x, y, z, yaw, pitch, roll, steer, speed)
	local st = state[player]
	if not st or not st.circuit then
		return
	end
	local now = os.clock()
	if now - st.lastPose < POSE_MIN_INTERVAL then
		return
	end
	if not (finite(x, 20000) and finite(y, 2000) and finite(z, 20000) and finite(yaw, 1000)
		and finite(pitch, 1) and finite(roll, 1) and finite(steer, 1) and finite(speed, 200)) then
		return
	end
	st.lastPose = now
	for other, ost in state do
		if other ~= player and ost.circuit == st.circuit then
			remotes.Pose:FireClient(other, player.UserId, x, y, z, yaw, pitch, roll, steer, speed)
		end
	end
end)

remotes.LapCompleted.OnServerEvent:Connect(function(player: Player, id: any, lap: any)
	local st = state[player]
	if not st or st.circuit ~= id or type(lap) ~= "table" then
		return
	end
	-- a lap cannot finish sooner than the fastest possible lap after the last one
	local now = os.clock()
	local minInterval = LENGTH[id] / Config.MAX_AVERAGE_SPEED
	if now - st.lastLap < minInterval * 0.9 then
		return
	end
	st.lastLap = now
	local ok, isBest, isRecord = records:submitLap(player, id, lap, LENGTH[id], Config.MAX_AVERAGE_SPEED)
	if not ok then
		return
	end
	if isBest then
		updateBoard(id)
	end
	if isRecord then
		local info = TrackInfo.byId[id]
		remotes.Notice:FireAllClients(
			string.format("%s set the %s lap record: %s", player.DisplayName, info.name, Format.time(lap.time)),
			"record"
		)
	end
end)
