--!nocheck
-- Offline test harness (run with Lune: https://lune-org.github.io).
--
-- Mirrors the Rojo project: every .luau file under roblox/src becomes a
-- ModuleScript instance (with its Source) in a Lune DataModel, and modules
-- are required the Roblox way (`require(script.Parent.X)`). Roblox datatypes
-- (Vector3, CFrame, Color3, Instance, Enum ...) come from @lune/roblox, so
-- builder code creates real instances that can be inspected or dumped.

local fs = require("@lune/fs")
local luau = require("@lune/luau")
local roblox = require("@lune/roblox")
local task = require("@lune/task")

local Harness = {}

local ROOT = "roblox/src"

-- small gaps in Lune's instance API that game code relies on
pcall(roblox.implementMethod, "Instance", "WaitForChild", function(self, name)
	local c = self:FindFirstChild(name)
	assert(c, "WaitForChild: no child " .. tostring(name) .. " in " .. self:GetFullName())
	return c
end)

local game = roblox.Instance.new("DataModel")
local workspace = game:GetService("Workspace")
Harness.game = game
Harness.workspace = workspace

local function addFolder(parent, name)
	local f = roblox.Instance.new("Folder")
	f.Name = name
	f.Parent = parent
	return f
end

local function mount(dir: string, parent)
	for _, entry in fs.readDir(dir) do
		local path = dir .. "/" .. entry
		if fs.isDir(path) then
			mount(path, addFolder(parent, entry))
		elseif string.sub(entry, -5) == ".luau" then
			local name = string.sub(entry, 1, -6)
			local class = "ModuleScript"
			if string.sub(name, -7) == ".server" then
				class = "Script"
				name = string.sub(name, 1, -8)
			elseif string.sub(name, -7) == ".client" then
				class = "LocalScript"
				name = string.sub(name, 1, -8)
			end
			local m = roblox.Instance.new(class)
			m.Name = name
			m.Source = fs.readFile(path)
			m.Parent = parent
		end
	end
end

local RS = game:GetService("ReplicatedStorage")
mount(ROOT .. "/shared", addFolder(RS, "ApexGP"))
Harness.sharedFolder = RS:FindFirstChild("ApexGP")

local cache = {}
local env

local function customRequire(module)
	if cache[module] ~= nil then
		return cache[module]
	end
	assert(typeof(module) == "Instance" and module:IsA("ModuleScript"), "require expects a ModuleScript")
	local e = table.clone(env)
	e.script = module
	local chunk = luau.load(module.Source, { debugName = module:GetFullName(), environment = e })
	local result = chunk()
	cache[module] = result
	return result
end

-- Roblox's Random (deterministic xorshift stand-in; sequences differ from Roblox)
local Random = {}
Random.__index = Random
function Random.new(seed: number?)
	local self = setmetatable({}, Random)
	self.state = math.floor(math.abs(seed or os.clock() * 1e6)) % 2147483646 + 1
	return self
end
function Random:_next(): number
	-- Park-Miller minimal standard generator
	self.state = (self.state * 48271) % 2147483647
	return self.state / 2147483647
end
function Random:NextNumber(a: number?, b: number?): number
	local u = self:_next()
	if a and b then
		return a + (b - a) * u
	end
	return u
end
function Random:NextInteger(a: number, b: number): number
	return a + math.floor(self:_next() * (b - a + 1))
end

env = {
	require = customRequire,
	Random = Random,
	game = game,
	workspace = workspace,
	task = task,
	Vector3 = roblox.Vector3,
	Vector2 = roblox.Vector2,
	CFrame = roblox.CFrame,
	Color3 = roblox.Color3,
	ColorSequence = roblox.ColorSequence,
	ColorSequenceKeypoint = roblox.ColorSequenceKeypoint,
	NumberSequence = roblox.NumberSequence,
	NumberSequenceKeypoint = roblox.NumberSequenceKeypoint,
	NumberRange = roblox.NumberRange,
	UDim = roblox.UDim,
	UDim2 = roblox.UDim2,
	Instance = roblox.Instance,
	Enum = roblox.Enum,
	BrickColor = roblox.BrickColor,
	Font = roblox.Font,
	Rect = roblox.Rect,
	PhysicalProperties = roblox.PhysicalProperties,
}

Harness.require = customRequire
Harness.roblox = roblox
-- the globals every module and script sees (tests may replace `game` etc.
-- before the first require)
Harness.env = env

--- Mount a source folder (like Rojo does) under `parent`.
function Harness.mount(dir: string, parent, name: string)
	local f = addFolder(parent, name)
	mount(dir, f)
	return f
end

--- Run a Script / LocalScript instance in its own thread; errors are passed
--- to onError (default: print).
function Harness.run(scriptInstance, onError)
	local e = table.clone(env)
	e.script = scriptInstance
	local chunk = luau.load(scriptInstance.Source, { debugName = scriptInstance:GetFullName(), environment = e })
	task.spawn(function()
		local ok, err = xpcall(chunk, debug.traceback)
		if not ok then
			(onError or print)(err)
		end
	end)
end

--- require a shared module by dotted path, e.g. "Physics.CarPhysics"
function Harness.shared(path: string)
	local node = RS:FindFirstChild("ApexGP")
	for _, part in string.split(path, ".") do
		node = node:FindFirstChild(part)
		assert(node, "no module " .. path)
	end
	return customRequire(node)
end

--- Flatten the BaseParts under `root` into a JSON-friendly list for the
--- three.js preview (tests/preview.html).
function Harness.dumpParts(root)
	local out = {}
	local function add(p)
		local cf = p.CFrame
		local shape = "Block"
		if p:IsA("WedgePart") then
			shape = "Wedge"
		elseif p:IsA("CornerWedgePart") then
			shape = "CornerWedge"
		elseif p:IsA("Part") then
			shape = p.Shape.Name
		end
		local mesh = p:FindFirstChildOfClass("SpecialMesh")
		local c = p.Color
		table.insert(out, {
			s = shape,
			m = if mesh then mesh.MeshType.Name else nil,
			ms = if mesh then { mesh.Scale.X, mesh.Scale.Y, mesh.Scale.Z } else nil,
			size = { p.Size.X, p.Size.Y, p.Size.Z },
			cf = { cf:GetComponents() },
			c = { math.round(c.R * 255), math.round(c.G * 255), math.round(c.B * 255) },
			mat = p.Material.Name,
			t = p.Transparency,
			n = p.Name,
		})
	end
	if root:IsA("BasePart") then
		add(root)
	end
	for _, d in root:GetDescendants() do
		if d:IsA("BasePart") then
			add(d)
		end
	end
	return out
end

--- Flatten a GUI tree (ScreenGui / SurfaceGui and below) into JSON-friendly
--- tables for tests/gui.html.
function Harness.dumpGui(root)
	local function c3(c)
		return { math.round(c.R * 255), math.round(c.G * 255), math.round(c.B * 255) }
	end
	local function ud(u)
		return { u.X.Scale, u.X.Offset, u.Y.Scale, u.Y.Offset }
	end
	local function get(inst, prop)
		local ok, v = pcall(function()
			return inst[prop]
		end)
		return if ok then v else nil
	end
	local function node(inst)
		local out = { c = inst.ClassName, n = inst.Name, kids = {} }
		if inst:IsA("GuiObject") then
			out.pos = ud(inst.Position)
			out.size = ud(inst.Size)
			out.ap = { inst.AnchorPoint.X, inst.AnchorPoint.Y }
			out.rot = inst.Rotation
			out.bg = c3(inst.BackgroundColor3)
			out.bgt = inst.BackgroundTransparency
			out.vis = inst.Visible
			out.z = inst.ZIndex
			out.lo = inst.LayoutOrder
			if inst:IsA("TextLabel") or inst:IsA("TextButton") then
				out.text = inst.Text
				out.ts = inst.TextSize
				out.tc = c3(inst.TextColor3)
				out.tt = inst.TextTransparency
				out.xa = inst.TextXAlignment.Name
				out.ya = inst.TextYAlignment.Name
				out.wrap = inst.TextWrapped
				out.scaled = inst.TextScaled
				local f = get(inst, "Font")
				out.font = if f then f.Name else nil
			end
		elseif inst:IsA("LayerCollector") then
			out.enabled = get(inst, "Enabled")
			out.order = get(inst, "DisplayOrder")
		elseif inst:IsA("UICorner") then
			out.r = { inst.CornerRadius.Scale, inst.CornerRadius.Offset }
		elseif inst:IsA("UIStroke") then
			out.color = c3(inst.Color)
			out.th = inst.Thickness
			out.t = inst.Transparency
		elseif inst:IsA("UIListLayout") then
			out.dir = inst.FillDirection.Name
			out.pad = { inst.Padding.Scale, inst.Padding.Offset }
			out.ha = inst.HorizontalAlignment.Name
		elseif inst:IsA("UIPadding") then
			out.p = {
				inst.PaddingTop.Offset,
				inst.PaddingBottom.Offset,
				inst.PaddingLeft.Offset,
				inst.PaddingRight.Offset,
			}
		elseif inst:IsA("UIScale") then
			out.s = inst.Scale
		end
		for _, ch in inst:GetChildren() do
			table.insert(out.kids, node(ch))
		end
		return out
	end
	return node(root)
end

return Harness
