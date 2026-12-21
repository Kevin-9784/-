-- Helpers for building scenery out of primitive parts.

local Parts = {}

export type Props = { [string]: any }

-- Visual-only parts: the car physics is custom, so circuit scenery needs no
-- collisions, touch events or raycast hits. Cheaper for the engine too.
local VISUAL_DEFAULTS = {
	Anchored = true,
	CanCollide = false,
	CanTouch = false,
	CanQuery = false,
	TopSurface = Enum.SurfaceType.Smooth,
	BottomSurface = Enum.SurfaceType.Smooth,
}

--- Create a part. `props` are applied after the visual defaults, so pass
--- CanCollide = true for floors people walk on.
function Parts.make(className: string, props: Props, parent: Instance?): BasePart
	local p = Instance.new(className) :: BasePart
	for k, v in VISUAL_DEFAULTS do
		(p :: any)[k] = v
	end
	for k, v in props do
		if k ~= "Parent" then
			(p :: any)[k] = v
		end
	end
	if parent then
		p.Parent = parent
	end
	return p
end

function Parts.block(props: Props, parent: Instance?): BasePart
	return Parts.make("Part", props, parent)
end

function Parts.wedge(props: Props, parent: Instance?): BasePart
	return Parts.make("WedgePart", props, parent)
end

--- Cylinder from a to b (Roblox cylinders run along the part's X axis).
function Parts.rod(a: Vector3, b: Vector3, diameter: number, props: Props, parent: Instance?): BasePart
	local d = b - a
	local len = d.Magnitude
	local cf
	if len < 1e-6 then
		cf = CFrame.new(a)
	else
		cf = CFrame.lookAt((a + b) / 2, b) * CFrame.Angles(0, math.pi / 2, 0)
	end
	local p = table.clone(props)
	p.Shape = Enum.PartType.Cylinder
	p.Size = Vector3.new(math.max(len, 0.05), diameter, diameter)
	p.CFrame = cf
	return Parts.make("Part", p, parent)
end

--- Upright cylinder (axis vertical) with its base centre at `base`.
function Parts.column(base: Vector3, diameter: number, height: number, props: Props, parent: Instance?): BasePart
	local p = table.clone(props)
	p.Shape = Enum.PartType.Cylinder
	p.Size = Vector3.new(height, diameter, diameter)
	p.CFrame = CFrame.new(base + Vector3.new(0, height / 2, 0)) * CFrame.Angles(0, 0, math.pi / 2)
	return Parts.make("Part", p, parent)
end

--- Flat disc (upright cylinder) whose top surface is at `top`.
function Parts.disc(top: Vector3, diameter: number, thickness: number, props: Props, parent: Instance?): BasePart
	return Parts.column(top - Vector3.new(0, thickness, 0), diameter, thickness, props, parent)
end

--- Ellipsoid of the given size (a block with a sphere mesh).
function Parts.ellipsoid(cf: CFrame, size: Vector3, props: Props, parent: Instance?): BasePart
	local p = table.clone(props)
	p.Size = size
	p.CFrame = cf
	local part = Parts.make("Part", p, parent)
	local mesh = Instance.new("SpecialMesh")
	mesh.MeshType = Enum.MeshType.Sphere
	mesh.Parent = part
	return part
end

--- Weld every BasePart under `model` to `root` (keeps their current offsets).
function Parts.weldAll(model: Instance, root: BasePart)
	for _, d in model:GetDescendants() do
		if d:IsA("BasePart") and d ~= root then
			local w = Instance.new("WeldConstraint")
			w.Part0 = root
			w.Part1 = d
			w.Parent = d
			d.Anchored = false
			d.Massless = true
		end
	end
end

return Parts
