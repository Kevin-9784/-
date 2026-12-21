-- On-screen controls for phones and tablets: steer left/right on the left,
-- throttle and brake on the right, and small buttons for pause, camera,
-- reset and (with manual gears) shifting.

local Players = game:GetService("Players")
local UserInputService = game:GetService("UserInputService")

local Shared = game:GetService("ReplicatedStorage"):WaitForChild("ApexGP")
local Ui = require(Shared:WaitForChild("Ui"))

local C = Ui.COLORS

local TouchControls = {}
TouchControls.__index = TouchControls

function TouchControls.new(input)
	local self = setmetatable({}, TouchControls)
	self.input = input
	self.conns = {}
	self.pressed = {} -- InputObject -> release function
	local gui = Ui.new("ScreenGui", {
		Name = "ApexGPTouch",
		ResetOnSpawn = false,
		IgnoreGuiInset = true,
		DisplayOrder = 6,
	}, Players.LocalPlayer:WaitForChild("PlayerGui"))
	self.gui = gui
	local vp = Ui.viewport()
	local size = math.clamp(vp.Y * 0.2, 70, 130)
	input.touch.active = true

	local state = { left = false, right = false, throttle = false, brake = false }
	local function apply()
		input.touch.steer = (if state.left then 1 else 0) - (if state.right then 1 else 0)
		input.touch.throttle = if state.throttle then 1 else 0
		input.touch.brake = if state.brake then 1 else 0
	end

	local function hold(button: GuiButton, key: string)
		table.insert(self.conns, button.InputBegan:Connect(function(io: InputObject)
			if io.UserInputType == Enum.UserInputType.Touch or io.UserInputType == Enum.UserInputType.MouseButton1 then
				state[key] = true
				button.BackgroundTransparency = 0.2
				apply()
				self.pressed[io] = function()
					state[key] = false
					button.BackgroundTransparency = 0.55
					apply()
				end
			end
		end))
	end
	-- a touch may end anywhere on screen: release whatever it pressed
	table.insert(self.conns, UserInputService.InputEnded:Connect(function(io: InputObject)
		local release = self.pressed[io]
		if release then
			self.pressed[io] = nil
			release()
		end
	end))

	local function pad(text: string, pos: UDim2, anchor: Vector2, w: number, h: number, colour: Color3)
		local b = Ui.new("TextButton", {
			Text = text,
			Font = Ui.BLACK,
			-- shrink long labels ("BRAKE") so they fit the pad
			TextSize = math.floor(math.min(h * 0.4, w * 1.25 / math.max(utf8.len(text) or 1, 2))),
			TextColor3 = C.text,
			AutoButtonColor = false,
			BackgroundColor3 = colour,
			BackgroundTransparency = 0.55,
			BorderSizePixel = 0,
			AnchorPoint = anchor,
			Position = pos,
			Size = UDim2.fromOffset(w, h),
		}, gui)
		Ui.corner(b, 14)
		return b
	end
	local m = 18
	hold(pad("◀", UDim2.new(0, m, 1, -m), Vector2.new(0, 1), size * 1.15, size, C.panel2), "left")
	hold(pad("▶", UDim2.new(0, m * 2 + size * 1.15, 1, -m), Vector2.new(0, 1), size * 1.15, size, C.panel2), "right")
	hold(pad("GO", UDim2.new(1, -m, 1, -m), Vector2.new(1, 1), size, size * 1.4, C.green), "throttle")
	hold(pad("BRAKE", UDim2.new(1, -(m * 2 + size), 1, -m), Vector2.new(1, 1), size, size, C.red), "brake")

	local function tap(text: string, x: number, event: string)
		local b = Ui.button(gui, text, {
			AnchorPoint = Vector2.new(1, 0),
			Position = UDim2.new(1, x, 0, 12),
			Size = UDim2.fromOffset(52, 40),
			TextSize = 15,
			BackgroundTransparency = 0.3,
		})
		table.insert(self.conns, b.Activated:Connect(function()
			input:push(event)
		end))
		return b
	end
	tap("II", -12, "pause")
	tap("CAM", -70, "camera")
	tap("↺", -128, "reset")
	self.gearUp = tap("+", -186, "shiftUp")
	self.gearDown = tap("−", -244, "shiftDown")
	return self
end

function TouchControls:setManual(manual: boolean)
	self.gearUp.Visible = manual
	self.gearDown.Visible = manual
end

function TouchControls:setVisible(v: boolean)
	self.gui.Enabled = v
end

function TouchControls:destroy()
	for _, c in self.conns do
		c:Disconnect()
	end
	self.input.touch.active = false
	self.gui:Destroy()
end

return TouchControls
