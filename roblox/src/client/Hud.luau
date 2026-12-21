-- Heads-up display while driving: timing tower, sectors, live delta, speed,
-- gear and rev lights, pedals, minimap, start lights and messages.

local Players = game:GetService("Players")

local Shared = game:GetService("ReplicatedStorage"):WaitForChild("ApexGP")
local Format = require(Shared:WaitForChild("Format"))
local TrackMap = require(Shared:WaitForChild("TrackMap"))
local Ui = require(Shared:WaitForChild("Ui"))

local C = Ui.COLORS

local Hud = {}
Hud.__index = Hud

local SECTOR_COLOURS = {
	purple = C.purple,
	green = C.green,
	yellow = C.yellow,
	invalid = Color3.fromRGB(90, 94, 104),
}

local MAP_SIZE = 190

local function mono(parent: Instance, text: string, size: number, props: { [string]: any }?)
	local p = { Font = Enum.Font.RobotoMono, TextSize = size }
	for k, v in props or {} do
		p[k] = v
	end
	return Ui.label(parent, text, p)
end

--- opts: { mobile: boolean }
function Hud.new(data, info, opts: { mobile: boolean? }?)
	local self = setmetatable({}, Hud)
	local mobile = opts and opts.mobile or false
	self.mobile = mobile
	local gui = Ui.new("ScreenGui", {
		Name = "ApexGPHud",
		ResetOnSpawn = false,
		IgnoreGuiInset = true,
		ZIndexBehavior = Enum.ZIndexBehavior.Sibling,
		DisplayOrder = 5,
	}, Players.LocalPlayer:WaitForChild("PlayerGui"))
	self.gui = gui
	local vp = Ui.viewport()
	local scale = math.clamp(vp.Y / 820, 0.62, 1.25)
	Ui.new("UIScale", { Scale = scale }, gui)

	-- timing tower ---------------------------------------------------------
	local tower = Ui.panel(gui, {
		Name = "Timing",
		Position = UDim2.fromOffset(16, if mobile then 12 else 56),
		Size = UDim2.fromOffset(292, 252),
		BackgroundColor3 = C.bg,
		BackgroundTransparency = 0.2,
	})
	Ui.corner(tower, 8)
	Ui.padding(tower, 12)
	local accent = Ui.new("Frame", {
		BackgroundColor3 = info.colors[1],
		BorderSizePixel = 0,
		Size = UDim2.new(1, 24, 0, 4),
		Position = UDim2.fromOffset(-12, -12),
	}, tower)
	Ui.corner(accent, 2)
	Ui.label(tower, string.upper(info.name), {
		Size = UDim2.new(1, 0, 0, 18),
		Font = Ui.BOLD,
		TextSize = 15,
		TextColor3 = C.dim,
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	self.lapLabel = Ui.label(tower, "LAP 1", {
		Position = UDim2.fromOffset(0, 20),
		Size = UDim2.new(1, 0, 0, 22),
		Font = Ui.BLACK,
		TextSize = 20,
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	self.invalidTag = Ui.label(tower, "INVALID", {
		Position = UDim2.new(1, -86, 0, 21),
		Size = UDim2.fromOffset(86, 20),
		Font = Ui.BOLD,
		TextSize = 13,
		BackgroundTransparency = 0,
		BackgroundColor3 = C.red,
		Visible = false,
	})
	Ui.corner(self.invalidTag, 4)
	self.timeLabel = mono(tower, "0:00.000", 40, {
		Position = UDim2.fromOffset(0, 44),
		Size = UDim2.new(1, 0, 0, 46),
		Font = Enum.Font.RobotoMono,
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	self.deltaLabel = mono(tower, "", 22, {
		Position = UDim2.fromOffset(0, 90),
		Size = UDim2.new(1, 0, 0, 26),
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	local sectors = Ui.frame(tower, { Position = UDim2.fromOffset(0, 120), Size = UDim2.new(1, 0, 0, 46) })
	Ui.list(sectors, false, 6)
	self.sectorBoxes = {}
	for i = 1, 3 do
		local box = Ui.panel(sectors, {
			Size = UDim2.new(1 / 3, -4, 1, 0),
			BackgroundColor3 = C.panel2,
			BackgroundTransparency = 0,
			LayoutOrder = i,
		})
		Ui.corner(box, 5)
		Ui.label(box, "S" .. i, {
			Position = UDim2.fromOffset(6, 2),
			Size = UDim2.new(1, -12, 0, 16),
			TextSize = 13,
			Font = Ui.BOLD,
			TextColor3 = C.text,
			TextTransparency = 0.25,
			TextXAlignment = Enum.TextXAlignment.Left,
		})
		local t = mono(box, "--.---", 17, {
			Position = UDim2.fromOffset(6, 20),
			Size = UDim2.new(1, -12, 0, 22),
			TextXAlignment = Enum.TextXAlignment.Left,
		})
		self.sectorBoxes[i] = { box = box, time = t }
	end
	local function row(y: number, label: string)
		Ui.label(tower, label, {
			Position = UDim2.fromOffset(0, y),
			Size = UDim2.fromOffset(60, 24),
			Font = Ui.BOLD,
			TextSize = 15,
			TextColor3 = C.dim,
			TextXAlignment = Enum.TextXAlignment.Left,
		})
		return mono(tower, "--:--.---", 20, {
			Position = UDim2.fromOffset(60, y),
			Size = UDim2.new(1, -60, 0, 24),
			TextXAlignment = Enum.TextXAlignment.Right,
		})
	end
	self.lastLabel = row(176, "LAST")
	self.bestLabel = row(202, "BEST")

	-- speed cluster ---------------------------------------------------------
	local cluster = Ui.panel(gui, {
		Name = "Cluster",
		AnchorPoint = if mobile then Vector2.new(0.5, 1) else Vector2.new(1, 1),
		Position = if mobile then UDim2.new(0.5, 0, 1, -14) else UDim2.new(1, -18, 1, -18),
		Size = UDim2.fromOffset(300, 132),
		BackgroundColor3 = C.bg,
		BackgroundTransparency = 0.2,
	})
	Ui.corner(cluster, 10)
	local leds = Ui.frame(cluster, { Position = UDim2.fromOffset(14, 10), Size = UDim2.new(1, -28, 0, 12) })
	Ui.list(leds, false, 4)
	self.leds = {}
	for i = 1, 15 do
		local col = if i <= 5 then C.green elseif i <= 10 then C.red else C.blue
		local led = Ui.new("Frame", {
			Size = UDim2.new(1 / 15, -4, 1, 0),
			BackgroundColor3 = col,
			BackgroundTransparency = 0.85,
			BorderSizePixel = 0,
			LayoutOrder = i,
		}, leds)
		Ui.corner(led, 6)
		self.leds[i] = led
	end
	self.gearLabel = Ui.label(cluster, "N", {
		Position = UDim2.fromOffset(14, 28),
		Size = UDim2.fromOffset(70, 84),
		Font = Ui.BLACK,
		TextSize = 72,
	})
	self.speedLabel = Ui.label(cluster, "0", {
		Position = UDim2.fromOffset(90, 30),
		Size = UDim2.fromOffset(150, 62),
		Font = Ui.BLACK,
		TextSize = 58,
		TextXAlignment = Enum.TextXAlignment.Right,
	})
	Ui.label(cluster, "KM/H", {
		Position = UDim2.fromOffset(90, 90),
		Size = UDim2.fromOffset(150, 18),
		Font = Ui.BOLD,
		TextSize = 14,
		TextColor3 = C.dim,
		TextXAlignment = Enum.TextXAlignment.Right,
	})
	self.assistLabel = Ui.label(cluster, "", {
		Position = UDim2.fromOffset(90, 108),
		Size = UDim2.fromOffset(150, 16),
		Font = Ui.BOLD,
		TextSize = 12,
		TextColor3 = C.dim,
		TextXAlignment = Enum.TextXAlignment.Right,
	})
	local function pedal(x: number, colour: Color3)
		local bg = Ui.new("Frame", {
			Position = UDim2.fromOffset(x, 30),
			Size = UDim2.fromOffset(12, 90),
			BackgroundColor3 = C.panel2,
			BorderSizePixel = 0,
		}, cluster)
		Ui.corner(bg, 4)
		local fill = Ui.new("Frame", {
			AnchorPoint = Vector2.new(0, 1),
			Position = UDim2.fromScale(0, 1),
			Size = UDim2.fromScale(1, 0),
			BackgroundColor3 = colour,
			BorderSizePixel = 0,
		}, bg)
		Ui.corner(fill, 4)
		return fill
	end
	self.throttleBar = pedal(254, C.green)
	self.brakeBar = pedal(272, C.red)

	-- minimap ---------------------------------------------------------------
	local mapPanel = Ui.panel(gui, {
		Name = "Minimap",
		AnchorPoint = if mobile then Vector2.new(1, 0) else Vector2.new(0, 1),
		-- on touch screens it sits below the unscaled pause/camera buttons (12..52 px)
		Position = if mobile then UDim2.new(1, -14, 0, math.ceil(62 / scale)) else UDim2.new(0, 16, 1, -18),
		Size = UDim2.fromOffset(MAP_SIZE, MAP_SIZE),
		BackgroundColor3 = C.bg,
		BackgroundTransparency = 0.35,
	})
	Ui.corner(mapPanel, 10)
	self.map = TrackMap.draw(mapPanel, data, MAP_SIZE, MAP_SIZE, {
		thickness = 4,
		padding = 10,
		segments = 160,
		color = Color3.fromRGB(210, 214, 222),
		startColor = C.accent,
		zIndex = 2,
	})
	local function dot(colour: Color3, size: number, z: number)
		local d = Ui.new("Frame", {
			AnchorPoint = Vector2.new(0.5, 0.5),
			Size = UDim2.fromOffset(size, size),
			BackgroundColor3 = colour,
			BorderSizePixel = 0,
			ZIndex = z,
			Visible = false,
		}, self.map.frame)
		Ui.corner(d, size)
		Ui.stroke(d, Color3.new(0, 0, 0), 1, 0.3)
		return d
	end
	self.dot = dot
	self.carDot = dot(C.accent, 11, 6)
	self.carDot.Visible = true
	self.ghostDot = dot(Color3.fromRGB(120, 200, 255), 9, 5)
	self.otherDots = {}

	-- start lights ------------------------------------------------------------
	local lights = Ui.frame(gui, {
		Name = "StartLights",
		AnchorPoint = Vector2.new(0.5, 0),
		Position = UDim2.new(0.5, 0, 0, if mobile then 40 else 70),
		Size = UDim2.fromOffset(5 * 64 + 4 * 10, 130),
		Visible = false,
	})
	Ui.list(lights, false, 10)
	self.lightsFrame = lights
	self.lightCircles = {}
	for k = 1, 5 do
		local col = Ui.panel(lights, {
			Size = UDim2.fromOffset(64, 130),
			BackgroundColor3 = Color3.fromRGB(14, 14, 16),
			BackgroundTransparency = 0,
			LayoutOrder = k,
		})
		Ui.corner(col, 10)
		local pair = {}
		for j = 1, 2 do
			local c = Ui.new("Frame", {
				Position = UDim2.fromOffset(10, 10 + (j - 1) * 60),
				Size = UDim2.fromOffset(44, 44),
				BackgroundColor3 = Color3.fromRGB(50, 10, 10),
				BorderSizePixel = 0,
			}, col)
			Ui.corner(c, 22)
			pair[j] = c
		end
		self.lightCircles[k] = pair
	end
	self.lightsHideAt = 0

	-- message banner, lap toast, small toast ------------------------------------
	self.banner = Ui.label(gui, "", {
		Name = "Banner",
		AnchorPoint = Vector2.new(0.5, 0),
		Position = UDim2.new(0.5, 0, 0, if mobile then 180 else 214),
		Size = UDim2.fromOffset(520, 40),
		Font = Ui.BLACK,
		TextSize = 22,
		BackgroundTransparency = 0.15,
		BackgroundColor3 = C.bg,
		Visible = false,
	})
	Ui.corner(self.banner, 6)
	self.bannerUntil = 0

	self.toast = Ui.panel(gui, {
		Name = "LapToast",
		AnchorPoint = Vector2.new(0.5, 0),
		Position = UDim2.new(0.5, 0, 0, if mobile then 228 else 262), -- below the banner
		Size = UDim2.fromOffset(420, 96),
		BackgroundColor3 = C.bg,
		BackgroundTransparency = 0.1,
		Visible = false,
	})
	Ui.corner(self.toast, 10)
	self.toastTitle = Ui.label(self.toast, "", {
		Position = UDim2.fromOffset(0, 10),
		Size = UDim2.new(1, 0, 0, 24),
		Font = Ui.BOLD,
		TextSize = 18,
		TextColor3 = C.dim,
	})
	self.toastTime = mono(self.toast, "", 40, { Position = UDim2.fromOffset(0, 36), Size = UDim2.new(1, 0, 0, 46) })
	self.toastUntil = 0

	self.small = Ui.label(gui, "", {
		Name = "SmallToast",
		AnchorPoint = Vector2.new(0.5, 1),
		Position = UDim2.new(0.5, 0, 1, if mobile then -160 else -30),
		Size = UDim2.fromOffset(240, 30),
		Font = Ui.BOLD,
		TextSize = 16,
		BackgroundTransparency = 0.25,
		BackgroundColor3 = C.bg,
		Visible = false,
	})
	Ui.corner(self.small, 6)
	self.smallUntil = 0
	return self
end

-- ------------------------------------------------------------------ events
function Hud:setLights(on: number, out: boolean)
	self.lightsFrame.Visible = true
	for k, pair in self.lightCircles do
		for _, c in pair do
			c.BackgroundColor3 = if (not out and k <= on) then Color3.fromRGB(255, 30, 20) else Color3.fromRGB(50, 10, 10)
		end
	end
	if out then
		self.lightsHideAt = os.clock() + 1.5
	else
		self.lightsHideAt = 0
	end
end

function Hud:hideLights()
	self.lightsFrame.Visible = false
end

function Hud:flash(text: string, kind: string?, duration: number?)
	local b = self.banner
	b.Text = text
	b.TextColor3 = if kind == "warn" then Color3.fromRGB(255, 120, 100)
		elseif kind == "good" then C.green
		elseif kind == "record" then C.purple
		else C.text
	b.Visible = true
	self.bannerUntil = os.clock() + (duration or 2.5)
end

function Hud:note(text: string)
	self.small.Text = text
	self.small.Visible = true
	self.smallUntil = os.clock() + 1.6
end

function Hud:setSector(i: number, t: number, colour: string)
	local b = self.sectorBoxes[i]
	if not b then
		return
	end
	b.box.BackgroundColor3 = SECTOR_COLOURS[colour] or C.panel2
	b.time.Text = string.format("%.3f", t)
	b.time.TextColor3 = if colour == "yellow" then Color3.new(0.05, 0.05, 0.05) else C.text
end

function Hud:clearSectors()
	for _, b in self.sectorBoxes do
		b.box.BackgroundColor3 = C.panel2
		b.time.Text = "--.---"
		b.time.TextColor3 = C.text
	end
end

function Hud:lapComplete(info, best: number?)
	self.lastLabel.Text = Format.time(info.time) .. (if info.valid then "" else "*")
	self.lastLabel.TextColor3 = if not info.valid then C.dim elseif info.isBest then C.purple else C.text
	if best then
		self.bestLabel.Text = Format.time(best)
	end
	self.toastTitle.Text = if not info.valid then string.format("LAP %d · INVALID", info.lap)
		elseif info.isBest then string.format("LAP %d · PERSONAL BEST", info.lap)
		else string.format("LAP %d", info.lap)
	self.toastTitle.TextColor3 = if not info.valid then C.dim elseif info.isBest then C.purple else C.dim
	self.toastTime.Text = Format.time(info.time)
	self.toastTime.TextColor3 = if info.isBest then C.purple else C.text
	self.toast.Visible = true
	self.toastUntil = os.clock() + 3.5
end

function Hud:setBest(best: number?)
	self.bestLabel.Text = Format.time(best)
end

function Hud:setAssists(a)
	local tags = {}
	if a.tc then
		table.insert(tags, "TC")
	end
	if a.abs then
		table.insert(tags, "ABS")
	end
	table.insert(tags, if a.autoGear then "AUTO" else "MANUAL")
	if a.steer then
		table.insert(tags, "STEER")
	end
	self.assistLabel.Text = table.concat(tags, " · ")
end

-- ------------------------------------------------------------------ per frame
--- others: list of { x, z } for other cars on the circuit
function Hud:update(car, session, ghostPose, others: { Vector2 }?)
	local now = os.clock()
	-- timing
	local running = session.phase == "running"
	self.lapLabel.Text = if session.standing then "OUT LAP" else string.format("LAP %d", session.lap)
	self.timeLabel.Text = Format.time(if running then session:lapTime() else 0)
	self.timeLabel.TextColor3 = if session.invalid then C.dim else C.text
	self.invalidTag.Visible = session.invalid and running
	local d = session:delta(car.q.s)
	if d then
		self.deltaLabel.Text = Format.time(d, true)
		self.deltaLabel.TextColor3 = if d <= 0 then C.green else C.red
	else
		self.deltaLabel.Text = ""
	end
	-- cluster
	local kmh = car:speedKmh()
	self.speedLabel.Text = tostring(math.floor(kmh + 0.5))
	self.gearLabel.Text = if car.gear == 0 then "N" elseif car.gear < 0 then "R" else tostring(car.gear)
	local p = car.p
	local frac = math.clamp((car.rpm - p.rpmIdle) / (p.rpmMax - p.rpmIdle), 0, 1)
	local lit = math.floor(frac ^ 1.6 * 15 + 0.5)
	local flash = frac > 0.97 and (math.floor(now * 12) % 2 == 0)
	for i, led in self.leds do
		led.BackgroundTransparency = if flash then 0.85 elseif i <= lit then 0 else 0.85
	end
	self.throttleBar.Size = UDim2.fromScale(1, math.clamp(car.throttleIn, 0, 1))
	self.brakeBar.Size = UDim2.fromScale(1, math.clamp(car.brakeIn, 0, 1))
	-- minimap
	local pos = self.map.project(car.x, car.z)
	self.carDot.Position = UDim2.fromOffset(pos.X, pos.Y)
	if ghostPose then
		local g = self.map.project(ghostPose.x, ghostPose.z)
		self.ghostDot.Position = UDim2.fromOffset(g.X, g.Y)
		self.ghostDot.Visible = true
	else
		self.ghostDot.Visible = false
	end
	local list = others or {}
	for i, o in list do
		local dot = self.otherDots[i]
		if not dot then
			dot = self.dot(Color3.fromRGB(240, 240, 240), 8, 4)
			self.otherDots[i] = dot
		end
		local q = self.map.project(o.X, o.Y)
		dot.Position = UDim2.fromOffset(q.X, q.Y)
		dot.Visible = true
	end
	for i = #list + 1, #self.otherDots do
		self.otherDots[i].Visible = false
	end
	-- timed elements
	if self.lightsHideAt > 0 and now > self.lightsHideAt then
		self.lightsHideAt = 0
		self.lightsFrame.Visible = false
	end
	if self.banner.Visible and now > self.bannerUntil then
		self.banner.Visible = false
	end
	if self.toast.Visible and now > self.toastUntil then
		self.toast.Visible = false
	end
	if self.small.Visible and now > self.smallUntil then
		self.small.Visible = false
	end
end

function Hud:setVisible(v: boolean)
	self.gui.Enabled = v
end

function Hud:destroy()
	self.gui:Destroy()
end

return Hud
