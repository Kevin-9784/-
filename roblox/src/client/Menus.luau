-- Full-screen menus around a circuit session: the loading screen while the
-- circuit is built, the intro card (map, your best, the circuit record) and
-- the pause menu (assists, camera, ghost, restart, back to the paddock).

local Players = game:GetService("Players")
local TweenService = game:GetService("TweenService")

local Shared = game:GetService("ReplicatedStorage"):WaitForChild("ApexGP")
local Format = require(Shared:WaitForChild("Format"))
local TrackMap = require(Shared:WaitForChild("TrackMap"))
local Ui = require(Shared:WaitForChild("Ui"))

local C = Ui.COLORS

local Menus = {}

local function screen(name: string, order: number): ScreenGui
	local gui = Ui.new("ScreenGui", {
		Name = name,
		ResetOnSpawn = false,
		IgnoreGuiInset = true,
		ZIndexBehavior = Enum.ZIndexBehavior.Sibling,
		DisplayOrder = order,
	}, Players.LocalPlayer:WaitForChild("PlayerGui"))
	local vp = Ui.viewport()
	Ui.new("UIScale", { Scale = math.clamp(math.min(vp.Y / 820, vp.X / 1100), 0.55, 1.2) }, gui)
	return gui
end

-- ------------------------------------------------------------------ loading
function Menus.loading(info)
	local gui = screen("ApexGPLoading", 20)
	local bg = Ui.new("Frame", {
		Size = UDim2.fromScale(1, 1),
		BackgroundColor3 = C.bg,
		BorderSizePixel = 0,
	}, gui)
	Ui.new("UIGradient", {
		Color = ColorSequence.new(Color3.fromRGB(26, 30, 42), Color3.fromRGB(8, 9, 12)),
		Rotation = 90,
	}, bg)
	local box = Ui.frame(bg, {
		AnchorPoint = Vector2.new(0.5, 0.5),
		Position = UDim2.fromScale(0.5, 0.5),
		Size = UDim2.fromOffset(640, 240),
	})
	local stripe = Ui.new("Frame", { BackgroundColor3 = info.colors[1], BorderSizePixel = 0, Size = UDim2.fromOffset(90, 6) }, box)
	Ui.new("Frame", { BackgroundColor3 = info.colors[2], BorderSizePixel = 0, Size = UDim2.fromOffset(45, 6), Position = UDim2.fromOffset(90, 0) }, stripe)
	Ui.label(box, string.upper(info.country), {
		Position = UDim2.fromOffset(0, 18),
		Size = UDim2.new(1, 0, 0, 24),
		Font = Ui.BOLD,
		TextSize = 20,
		TextColor3 = C.dim,
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	Ui.label(box, string.upper(info.fullName), {
		Position = UDim2.fromOffset(0, 44),
		Size = UDim2.new(1, 0, 0, 60),
		Font = Ui.BLACK,
		TextSize = 44,
		TextXAlignment = Enum.TextXAlignment.Left,
		TextScaled = false,
		TextWrapped = true,
	})
	local barBg = Ui.new("Frame", {
		Position = UDim2.fromOffset(0, 140),
		Size = UDim2.new(1, 0, 0, 8),
		BackgroundColor3 = C.panel2,
		BorderSizePixel = 0,
	}, box)
	Ui.corner(barBg, 4)
	local bar = Ui.new("Frame", { Size = UDim2.fromScale(0, 1), BackgroundColor3 = C.accent, BorderSizePixel = 0 }, barBg)
	Ui.corner(bar, 4)
	local status = Ui.label(box, "Preparing the circuit…", {
		Position = UDim2.fromOffset(0, 156),
		Size = UDim2.new(1, 0, 0, 24),
		TextSize = 18,
		TextColor3 = C.dim,
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	local self = {}
	function self.set(frac: number, text: string?)
		bar.Size = UDim2.fromScale(math.clamp(frac, 0, 1), 1)
		if text then
			status.Text = text .. "…"
		end
	end
	function self.close()
		local t = TweenService:Create(bg, TweenInfo.new(0.5), { BackgroundTransparency = 1 })
		for _, d in bg:GetDescendants() do
			if d:IsA("TextLabel") then
				TweenService:Create(d, TweenInfo.new(0.3), { TextTransparency = 1 }):Play()
			elseif d:IsA("Frame") then
				TweenService:Create(d, TweenInfo.new(0.3), { BackgroundTransparency = 1 }):Play()
			end
		end
		t:Play()
		task.delay(0.55, function()
			gui:Destroy()
		end)
	end
	return self
end

-- ------------------------------------------------------------------ intro card
--- record: Session record; top: leaderboard entries {name, ms}
function Menus.intro(info, data, record, top, mobile: boolean, onStart: () -> (), onLeave: () -> ())
	local gui = screen("ApexGPIntro", 15)
	local card = Ui.panel(gui, {
		AnchorPoint = Vector2.new(0, 0.5),
		Position = UDim2.new(0, 40, 0.5, 0),
		Size = UDim2.fromOffset(430, 600),
		BackgroundColor3 = C.bg,
		BackgroundTransparency = 0.08,
	})
	Ui.corner(card, 12)
	Ui.padding(card, 22)
	local stripe = Ui.new("Frame", { BackgroundColor3 = info.colors[1], BorderSizePixel = 0, Size = UDim2.fromOffset(70, 5) }, card)
	Ui.new("Frame", { BackgroundColor3 = info.colors[2], BorderSizePixel = 0, Size = UDim2.fromOffset(35, 5), Position = UDim2.fromOffset(70, 0) }, stripe)
	Ui.label(card, string.upper(info.city .. ", " .. info.country), {
		Position = UDim2.fromOffset(0, 14),
		Size = UDim2.new(1, 0, 0, 20),
		Font = Ui.BOLD,
		TextSize = 15,
		TextColor3 = C.dim,
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	Ui.label(card, info.fullName, {
		Position = UDim2.fromOffset(0, 36),
		Size = UDim2.new(1, 0, 0, 64),
		Font = Ui.BLACK,
		TextSize = 28,
		TextWrapped = true,
		TextXAlignment = Enum.TextXAlignment.Left,
		TextYAlignment = Enum.TextYAlignment.Top,
	})
	Ui.label(card, string.format("%.3f km  ·  %d turns  ·  %s", data.length / 1000, info.turns, info.direction), {
		Position = UDim2.fromOffset(0, 100),
		Size = UDim2.new(1, 0, 0, 20),
		TextSize = 16,
		TextColor3 = C.dim,
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	local mapHolder = Ui.frame(card, { Position = UDim2.fromOffset(0, 128), Size = UDim2.new(1, 0, 0, 230) })
	TrackMap.draw(mapHolder, data, 386, 230, {
		thickness = 6,
		padding = 6,
		segments = 200,
		sectorColors = TrackMap.SECTOR_COLORS,
		startColor = Color3.new(1, 1, 1),
	})
	local function stat(y: number, label: string, value: string, colour: Color3?)
		Ui.label(card, label, {
			Position = UDim2.fromOffset(0, y),
			Size = UDim2.new(0.5, 0, 0, 24),
			Font = Ui.BOLD,
			TextSize = 15,
			TextColor3 = C.dim,
			TextXAlignment = Enum.TextXAlignment.Left,
		})
		Ui.label(card, value, {
			Position = UDim2.new(0.4, 0, 0, y),
			Size = UDim2.new(0.6, 0, 0, 24),
			Font = Enum.Font.RobotoMono,
			TextSize = 20,
			TextColor3 = colour or C.text,
			TextXAlignment = Enum.TextXAlignment.Right,
			TextTruncate = Enum.TextTruncate.AtEnd,
		})
	end
	stat(372, "YOUR BEST", Format.time(record.best), if record.best then C.purple else C.dim)
	local secs = {}
	for i = 1, 3 do
		local v = record.bestSectors[i]
		secs[i] = if v then string.format("%.3f", v) else "--.---"
	end
	stat(400, "BEST SECTORS", table.concat(secs, "  "), C.dim)
	local rec = top and top[1]
	stat(428, "CIRCUIT RECORD", if rec then Format.time(rec.ms / 1000) else "--:--.---", C.yellow)
	if rec then
		Ui.label(card, rec.name, {
			Position = UDim2.fromOffset(0, 452),
			Size = UDim2.new(1, 0, 0, 18),
			TextSize = 14,
			TextColor3 = C.dim,
			TextXAlignment = Enum.TextXAlignment.Right,
		})
	end
	local start = Ui.button(card, "START  ▶", {
		Position = UDim2.new(0, 0, 1, -98),
		Size = UDim2.new(1, 0, 0, 52),
		BackgroundColor3 = C.accent,
		Font = Ui.BLACK,
		TextSize = 24,
	})
	local hint = if mobile then "Tap START" else "Press Enter or Gamepad A"
	Ui.label(card, hint, {
		Position = UDim2.new(0, 0, 1, -40),
		Size = UDim2.new(0.55, 0, 0, 36),
		TextSize = 14,
		TextColor3 = C.dim,
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	local leave = Ui.button(card, "Back to paddock", {
		AnchorPoint = Vector2.new(1, 0),
		Position = UDim2.new(1, 0, 1, -40),
		Size = UDim2.fromOffset(170, 36),
		TextSize = 15,
	})
	local done = false
	local self = {}
	function self.close()
		if not done then
			done = true
			gui:Destroy()
		end
	end
	start.Activated:Connect(function()
		if not done then
			self.close()
			onStart()
		end
	end)
	leave.Activated:Connect(function()
		if not done then
			self.close()
			onLeave()
		end
	end)
	function self.start()
		if not done then
			self.close()
			onStart()
		end
	end
	return self
end

-- ------------------------------------------------------------------ pause menu
--- settings: { tc, abs, autoGear, steer, camera, ghost }
--- actions: resume(), restart(), leave(), changed(key, value), camera() -> label
function Menus.pause(settings, cameraLabel: string, actions, mobile: boolean?)
	local gui = screen("ApexGPPause", 25)
	Ui.new("Frame", {
		Size = UDim2.fromScale(1, 1),
		BackgroundColor3 = Color3.new(0, 0, 0),
		BackgroundTransparency = 0.45,
		BorderSizePixel = 0,
	}, gui)
	local card = Ui.panel(gui, {
		AnchorPoint = Vector2.new(0.5, 0.5),
		Position = UDim2.fromScale(0.5, 0.5),
		Size = UDim2.fromOffset(420, 560),
		BackgroundColor3 = C.bg,
		BackgroundTransparency = 0.05,
	})
	Ui.corner(card, 12)
	Ui.padding(card, 22)
	Ui.label(card, "PAUSED", {
		Size = UDim2.new(1, 0, 0, 34),
		Font = Ui.BLACK,
		TextSize = 30,
		TextXAlignment = Enum.TextXAlignment.Left,
	})
	local list = Ui.frame(card, { Position = UDim2.fromOffset(0, 48), Size = UDim2.new(1, 0, 1, -48) })
	Ui.list(list, true, 8)
	local order = 0
	local function add(inst: GuiObject)
		order += 1
		inst.LayoutOrder = order
		inst.Parent = list
		return inst
	end
	local resume = add(Ui.button(nil, "Resume", { Size = UDim2.new(1, 0, 0, 44), BackgroundColor3 = C.accent }))
	resume.Activated:Connect(actions.resume)
	local function toggle(key: string, label: string)
		local b = add(Ui.button(nil, "", { Size = UDim2.new(1, 0, 0, 38), TextXAlignment = Enum.TextXAlignment.Left, Font = Ui.FONT }))
		Ui.new("UIPadding", { PaddingLeft = UDim.new(0, 14) }, b)
		local function refresh()
			b.Text = label .. ":  " .. (if settings[key] then "ON" else "OFF")
			b.TextColor3 = if settings[key] then C.text else C.dim
		end
		refresh()
		b.Activated:Connect(function()
			settings[key] = not settings[key]
			refresh()
			actions.changed(key, settings[key])
		end)
	end
	toggle("tc", "Traction control")
	toggle("abs", "Anti-lock brakes")
	toggle("autoGear", "Automatic gears")
	toggle("steer", "Steering assist")
	toggle("ghost", "Best-lap ghost")
	local cam = add(Ui.button(nil, "Camera:  " .. cameraLabel, {
		Size = UDim2.new(1, 0, 0, 38),
		TextXAlignment = Enum.TextXAlignment.Left,
		Font = Ui.FONT,
	}))
	Ui.new("UIPadding", { PaddingLeft = UDim.new(0, 14) }, cam)
	cam.Activated:Connect(function()
		cam.Text = "Camera:  " .. actions.camera()
	end)
	local restart = add(Ui.button(nil, "Restart from the grid", { Size = UDim2.new(1, 0, 0, 40) }))
	restart.Activated:Connect(actions.restart)
	local leave = add(Ui.button(nil, "Back to paddock", { Size = UDim2.new(1, 0, 0, 40) }))
	leave.Activated:Connect(actions.leave)
	local help = if mobile
		then "◀ ▶ steer · GO / BRAKE pedals · + / − gears with manual gears · ↺ back on track · CAM camera"
		else "W/S throttle & brake · A/D steer · E/Q gears · C camera · R back on track · G ghost · P pause"
	add(Ui.label(nil, help, {
		Size = UDim2.new(1, 0, 0, 40),
		TextSize = 13,
		TextColor3 = C.dim,
		TextWrapped = true,
	}))
	local self = {}
	function self.close()
		gui:Destroy()
	end
	return self
end

return Menus
