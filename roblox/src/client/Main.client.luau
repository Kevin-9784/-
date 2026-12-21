-- Apex GP client.
--
-- In the paddock the player walks around as their avatar. When the server
-- sends them to a circuit (garage pad), this script builds the circuit
-- locally, then runs the car simulation at a fixed 240 Hz in the render
-- loop: input -> CarPhysics -> Session (timing) -> car model, camera, HUD.
-- The car pose goes to the server 15 times a second for other players, and
-- finished laps go to the server for records and leaderboards.

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local StarterGui = game:GetService("StarterGui")
local UserInputService = game:GetService("UserInputService")
local Workspace = game:GetService("Workspace")

local player = Players.LocalPlayer

local Shared = ReplicatedStorage:WaitForChild("ApexGP")
local Build = Shared:WaitForChild("Build")
local Physics = Shared:WaitForChild("Physics")
local Config = require(Shared:WaitForChild("Config"))
local Net = require(Shared:WaitForChild("Net"))
local Session = require(Shared:WaitForChild("Session"))
local TrackData = require(Shared:WaitForChild("TrackData"))
local TrackInfo = require(Shared:WaitForChild("TrackInfo"))
local Ui = require(Shared:WaitForChild("Ui"))
local TrackWorld = require(Physics:WaitForChild("TrackWorld"))
local CarPhysics = require(Physics:WaitForChild("CarPhysics"))
local CarModel = require(Build:WaitForChild("CarModel"))
local CircuitBuilder = require(Build:WaitForChild("CircuitBuilder"))

local here = script.Parent
local Audio = require(here:WaitForChild("Audio"))
local CameraRig = require(here:WaitForChild("CameraRig"))
local CircuitLighting = require(here:WaitForChild("CircuitLighting"))
local Hud = require(here:WaitForChild("Hud"))
local Input = require(here:WaitForChild("Input"))
local Menus = require(here:WaitForChild("Menus"))
local RemoteCars = require(here:WaitForChild("RemoteCars"))
local TouchControls = require(here:WaitForChild("TouchControls"))

local remotes = Net.get()

local ORIGIN = Config.CIRCUIT_ORIGIN
local S = Config.STUDS_PER_METER
local STEP = 1 / Config.PHYSICS_HZ
local MAX_STEPS = 30 -- per frame; slower frames drop simulated time instead of spiralling
local IMPACT_SHAKE = 1.5 -- m/s into a wall before the camera shakes
local LIGHT_ON = Color3.fromRGB(255, 34, 22)
local mobile = UserInputService.TouchEnabled and not UserInputService.KeyboardEnabled

local DEFAULT_SETTINGS = { tc = true, abs = true, autoGear = true, steer = true, camera = 1, ghost = true }

pcall(function()
	StarterGui:SetCoreGuiEnabled(Enum.CoreGuiType.Backpack, false)
end)

-- ------------------------------------------------------------------ paddock
local paddockGui = Ui.new("ScreenGui", {
	Name = "ApexGPPaddock",
	ResetOnSpawn = false,
	ZIndexBehavior = Enum.ZIndexBehavior.Sibling,
}, player:WaitForChild("PlayerGui"))
local banner = Ui.panel(paddockGui, {
	AnchorPoint = Vector2.new(0.5, 0),
	Position = UDim2.new(0.5, 0, 0, 10),
	Size = UDim2.fromOffset(460, 58),
	BackgroundColor3 = Ui.COLORS.bg,
	BackgroundTransparency = 0.25,
})
Ui.corner(banner, 8)
Ui.label(banner, "APEX GP  ·  PADDOCK", {
	Position = UDim2.fromOffset(0, 6),
	Size = UDim2.new(1, 0, 0, 24),
	Font = Ui.BLACK,
	TextSize = 20,
})
Ui.label(banner, if mobile
	then "Walk to a garage and tap Race on its glowing pad"
	else "Walk to a garage and hold E on its glowing pad to race", {
	Position = UDim2.fromOffset(0, 30),
	Size = UDim2.new(1, 0, 0, 20),
	TextSize = 15,
	TextColor3 = Ui.COLORS.dim,
})
local paddockNotice = Ui.label(paddockGui, "", {
	AnchorPoint = Vector2.new(0.5, 0),
	Position = UDim2.new(0.5, 0, 0, 76),
	Size = UDim2.fromOffset(560, 34),
	Font = Ui.BOLD,
	TextSize = 18,
	TextColor3 = Ui.COLORS.purple,
	BackgroundColor3 = Ui.COLORS.bg,
	BackgroundTransparency = 0.25,
	Visible = false,
})
Ui.corner(paddockNotice, 6)

local race = nil -- the current circuit session (nil in the paddock)

-- the showroom car turns slowly (locally, every client)
local showroomAngle = math.rad(-35)
RunService.RenderStepped:Connect(function(dt)
	if race then
		return
	end
	local hub = Workspace:FindFirstChild("ApexGPHub")
	local showroom = hub and hub:FindFirstChild("Showroom")
	local car = showroom and showroom:FindFirstChild("ShowroomCar")
	if car and car:IsA("Model") and car.PrimaryPart then
		showroomAngle += dt * 0.3
		car:PivotTo(CFrame.new(0, 1.7, 0) * CFrame.Angles(0, showroomAngle, 0))
	end
end)

-- ------------------------------------------------------------------ helpers
local function toSessionRecord(r: any)
	local rec = Session.emptyRecord()
	if type(r) ~= "table" then
		return rec
	end
	if type(r.best) == "number" and r.best > 0 then
		rec.best = r.best
		rec.sectors = r.sectors
	end
	for i = 1, 3 do
		local v = type(r.bestSectors) == "table" and r.bestSectors[i]
		if type(v) == "number" and v > 0 then
			rec.bestSectors[i] = v
		end
	end
	if type(r.profile) == "table" and #r.profile > 1 then
		rec.profile = r.profile
	end
	rec.laps = if type(r.laps) == "number" then r.laps else 0
	return rec
end

local function carFrame(car): CFrame
	return CarModel.frameFor(ORIGIN, car.x, car.y, car.z, car.yaw, car.pitch, car.roll)
end

local function saveSettings(R)
	remotes.SaveSettings:FireServer(R.settings)
end

local function applyAssists(R)
	local a = R.car.assists
	a.tc = R.settings.tc
	a.abs = R.settings.abs
	a.autoGear = R.settings.autoGear
	a.steer = R.settings.steer
	R.hud:setAssists(a)
	if R.touch then
		R.touch:setManual(not a.autoGear)
	end
end

local function setGantry(R, on: number, out: boolean)
	for k, pair in R.built.lights do
		local lit = not out and k <= on
		for _, lamp in pair do
			lamp.Color = if lit then LIGHT_ON else R.lightOff
			lamp.Material = if lit then Enum.Material.Neon else Enum.Material.SmoothPlastic
		end
	end
end

local function sessionEvents(R)
	return {
		onLights = function(on: number, out: boolean)
			R.hud:setLights(on, out)
			setGantry(R, on, out)
			R.audio:light(out)
		end,
		onSector = function(i: number, t: number, colour: string)
			R.hud:setSector(i, t, colour)
		end,
		onLap = function(info)
			R.hud:lapComplete(info, R.record.best)
			if info.valid then
				local lap = { time = info.time, sectors = info.sectors }
				if info.isBest and R.pending then
					lap.profile = R.pending.profile
					lap.ghost = R.pending.ghost
				end
				remotes.LapCompleted:FireServer(R.id, lap)
			end
			R.pending = nil
			task.delay(3, function()
				if race == R then
					R.hud:clearSectors()
				end
			end)
		end,
		onMessage = function(text: string, kind: string?)
			R.hud:flash(text, kind)
		end,
		onBest = function(rec, ghost: string)
			R.pending = { profile = rec.profile, ghost = ghost }
			R.ghostString = ghost
		end,
	}
end

local function newSession(R)
	R.session = Session.new(R.world, sessionEvents(R), R.record, R.ghostString)
end

local function placeOnGrid(R)
	local g = R.data.grid[1]
	R.car:reset({ x = g[1], y = g[2], z = g[3], yaw = g[4] })
	R.car.hold = true
	R.rig.initialised = false
end

local function updateGhost(R, pose)
	if pose then
		if not R.ghostView then
			R.ghostView = CarModel.create(Config.liveryFor(player.UserId), { ghost = true, name = "Ghost" })
		end
		R.ghostView.model.Parent = R.folder
		R.ghostView:setPose(CarModel.frameFor(ORIGIN, pose.x, pose.y, pose.z, pose.yaw), 0, nil)
	elseif R.ghostView then
		R.ghostView.model.Parent = nil
	end
end

-- ------------------------------------------------------------------ leaving
local function leaveRace()
	local R = race
	if not R then
		return
	end
	race = nil
	RunService:UnbindFromRenderStep("ApexGPDrive")
	if R.intro then
		R.intro.close()
	end
	if R.pauseMenu then
		R.pauseMenu.close()
	end
	-- (fields may be missing if building the circuit failed half way)
	if R.poseConn then
		R.poseConn:Disconnect()
	end
	for _, key in { "remote", "input", "touch", "hud", "audio" } do
		if R[key] then
			R[key]:destroy()
		end
	end
	if R.folder then
		R.folder:Destroy()
	end
	CircuitLighting.restore()
	local cam = Workspace.CurrentCamera
	cam.CameraType = Enum.CameraType.Custom
	cam.FieldOfView = 70
	paddockGui.Enabled = true
	remotes.LeaveCircuit:FireServer()
end

-- ------------------------------------------------------------------ driving
local function beginDriving(R)
	R.intro = nil
	R.phase = "driving"
	R.hud:setVisible(true)
	if R.touch then
		R.touch:setVisible(true)
	end
	R.acc = 0
	R.rig.initialised = false
	R.session:startLights()
	R.car.hold = true
end

local function restart(R)
	placeOnGrid(R)
	newSession(R)
	R.hud:clearSectors()
	R.session:startLights()
	R.car.hold = true
end

local function resume(R)
	if R.pauseMenu then
		R.pauseMenu.close()
		R.pauseMenu = nil
	end
	R.phase = "driving"
	R.acc = 0
end

local function pause(R)
	R.phase = "paused"
	R.pauseMenu = Menus.pause(R.settings, R.rig:label(), {
		resume = function()
			resume(R)
		end,
		restart = function()
			resume(R)
			restart(R)
		end,
		leave = function()
			leaveRace()
		end,
		changed = function()
			applyAssists(R)
			saveSettings(R)
		end,
		camera = function(): string
			local label = R.rig:next()
			R.settings.camera = R.rig.index
			saveSettings(R)
			return label
		end,
	}, mobile)
end

local function resetToTrack(R)
	local car, s = R.car, R.session
	if s.phase ~= "running" then
		return
	end
	local pose = R.world:poseAt(car.q.s, 0)
	car:reset(pose)
	s:invalidate()
	R.hud:note("Back on track")
	R.rig.initialised = false
end

local function handleEvent(R, ev: string)
	if ev == "pause" then
		if R.phase == "driving" then
			pause(R)
		elseif R.phase == "paused" then
			resume(R)
		end
		return
	end
	if ev == "start" and R.phase == "intro" and R.intro then
		R.intro.start()
		return
	end
	if R.phase ~= "driving" then
		return
	end
	local car = R.car
	if ev == "shiftUp" and not car.assists.autoGear then
		car:shiftUp()
	elseif ev == "shiftDown" and not car.assists.autoGear then
		car:shiftDown()
	elseif ev == "camera" then
		R.hud:note(R.rig:next())
		R.settings.camera = R.rig.index
		saveSettings(R)
	elseif ev == "reset" then
		resetToTrack(R)
	elseif ev == "ghost" then
		R.settings.ghost = not R.settings.ghost
		R.hud:note(if R.settings.ghost then "Ghost on" else "Ghost off")
		saveSettings(R)
	end
end

local function frame(R, dt: number)
	dt = math.min(dt, 0.1)
	for _, ev in R.input:takeEvents() do
		handleEvent(R, ev)
		if race ~= R then
			return
		end
	end
	local car = R.car
	if R.phase == "intro" then
		R.input:update(dt)
		R.orbit += dt * 0.25
		local cf = carFrame(car)
		R.view:setPose(cf, 0, nil)
		R.rig:orbit(cf.Position, R.orbit, 7.5 * S, 2.4 * S)
		return
	elseif R.phase == "paused" then
		return
	end

	local ctrl = R.input:update(dt)
	R.acc += dt
	local steps = 0
	while R.acc >= STEP and steps < MAX_STEPS do
		car:step(STEP, ctrl)
		R.session:update(STEP, car)
		if car.impact > IMPACT_SHAKE then
			R.rig.shake = math.max(R.rig.shake, math.min(car.impact / 8, 1))
			R.audio:impact(car.impact)
		end
		R.acc -= STEP
		steps += 1
	end
	if steps >= MAX_STEPS then
		R.acc = 0
	end

	local cf = carFrame(car)
	R.view:setPose(cf, car.steer, car.wheelAngle)
	local ghost = if R.settings.ghost then R.session:ghostPose() else nil
	updateGhost(R, ghost)
	local others = R.remote:update(dt)
	R.rig:update(car, cf, R.view, dt)
	R.hud:update(car, R.session, ghost, others)
	R.audio:update(car, dt)

	R.poseTimer += dt
	if R.poseTimer >= 1 / Config.POSE_RATE then
		R.poseTimer = 0
		remotes.Pose:FireServer(car.x, car.y, car.z, car.yaw, car.pitch, car.roll, car.steer, car:speed())
	end
end

-- ------------------------------------------------------------------ entering
local function startRace(id: string, payload: any)
	local info = TrackInfo.byId[id]
	if race or not info or not TrackData.has(id) then
		return
	end
	payload = if type(payload) == "table" then payload else {}
	local R: any = { id = id, phase = "loading", acc = 0, poseTimer = 0, orbit = 0 }
	race = R
	R.settings = table.clone(DEFAULT_SETTINGS)
	if type(payload.settings) == "table" then
		for k, v in payload.settings do
			if type(DEFAULT_SETTINGS[k]) == type(v) then
				R.settings[k] = v
			end
		end
	end
	R.top = if type(payload.top) == "table" then payload.top else {}
	paddockGui.Enabled = false
	local cam = Workspace.CurrentCamera
	cam.CameraType = Enum.CameraType.Scriptable

	local loading = Menus.loading(info)
	local data = TrackData.get(id)
	local world = TrackWorld.new(data)
	R.data, R.world = data, world
	local folder = Instance.new("Folder")
	folder.Name = "ApexGPCircuit"
	folder.Parent = Workspace
	R.folder = folder
	-- look at the start line while the circuit appears
	local g = data.grid[1]
	cam.CFrame = CFrame.lookAt(ORIGIN + Vector3.new(g[1], g[2] + 40, g[3]) * S, ORIGIN + Vector3.new(g[1], g[2], g[3]) * S)
	R.built = CircuitBuilder.build(data, world, {
		parent = folder,
		yield = true,
		trees = if mobile then 600 else nil,
		onProgress = function(frac: number, text: string)
			loading.set(frac, text)
		end,
	})
	R.lightOff = R.built.lights[1][1].Color
	CircuitLighting.apply(data.sky)

	R.car = CarPhysics.new(world)
	R.view = CarModel.create(Config.liveryFor(player.UserId), { name = "MyCar" })
	R.view.model.Parent = folder
	R.input = Input.new()
	R.touch = if mobile then TouchControls.new(R.input) else nil
	if R.touch then
		R.touch:setVisible(false) -- shown once the intro card is closed
	end
	R.rig = CameraRig.new(world, ORIGIN)
	R.rig:setIndex(R.settings.camera)
	R.hud = Hud.new(data, info, { mobile = mobile })
	R.hud:setVisible(false) -- the intro card has the stage until START
	R.audio = Audio.new()
	R.remote = RemoteCars.new(id, ORIGIN, folder)
	R.poseConn = remotes.Pose.OnClientEvent:Connect(function(...)
		R.remote:onPose(...)
	end)
	R.record = toSessionRecord(payload.record)
	R.ghostString = if type(payload.record) == "table" and type(payload.record.ghost) == "string" then payload.record.ghost else ""
	applyAssists(R)
	newSession(R)
	placeOnGrid(R)
	R.hud:setBest(R.record.best)
	loading.set(1, "Ready")
	loading.close()

	R.phase = "intro"
	R.intro = Menus.intro(info, data, R.record, R.top, mobile, function()
		if race == R then
			beginDriving(R)
		end
	end, leaveRace)
	RunService:BindToRenderStep("ApexGPDrive", Enum.RenderPriority.Camera.Value + 1, function(dt)
		frame(R, dt)
	end)
end

remotes.EnterCircuit.OnClientEvent:Connect(function(id: string, payload: any)
	local ok, err = pcall(startRace, id, payload)
	if not ok then
		warn("[ApexGP] could not start the circuit:", err)
		-- get the player back to the paddock rather than leaving them stuck
		if race then
			pcall(leaveRace)
		else
			remotes.LeaveCircuit:FireServer()
		end
		local loadingGui = player.PlayerGui:FindFirstChild("ApexGPLoading")
		if loadingGui then
			loadingGui:Destroy()
		end
		local cam = Workspace.CurrentCamera
		cam.CameraType = Enum.CameraType.Custom
		paddockGui.Enabled = true
	end
end)

remotes.Notice.OnClientEvent:Connect(function(text: string, kind: string?)
	if race and race.hud then
		race.hud:flash(text, kind or "record", 5)
	else
		paddockNotice.Text = text
		paddockNotice.Visible = true
		task.delay(6, function()
			if paddockNotice.Text == text then
				paddockNotice.Visible = false
			end
		end)
	end
end)
