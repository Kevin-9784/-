--!nocheck
-- Integration smoke test: runs the real server script and client script
-- together in one Lune process, with small stand-ins for the engine services
-- Lune does not have (Players, RunService, UserInputService, DataStores,
-- remote events, ProximityPrompt and GUI button events).
--
-- It walks through a whole visit: spawn in the paddock, use a garage pad,
-- build the circuit, start from the grid, drive two laps (the autopilot
-- replaces the player's input), open the pause menu, see another player's
-- car, go back to the paddock and leave. Lap records must reach the
-- DataStore and the paddock leaderboard. Any script error fails the test.
--
--   lune run roblox/tests/smoke [circuitId]
local process = require("@lune/process")
local task = require("@lune/task")
local H = require("./harness")
local roblox = H.roblox
local Instance, Vector2, Vector3, Enum = roblox.Instance, roblox.Vector2, roblox.Vector3, roblox.Enum

local CIRCUIT = process.args[1] or "albert-park"
local errors = 0
local function fail(msg)
	errors += 1
	print("ERROR: " .. tostring(msg))
end
local function check(cond, msg)
	if not cond then
		fail("check failed: " .. msg)
	end
end

-- ------------------------------------------------------------------ signals
local Signal = {}
Signal.__index = Signal
function Signal.new()
	return setmetatable({ handlers = {} }, Signal)
end
function Signal:Connect(fn)
	local h = { fn = fn, connected = true }
	table.insert(self.handlers, h)
	return {
		Connected = true,
		Disconnect = function()
			h.connected = false
		end,
	}
end
function Signal:Fire(...)
	for _, h in table.clone(self.handlers) do
		if h.connected then
			task.spawn(function(...)
				local ok, err = xpcall(h.fn, debug.traceback, ...)
				if not ok then
					fail(err)
				end
			end, ...)
		end
	end
end

-- events Lune's instances do not implement
-- strong keys: with weak ones a collected Instance userdata dropped its
-- signals and a later lookup of the same instance got fresh, unconnected ones
local signals = {}
local function sig(inst, name)
	local t = signals[inst]
	if not t then
		t = {}
		signals[inst] = t
	end
	local s = t[name]
	if not s then
		s = Signal.new()
		t[name] = s
	end
	return s
end
for _, pair in {
	{ "GuiButton", "Activated" },
	{ "GuiObject", "InputBegan" },
	{ "GuiObject", "InputEnded" },
	{ "ProximityPrompt", "Triggered" },
	{ "Humanoid", "Died" },
	{ "RemoteEvent", "OnServerEvent" },
	{ "RemoteEvent", "OnClientEvent" },
	{ "UnreliableRemoteEvent", "OnServerEvent" },
	{ "UnreliableRemoteEvent", "OnClientEvent" },
} do
	roblox.implementProperty(pair[1], pair[2], function(self)
		return sig(self, pair[2])
	end)
end
roblox.implementMethod("Model", "PivotTo", function() end)

-- remote calls are copied like Roblox serialises them (no functions/instances)
local function copy(v, depth)
	depth = depth or 0
	assert(depth < 20, "remote payload nested too deep")
	local t = type(v)
	if t == "table" then
		local out = {}
		for k, x in v do
			assert(type(k) == "string" or type(k) == "number", "remote payload has a non-string key")
			out[k] = copy(x, depth + 1)
		end
		return out
	end
	assert(t ~= "function" and t ~= "thread", "remote payload contains a " .. t)
	return v
end
local function copyArgs(...)
	local n = select("#", ...)
	local args = { ... }
	for i = 1, n do
		args[i] = copy(args[i])
	end
	return table.unpack(args, 1, n)
end

local localPlayer
local traffic = {}
for _, class in { "RemoteEvent", "UnreliableRemoteEvent" } do
	roblox.implementMethod(class, "FireServer", function(self, ...)
		traffic[self.Name .. ">"] = (traffic[self.Name .. ">"] or 0) + 1
		sig(self, "OnServerEvent"):Fire(localPlayer, copyArgs(...))
	end)
	roblox.implementMethod(class, "FireClient", function(self, p, ...)
		traffic[self.Name .. "<"] = (traffic[self.Name .. "<"] or 0) + 1
		if p == localPlayer then
			sig(self, "OnClientEvent"):Fire(copyArgs(...))
		end
	end)
	roblox.implementMethod(class, "FireAllClients", function(self, ...)
		traffic[self.Name .. "<<"] = (traffic[self.Name .. "<<"] or 0) + 1
		sig(self, "OnClientEvent"):Fire(copyArgs(...))
	end)
end

-- ------------------------------------------------------------------ services
local realGame = H.game
local workspace = H.workspace
local camera = Instance.new("Camera")
camera.Parent = workspace
workspace.CurrentCamera = camera

local playersList = {}
local Players = {
	PlayerAdded = Signal.new(),
	PlayerRemoving = Signal.new(),
	CharacterAutoLoads = true,
	LocalPlayer = nil,
}
function Players:GetPlayers()
	return table.clone(playersList)
end
function Players:GetPlayerByUserId(id)
	for _, p in playersList do
		if p.UserId == id then
			return p
		end
	end
	return nil
end
function Players:GetNameFromUserIdAsync(id)
	return "User" .. id
end

local characterLoads = 0
local function makePlayer(userId, name)
	local p = {
		UserId = userId,
		Name = name,
		DisplayName = name,
		Character = nil,
		Parent = Players,
		CharacterAdded = Signal.new(),
		_attrs = {},
		_attrSignals = {},
	}
	p.PlayerGui = Instance.new("Folder")
	p.PlayerGui.Name = "PlayerGui"
	function p:WaitForChild(n)
		assert(n == "PlayerGui", "unexpected WaitForChild " .. n)
		return self.PlayerGui
	end
	function p:GetAttribute(k)
		return self._attrs[k]
	end
	function p:SetAttribute(k, v)
		self._attrs[k] = v
		local s = self._attrSignals[k]
		if s then
			s:Fire()
		end
	end
	function p:GetAttributeChangedSignal(k)
		local s = self._attrSignals[k]
		if not s then
			s = Signal.new()
			self._attrSignals[k] = s
		end
		return s
	end
	function p:LoadCharacter()
		local char = Instance.new("Model")
		char.Name = self.Name
		local hum = Instance.new("Humanoid")
		hum.Parent = char
		local root = Instance.new("Part")
		root.Name = "HumanoidRootPart"
		root.Parent = char
		char.PrimaryPart = root
		char.Parent = workspace
		self.Character = char
		characterLoads += 1
		self.CharacterAdded:Fire(char)
	end
	table.insert(playersList, p)
	return p
end

local RunService = { RenderStepped = Signal.new(), Heartbeat = Signal.new(), bound = {} }
function RunService:BindToRenderStep(name, _, fn)
	self.bound[name] = fn
end
function RunService:UnbindFromRenderStep(name)
	self.bound[name] = nil
end

local UserInputService = {
	InputBegan = Signal.new(),
	InputEnded = Signal.new(),
	InputChanged = Signal.new(),
	WindowFocusReleased = Signal.new(),
	-- APEX_MOBILE=1 runs the phone layout with touch controls
	TouchEnabled = process.env.APEX_MOBILE ~= nil,
	KeyboardEnabled = process.env.APEX_MOBILE == nil,
}

-- in-memory DataStores
local stores = {}
local function store(name)
	if not stores[name] then
		local data = {}
		local s = { data = data }
		function s:GetAsync(key)
			return copy(data[key])
		end
		function s:UpdateAsync(key, fn)
			local v = fn(copy(data[key]))
			if v ~= nil then
				data[key] = copy(v)
			end
			return v
		end
		function s:GetSortedAsync(ascending, n)
			local list = {}
			for k, v in data do
				table.insert(list, { key = k, value = v })
			end
			table.sort(list, function(a, b)
				return if ascending then a.value < b.value else a.value > b.value
			end)
			while #list > n do
				table.remove(list)
			end
			return {
				GetCurrentPage = function()
					return list
				end,
			}
		end
		stores[name] = s
	end
	return stores[name]
end
local DataStoreService = {}
function DataStoreService:GetDataStore(name)
	return store(name)
end
function DataStoreService:GetOrderedDataStore(name)
	return store(name)
end

local services = {
	Players = Players,
	RunService = RunService,
	UserInputService = UserInputService,
	DataStoreService = DataStoreService,
	TweenService = {
		Create = function()
			return { Play = function() end }
		end,
	},
	StarterGui = { SetCoreGuiEnabled = function() end },
}
local closeHandlers = {}
local gameProxy = {}
function gameProxy:GetService(name)
	return services[name] or realGame:GetService(name)
end
function gameProxy:BindToClose(fn)
	table.insert(closeHandlers, fn)
end
H.env.game = gameProxy
-- scripts see a clock that also counts the fast-forwarded game time, so the
-- server's real-time lap checks hold
local simTime = 0
H.env.os = setmetatable({
	clock = function()
		return os.clock() + simTime
	end,
}, { __index = os })
H.env.TweenInfo = {
	new = function(...)
		return { ... }
	end,
}

-- window size (Lune cameras have no viewport)
-- (a landscape phone with APEX_MOBILE)
local VIEWPORT = if process.env.APEX_MOBILE then Vector2.new(844, 390) else Vector2.new(1280, 720)
H.shared("Ui").viewport = function()
	return VIEWPORT
end

-- ------------------------------------------------------------------ helpers
local function key(code, began)
	local io = { KeyCode = code, UserInputType = Enum.UserInputType.Keyboard, Position = Vector3.zero }
	if began then
		UserInputService.InputBegan:Fire(io, false)
	else
		UserInputService.InputEnded:Fire(io, false)
	end
end
local function tap(code)
	key(code, true)
	task.wait()
	key(code, false)
end
local function frame(dt)
	simTime += dt
	RunService.RenderStepped:Fire(dt)
	for name, fn in RunService.bound do
		local ok, err = xpcall(fn, debug.traceback, dt)
		if not ok then
			fail(name .. ": " .. err)
			RunService.bound[name] = nil
		end
	end
end
local function waitFor(cond, timeout, what)
	local t0 = os.clock()
	while not cond() do
		if os.clock() - t0 > timeout then
			fail("timed out waiting for " .. what)
			return false
		end
		task.wait(0.05)
	end
	return true
end
local function findGui(name)
	return localPlayer.PlayerGui:FindFirstChild(name)
end
local function button(gui, text)
	for _, d in gui:GetDescendants() do
		if d:IsA("TextButton") and string.find(d.Text, text, 1, true) then
			return d
		end
	end
	return nil
end
local function click(b)
	sig(b, "Activated"):Fire()
	task.wait()
end

-- Lune only knows properties that were set: give Lighting its defaults
local Lighting = realGame:GetService("Lighting")
Lighting.ClockTime = 14
Lighting.GeographicLatitude = 30
Lighting.Brightness = 2
Lighting.OutdoorAmbient = roblox.Color3.new(0.5, 0.5, 0.5)
Lighting.Ambient = roblox.Color3.new(0.3, 0.3, 0.3)
Lighting.EnvironmentDiffuseScale = 1
Lighting.EnvironmentSpecularScale = 1
Lighting.ExposureCompensation = 0
Lighting.FogEnd = 100000
Lighting.FogStart = 0

-- GUI dumps for tests/gui.html (set APEX_GUI_DUMP=1)
local fs = require("@lune/fs")
local serde = require("@lune/serde")
local DUMP = process.env.APEX_GUI_DUMP ~= nil
local function dumpGuis(tag)
	if not DUMP then
		return
	end
	fs.writeDir("roblox/tests/.out")
	local list = {}
	for _, g in localPlayer.PlayerGui:GetChildren() do
		table.insert(list, H.dumpGui(g))
	end
	local suffix = if process.env.APEX_MOBILE then "_m" else ""
	fs.writeFile("roblox/tests/.out/gui_" .. tag .. suffix .. ".json", serde.encode("json", { screens = list }))
end
local function dumpSurface(tag, part)
	if not DUMP then
		return
	end
	local gui = part:FindFirstChildOfClass("SurfaceGui")
	fs.writeFile("roblox/tests/.out/gui_" .. tag .. ".json", serde.encode("json", {
		surface = { part.Size.X * gui.PixelsPerStud, part.Size.Y * gui.PixelsPerStud },
		screens = { H.dumpGui(gui) },
	}))
end

-- ------------------------------------------------------------------ run it
local clock0 = os.clock()
local function main()
local RS = realGame:GetService("ReplicatedStorage")
local server = H.mount("roblox/src/server", realGame:GetService("ServerScriptService"), "ApexGPServer")
local client = H.mount("roblox/src/client", realGame:GetService("StarterPlayer"), "ApexGPClient")

H.run(server:FindFirstChild("Main"), fail)
waitFor(function()
	return workspace:FindFirstChild("ApexGPHub") ~= nil and RS:FindFirstChild("ApexGPRemotes") ~= nil
end, 20, "the hub")
local hub = workspace:FindFirstChild("ApexGPHub")
print(string.format("server up: hub with %d parts (%.1fs)", #hub:GetDescendants(), os.clock() - clock0))

localPlayer = makePlayer(1001, "Tester")
Players.LocalPlayer = localPlayer
Players.PlayerAdded:Fire(localPlayer)
waitFor(function()
	return localPlayer.Character ~= nil
end, 5, "the character")
check(Players.CharacterAutoLoads == false, "CharacterAutoLoads off")
check(localPlayer:GetAttribute("ApexCircuit") == "", "circuit attribute empty in the paddock")

H.run(client:FindFirstChild("Main"), fail)
waitFor(function()
	return findGui("ApexGPPaddock") ~= nil
end, 10, "the paddock GUI")
for _ = 1, 5 do
	frame(1 / 60)
end
dumpGuis("paddock")

-- enum identity (keys of the input tables)
local EK = {}
EK[Enum.KeyCode.W] = true
check(EK[Enum.KeyCode.W] == true, "EnumItems usable as table keys")

-- use the garage pad
local garage = hub:FindFirstChild("Garage_" .. CIRCUIT)
local prompt = garage:FindFirstChild("RacePad"):FindFirstChild("RacePrompt")
sig(prompt, "Triggered"):Fire(localPlayer)
local dumpedLoading = false
waitFor(function()
	if not dumpedLoading and findGui("ApexGPLoading") then
		dumpedLoading = true
		dumpGuis("loading")
	end
	return findGui("ApexGPIntro") ~= nil
end, 60, "the circuit intro")
check(localPlayer.Character == nil, "no character while racing")
check(localPlayer:GetAttribute("ApexCircuit") == CIRCUIT, "circuit attribute set")
local circuitFolder = workspace:FindFirstChild("ApexGPCircuit")
check(circuitFolder ~= nil, "circuit folder")
print(string.format("circuit built: %d instances (%.1fs)", #circuitFolder:GetDescendants(), os.clock() - clock0))

-- the autopilot drives instead of the keyboard
local CarPhysics = H.shared("Physics.CarPhysics")
local Autopilot = H.shared("Autopilot")
local step = CarPhysics.step
CarPhysics.step = function(self, dt, input)
	if self._ap == nil then
		-- (a modest pace keeps the test driver inside the track limits everywhere)
		self._ap = Autopilot.new(self.world, self, { pace = 0.8 })
	end
	return step(self, dt, self._ap:control())
end

for _ = 1, 30 do
	frame(1 / 60)
end
check(camera.CameraType == Enum.CameraType.Scriptable, "scripted camera on the intro")
waitFor(function()
	return findGui("ApexGPLoading") == nil
end, 3, "the loading screen to fade out")
dumpGuis("intro")
tap(Enum.KeyCode.Return) -- START
for _ = 1, 3 do
	frame(1 / 60)
end
check(findGui("ApexGPIntro") == nil, "intro closed on start")

-- second player on the same circuit, seen through relayed poses
local other = makePlayer(1002, "Other")
Players.PlayerAdded:Fire(other)
waitFor(function()
	return other.Character ~= nil
end, 5, "the other character")
sig(prompt, "Triggered"):Fire(other)
waitFor(function()
	return other:GetAttribute("ApexCircuit") == CIRCUIT
end, 5, "the other player on the circuit")
local poseRemote = RS:FindFirstChild("ApexGPRemotes"):FindFirstChild("Pose")
local TrackData = H.shared("TrackData")
local data = TrackData.get(CIRCUIT)

local lapsSent = 0
local lapRemote = RS:FindFirstChild("ApexGPRemotes"):FindFirstChild("LapCompleted")
local hudGui = findGui("ApexGPHud")
check(hudGui ~= nil, "HUD")
local t0 = simTime
local paused, cams, resets, ghosts = false, 0, 0, 0
local dumpedHud = false
local frames = 0
while simTime - t0 < 420 do
	frame(1 / 30)
	frames += 1
	if frames % 4 == 0 then
		-- the other car drives along the centreline 40 m ahead of the grid
		local i = (math.floor((simTime - t0) * 50 / data.ds) + 20) % data.n
		sig(poseRemote, "OnServerEvent"):Fire(other, data.x[i], data.y[i], data.z[i], 0.3, 0, 0, 0, 50)
	end
	if frames == 600 then
		for _ = 1, 4 do
			tap(Enum.KeyCode.C)
			frame(1 / 30)
			cams += 1
		end
		tap(Enum.KeyCode.G)
		frame(1 / 30)
		tap(Enum.KeyCode.G)
		ghosts += 2
	end
	if frames == 900 then
		tap(Enum.KeyCode.P)
		frame(1 / 30)
		local pauseGui = findGui("ApexGPPause")
		check(pauseGui ~= nil, "pause menu")
		if pauseGui then
			dumpGuis("pause")
			paused = true
			click(button(pauseGui, "Traction control"))
			click(button(pauseGui, "Traction control"))
			click(button(pauseGui, "Camera"))
			click(button(pauseGui, "Resume"))
			frame(1 / 30)
			check(findGui("ApexGPPause") == nil, "pause menu closed")
		end
	end
	lapsSent = traffic["LapCompleted>"] or 0
	if lapsSent >= 2 then
		break
	end
	if lapsSent == 1 and not dumpedHud then
		dumpedHud = true
		for _ = 1, 30 do
			frame(1 / 30)
		end
		dumpGuis("hud")
	end
	if frames % 300 == 0 then
		task.wait() -- let the server threads run
	end
end
task.wait(0.2)
print(string.format("drove %.0f s of game time in %d frames; laps sent %d", simTime - t0, frames, lapsSent))
check(lapsSent >= 2, "two laps completed and sent")
check((traffic["Pose>"] or 0) > 100, "poses sent")
check((traffic["Pose<"] or 0) > 10, "poses relayed to the local player")
check(circuitFolder:FindFirstChild("Car_Other") ~= nil, "the other player's car is drawn")
check(circuitFolder:FindFirstChild("Ghost") ~= nil, "best-lap ghost is drawn")

-- leaderboard in the paddock
local row1 = garage:FindFirstChild("Leaderboard"):FindFirstChild("Gui"):FindFirstChild("Row1")
check(row1 and row1:FindFirstChild("Player").Text == "Tester", "leaderboard shows the lap")
print("leaderboard row 1:", row1:FindFirstChild("Player").Text, row1:FindFirstChild("Time").Text)
dumpSurface("board_laps", garage:FindFirstChild("Leaderboard"))
dumpSurface("board_map", garage:FindFirstChild("MapBoard"))
dumpSurface("board_info", garage:FindFirstChild("InfoBoard"))
dumpSurface("board_help", hub:FindFirstChild("HelpBoard"))
dumpSurface("board_header", garage:FindFirstChild("Header"))

-- back on track, then back to the paddock from the pause menu
tap(Enum.KeyCode.R)
frame(1 / 30)
tap(Enum.KeyCode.P)
frame(1 / 30)
local loadsBefore = characterLoads
click(button(findGui("ApexGPPause"), "Back to paddock"))
waitFor(function()
	return localPlayer.Character ~= nil and characterLoads > loadsBefore
end, 5, "respawn in the paddock")
check(workspace:FindFirstChild("ApexGPCircuit") == nil, "circuit removed")
check(camera.CameraType == Enum.CameraType.Custom, "camera back to the avatar")
check(findGui("ApexGPHud") == nil, "HUD removed")
check(localPlayer:GetAttribute("ApexCircuit") == "", "back in the paddock")
for _ = 1, 5 do
	frame(1 / 60)
end

-- a second circuit, left straight from the intro card
local spaPrompt = hub:FindFirstChild("Garage_spa"):FindFirstChild("RacePad"):FindFirstChild("RacePrompt")
sig(spaPrompt, "Triggered"):Fire(localPlayer)
waitFor(function()
	return findGui("ApexGPIntro") ~= nil
end, 60, "the Spa intro")
frame(1 / 60)
click(button(findGui("ApexGPIntro"), "Back to paddock"))
waitFor(function()
	return localPlayer.Character ~= nil
end, 5, "respawn after Spa")
check(workspace:FindFirstChild("ApexGPCircuit") == nil, "Spa removed")

-- saving on leave
Players.PlayerRemoving:Fire(other)
for i, p in playersList do
	if p == other then
		table.remove(playersList, i)
		break
	end
end
Players.PlayerRemoving:Fire(localPlayer)
task.wait(0.3)
local saved = stores["ApexGP_Records_v1"] and stores["ApexGP_Records_v1"].data["u1001"]
check(saved ~= nil, "records saved to the DataStore")
if saved then
	local rec = saved.tracks[CIRCUIT]
	check(rec and rec.best > 0 and rec.laps >= 1, "best lap stored")
	check(rec and #rec.ghost > 100, "ghost stored")
	check(rec and #rec.profile > 10, "delta profile stored")
	print(string.format("stored: best %.3f, laps %d, ghost %d chars, profile %d", rec.best, rec.laps, #rec.ghost, #rec.profile))
end
local ordered = stores["ApexGP_Lap_" .. CIRCUIT]
check(ordered and ordered.data["1001"] ~= nil, "leaderboard entry stored")

end

local ok, err = xpcall(main, debug.traceback)
if not ok then
	fail(err)
end
local tr = {}
for k, v in traffic do
	table.insert(tr, k .. "=" .. v)
end
table.sort(tr)
print("traffic: " .. table.concat(tr, " "))
print(string.format("%s in %.1fs, %d error(s)", if errors == 0 then "PASS" else "FAIL", os.clock() - clock0, errors))
process.exit(if errors == 0 then 0 else 1)
