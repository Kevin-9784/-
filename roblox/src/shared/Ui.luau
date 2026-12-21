-- Small helpers for building GUIs in code (HUD, menus and the paddock boards).

local Ui = {}

Ui.FONT = Enum.Font.GothamMedium
Ui.BOLD = Enum.Font.GothamBold
Ui.BLACK = Enum.Font.GothamBlack
Ui.MONO = Enum.Font.RobotoMono

Ui.COLORS = {
	bg = Color3.fromRGB(12, 14, 20),
	panel = Color3.fromRGB(20, 23, 32),
	panel2 = Color3.fromRGB(32, 36, 48),
	text = Color3.fromRGB(240, 242, 246),
	dim = Color3.fromRGB(150, 156, 170),
	accent = Color3.fromRGB(255, 70, 40),
	purple = Color3.fromRGB(176, 80, 255),
	green = Color3.fromRGB(40, 215, 100),
	yellow = Color3.fromRGB(255, 210, 40),
	red = Color3.fromRGB(235, 50, 50),
	blue = Color3.fromRGB(70, 150, 240),
}

--- Size of the game window in pixels.
function Ui.viewport(): Vector2
	local cam = workspace.CurrentCamera
	return if cam then cam.ViewportSize else Vector2.new(1280, 720)
end

--- Create an instance, apply `props`, optionally parent it.
function Ui.new(className: string, props: { [string]: any }?, parent: Instance?): any
	local inst = Instance.new(className)
	if props then
		for k, v in props do
			(inst :: any)[k] = v
		end
	end
	if parent then
		inst.Parent = parent
	end
	return inst
end

--- Transparent frame.
function Ui.frame(parent: Instance?, props: { [string]: any }?): Frame
	local p = { BackgroundTransparency = 1, BorderSizePixel = 0 }
	for k, v in props or {} do
		p[k] = v
	end
	return Ui.new("Frame", p, parent)
end

--- Solid panel.
function Ui.panel(parent: Instance?, props: { [string]: any }?): Frame
	local p = {
		BackgroundColor3 = Ui.COLORS.panel,
		BackgroundTransparency = 0.15,
		BorderSizePixel = 0,
	}
	for k, v in props or {} do
		p[k] = v
	end
	return Ui.new("Frame", p, parent)
end

--- Text label (transparent background, white text).
function Ui.label(parent: Instance?, text: string, props: { [string]: any }?): TextLabel
	local p = {
		BackgroundTransparency = 1,
		BorderSizePixel = 0,
		Text = text,
		TextColor3 = Ui.COLORS.text,
		Font = Ui.FONT,
		TextSize = 18,
	}
	for k, v in props or {} do
		p[k] = v
	end
	return Ui.new("TextLabel", p, parent)
end

function Ui.button(parent: Instance?, text: string, props: { [string]: any }?): TextButton
	local p = {
		BackgroundColor3 = Ui.COLORS.panel2,
		BorderSizePixel = 0,
		AutoButtonColor = true,
		Text = text,
		TextColor3 = Ui.COLORS.text,
		Font = Ui.BOLD,
		TextSize = 18,
	}
	for k, v in props or {} do
		p[k] = v
	end
	local b = Ui.new("TextButton", p, parent)
	Ui.corner(b, 6)
	return b
end

function Ui.corner(parent: Instance, radius: number): UICorner
	return Ui.new("UICorner", { CornerRadius = UDim.new(0, radius) }, parent)
end

function Ui.stroke(parent: Instance, color: Color3, thickness: number, transparency: number?): UIStroke
	return Ui.new("UIStroke", {
		Color = color,
		Thickness = thickness,
		Transparency = transparency or 0,
		ApplyStrokeMode = Enum.ApplyStrokeMode.Border,
	}, parent)
end

function Ui.padding(parent: Instance, px: number): UIPadding
	return Ui.new("UIPadding", {
		PaddingTop = UDim.new(0, px),
		PaddingBottom = UDim.new(0, px),
		PaddingLeft = UDim.new(0, px),
		PaddingRight = UDim.new(0, px),
	}, parent)
end

function Ui.list(parent: Instance, vertical: boolean, gap: number, align: Enum.HorizontalAlignment?): UIListLayout
	return Ui.new("UIListLayout", {
		FillDirection = if vertical then Enum.FillDirection.Vertical else Enum.FillDirection.Horizontal,
		Padding = UDim.new(0, gap),
		SortOrder = Enum.SortOrder.LayoutOrder,
		HorizontalAlignment = align or Enum.HorizontalAlignment.Left,
	}, parent)
end

return Ui
