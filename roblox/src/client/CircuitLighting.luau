-- Per-circuit sky and light, applied locally while driving and restored when
-- the player goes back to the paddock.

local Lighting = game:GetService("Lighting")

local CircuitLighting = {}

local PROPS = {
	"ClockTime",
	"GeographicLatitude",
	"Brightness",
	"OutdoorAmbient",
	"Ambient",
	"EnvironmentDiffuseScale",
	"EnvironmentSpecularScale",
	"ExposureCompensation",
	"FogEnd",
	"FogStart",
}

local saved = nil

--- sky: { sunElevation (deg), sunAzimuth (deg), turbidity, fog }
function CircuitLighting.apply(sky)
	if saved == nil then
		saved = { props = {}, atmosphere = nil }
		for _, k in PROPS do
			saved.props[k] = (Lighting :: any)[k]
		end
		local atm = Lighting:FindFirstChildOfClass("Atmosphere")
		if atm then
			saved.atmosphere = { atm = atm, Density = atm.Density, Haze = atm.Haze, Offset = atm.Offset }
		end
	end
	-- sun elevation from the time of day (equator, sun passes overhead at noon);
	-- afternoon when the sun is in the west
	local elev = math.clamp(sky.sunElevation or 45, 5, 85)
	local afternoon = (sky.sunAzimuth or 180) > 180
	local hours = (90 - elev) / 15
	Lighting.GeographicLatitude = 0
	Lighting.ClockTime = if afternoon then 12 + hours else 12 - hours
	Lighting.Brightness = 2.6
	Lighting.OutdoorAmbient = Color3.fromRGB(140, 142, 150)
	Lighting.Ambient = Color3.fromRGB(70, 72, 80)
	Lighting.EnvironmentDiffuseScale = 0.6
	Lighting.EnvironmentSpecularScale = 0.6
	Lighting.ExposureCompensation = 0
	Lighting.FogStart = 0
	Lighting.FogEnd = 100000
	local atm = Lighting:FindFirstChildOfClass("Atmosphere")
	if not atm then
		atm = Instance.new("Atmosphere")
		atm.Name = "ApexGPAtmosphere"
		atm.Parent = Lighting
	end
	atm.Density = math.clamp((sky.fog or 0.0003) * 1100, 0.22, 0.42)
	atm.Haze = math.clamp((sky.turbidity or 3) / 2.5, 0.8, 2.6)
	atm.Offset = 0.15
end

function CircuitLighting.restore()
	if not saved then
		return
	end
	for k, v in saved.props do
		(Lighting :: any)[k] = v
	end
	local a = saved.atmosphere
	if a then
		a.atm.Density = a.Density
		a.atm.Haze = a.Haze
		a.atm.Offset = a.Offset
	else
		local atm = Lighting:FindFirstChild("ApexGPAtmosphere")
		if atm then
			atm:Destroy()
		end
	end
	saved = nil
end

return CircuitLighting
